import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './harness.js';

let env;
let users;
const ids = {};
before(async () => { env = await boot(); users = env.users; });
after(async () => { await env?.close(); });

test('health reports the database as up', async () => {
  const r = await env.call('GET', '/api/v1/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.status, 'ok');
  assert.equal(r.body.data.database, 'up');
  assert.ok(r.body.meta.requestId);
});

test('catalogue is public and starts empty', async () => {
  const r = await env.call('GET', '/api/v1/catalog?q=track');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data, []);
});

test('studio endpoints refuse anonymous callers with 401', async () => {
  const r = await env.call('POST', '/api/v1/studio/artists', { body: { slug: 'anon-artist', name: 'Anon' } });
  assert.equal(r.status, 401);
  assert.equal(r.body.error.code, 'unauthenticated');
});

test('invalid input returns field errors in the documented envelope', async () => {
  const r = await env.call('POST', '/api/v1/studio/artists', { as: users.creator, body: { slug: 'X', name: '' } });
  assert.equal(r.status, 400);
  assert.equal(r.body.error.code, 'invalid_input');
  assert.ok(r.body.error.fieldErrors.slug);
  assert.ok(r.body.error.fieldErrors.name);
});

test('creator builds an artist, release, track and submits it', async () => {
  const artist = await env.call('POST', '/api/v1/studio/artists', { as: users.creator, body: { slug: 'glass-artist', name: 'Glass Artist', country: 'TZ' } });
  assert.equal(artist.status, 201);
  ids.artist = artist.body.data.id;
  const release = await env.call('POST', `/api/v1/studio/artists/${ids.artist}/releases`, { as: users.creator, body: { title: 'Debut', type: 'single' } });
  assert.equal(release.status, 201);
  ids.release = release.body.data.id;
  const track = await env.call('POST', `/api/v1/studio/releases/${ids.release}/tracks`, { as: users.creator, body: { title: 'Track One', position: 1 } });
  assert.equal(track.status, 201);
  ids.track = track.body.data.id;
  const rights = await env.call('POST', `/api/v1/studio/tracks/${ids.track}/rights`, { as: users.creator, body: { tool: 'none' } });
  assert.equal(rights.status, 201);
  ids.declaration = rights.body.data.id;
  await env.seedRendition(ids.track, ids.artist);
  const submit = await env.call('POST', `/api/v1/studio/releases/${ids.release}/submit`, { as: users.creator });
  assert.equal(submit.status, 200);
  assert.equal(submit.body.data.submitted, true);
});

test('admin verifies the rights declaration; a second verification is refused', async () => {
  const v = await env.call('POST', `/api/v1/admin/rights/${ids.declaration}/verify`, { as: users.admin, body: { status: 'verified' } });
  assert.equal(v.status, 200);
  const again = await env.call('POST', `/api/v1/admin/rights/${ids.declaration}/verify`, { as: users.admin, body: { status: 'verified' } });
  assert.equal(again.status, 409);
});

test('a creator cannot review releases (admin only)', async () => {
  const r = await env.call('POST', `/api/v1/admin/releases/${ids.release}/review`, { as: users.creator, body: { decision: 'approved' } });
  assert.equal(r.status, 403);
});

test('a token with no admin role cannot list the review queue', async () => {
  const r = await env.call('GET', '/api/v1/admin/releases?status=submitted', { as: users.creator });
  assert.equal(r.status, 403);
});

test('a creator cannot activate their own artist at the database layer', async () => {
  await assert.rejects(
    () => env.sqlAs(users.creator, `update public.artists set status = 'active' where id = '${ids.artist}'`),
    (err) => /permission denied/.test(err.message)
  );
  const rows = await env.sqlAs(users.creator, `select status from public.artists where id = '${ids.artist}'`);
  assert.equal(rows[0].status, 'pending');
});

test('another creator cannot add a release to someone else\'s artist', async () => {
  const r = await env.call('POST', `/api/v1/studio/artists/${ids.artist}/releases`, { as: users.other, body: { title: 'Hijack', type: 'single' } });
  assert.equal(r.status, 403);
});

test('another creator cannot submit a release they do not own', async () => {
  const r = await env.call('POST', `/api/v1/studio/releases/${ids.release}/submit`, { as: users.other });
  assert.notEqual(r.status, 200);
});

test('publishing before approval is blocked', async () => {
  const r = await env.call('POST', `/api/v1/admin/releases/${ids.release}/publish`, { as: users.admin });
  assert.notEqual(r.status, 200);
  assert.ok(r.status >= 400 && r.status < 500, `expected client error, got ${r.status}`);
});

test('admin approves the release', async () => {
  const r = await env.call('POST', `/api/v1/admin/releases/${ids.release}/review`, { as: users.admin, body: { decision: 'approved' } });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.reviewed, true);
});

test('publishing is blocked while the artist is not yet active', async () => {
  const r = await env.call('POST', `/api/v1/admin/releases/${ids.release}/publish`, { as: users.admin });
  assert.notEqual(r.status, 200);
  assert.ok(r.status >= 400 && r.status < 500, `expected client error, got ${r.status}`);
});

test('an AI track import is refused without a signed partner agreement', async () => {
  const r = await env.call('POST', `/api/v1/studio/tracks/${ids.track}/import`, { as: users.creator, body: {} });
  assert.equal(r.status, 422);
  assert.equal(r.body.error.code, 'rule_violation');
});

test('settlement preview is clearly not implemented', async () => {
  const r = await env.call('GET', '/api/v1/admin/settlement/preview', { as: users.admin });
  assert.equal(r.status, 501);
});

test('admin activates the artist, then publish succeeds', async () => {
  const act = await env.call('POST', `/api/v1/admin/artists/${ids.artist}/status`, { as: users.admin, body: { status: 'active' } });
  assert.equal(act.status, 200);
  await env.seedLicence(ids.track, ids.declaration);
  const pub = await env.call('POST', `/api/v1/admin/releases/${ids.release}/publish`, { as: users.admin });
  assert.equal(pub.status, 200);
  assert.equal(pub.body.data.published, true);
});

test('published track appears in the public catalogue', async () => {
  const r = await env.call('GET', '/api/v1/catalog?q=track');
  assert.equal(r.status, 200);
  assert.equal(r.body.data.length, 1);
  assert.equal(r.body.data[0].title, 'Track One');
  assert.equal(r.body.data[0].artist, 'Glass Artist');
});

test('a listener can open a playback session and report valid events', async () => {
  const open = await env.call('POST', '/api/v1/playback/sessions', { as: users.listener, body: { trackId: ids.track, territory: 'TZ' } });
  assert.equal(open.status, 201);
  ids.session = open.body.data.sessionId;
  const start = await env.call('POST', `/api/v1/playback/sessions/${ids.session}/events`, { as: users.listener, body: { eventId: '55555555-5555-5555-5555-555555555555', seq: 0, kind: 'start', position: 0 } });
  assert.equal(start.status, 200);
  assert.equal(start.body.data.applied, true);
});

test('playback events from another user are refused', async () => {
  const r = await env.call('POST', `/api/v1/playback/sessions/${ids.session}/events`, { as: users.other, body: { eventId: '66666666-6666-6666-6666-666666666666', seq: 1, kind: 'heartbeat', position: 1000 } });
  assert.equal(r.status, 403);
});

test('out-of-order playback sequence numbers are rejected', async () => {
  const r = await env.call('POST', `/api/v1/playback/sessions/${ids.session}/events`, { as: users.listener, body: { eventId: '77777777-7777-7777-7777-777777777777', seq: 5, kind: 'heartbeat', position: 1000 } });
  assert.notEqual(r.status, 200);
});

test('a creator cannot open playback for a track that is not published', async () => {
  // A new release: the published one is live and correctly refuses new tracks.
  const rel = await env.call('POST', `/api/v1/studio/artists/${ids.artist}/releases`, { as: users.creator, body: { title: 'Unreleased', type: 'single' } });
  assert.equal(rel.status, 201);
  const draft = await env.call('POST', `/api/v1/studio/releases/${rel.body.data.id}/tracks`, { as: users.creator, body: { title: 'Unpublished', position: 1 } });
  assert.equal(draft.status, 201);
  const r = await env.call('POST', '/api/v1/playback/sessions', { as: users.listener, body: { trackId: draft.body.data.id, territory: 'TZ' } });
  assert.equal(r.status, 403);
  assert.equal(r.body.error.code, 'forbidden');
});

test('a live release refuses new tracks', async () => {
  const r = await env.call('POST', `/api/v1/studio/releases/${ids.release}/tracks`, { as: users.creator, body: { title: 'Late', position: 9 } });
  assert.equal(r.status, 422);
});

test('admin withdrawal removes the track from the catalogue', async () => {
  const w = await env.call('POST', `/api/v1/admin/tracks/${ids.track}/withdraw`, { as: users.admin, body: { reason: 'takedown test' } });
  assert.equal(w.status, 200);
  const r = await env.call('GET', '/api/v1/catalog?q=track');
  assert.equal(r.body.data.length, 0);
});
