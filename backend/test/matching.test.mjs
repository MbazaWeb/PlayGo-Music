import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './harness.js';
import { tones, noisy, wavBytes } from './audio-fixtures.js';

let env, users;
const ids = {};
const ref = tones(11, 30);        // the holder's recording
const otherSong = tones(55, 20);  // unrelated audio

before(async () => { env = await boot(); users = env.users; });
after(async () => { await env?.close(); });

// Raw-body helper: the default JSON helper cannot send audio.
async function upload(method, pathname, { as, bytes }) {
  const { base } = env;
  const res = await fetch(base + pathname, {
    method,
    headers: { 'content-type': 'audio/wav', authorization: `Bearer ${env.tokenFor(as)}` },
    body: bytes,
  });
  return { status: res.status, body: await res.json() };
}

test('a pending rights holder cannot register a reference', async () => {
  const h = await env.call('POST', '/api/v1/rights-holders', { as: users.other, body: { displayName: 'Label Co' } });
  ids.holder = h.body.data.id;
  const r = await upload('POST', '/api/v1/holder/references?title=Original%20Song', { as: users.other, bytes: wavBytes(ref) });
  assert.equal(r.status, 403);
});

test('a verified rights holder registers a reference recording', async () => {
  await env.call('POST', `/api/v1/admin/rights-holders/${ids.holder}/status`, { as: users.admin, body: { status: 'verified' } });
  const r = await upload('POST', '/api/v1/holder/references?title=Original%20Song', { as: users.other, bytes: wavBytes(ref) });
  assert.equal(r.status, 201);
  assert.ok(r.body.data.hashes > 100);
});

test('a creator uploads a copy of the reference audio; the match is recorded for the holder', async () => {
  const a = await env.call('POST', '/api/v1/studio/artists', { as: users.creator, body: { slug: 'copy-artist', name: 'Copy Artist' } });
  ids.artist = a.body.data.id;
  const rel = await env.call('POST', `/api/v1/studio/artists/${ids.artist}/releases`, { as: users.creator, body: { title: 'Copy', type: 'single' } });
  const t = await env.call('POST', `/api/v1/studio/releases/${rel.body.data.id}/tracks`, { as: users.creator, body: { title: 'Copied Song', position: 1 } });
  ids.copyTrack = t.body.data.id;
  const r = await upload('POST', `/api/v1/studio/tracks/${ids.copyTrack}/audio`, { as: users.creator, bytes: wavBytes(noisy(ref, 9)) });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.matched, true);
  assert.ok(r.body.data.scoreBp > 0);
  ids.matchId = r.body.data.matchId;
});

test('the holder sees the match and files a claim from it', async () => {
  const list = await env.call('GET', '/api/v1/holder/matches', { as: users.other });
  assert.equal(list.status, 200);
  const m = list.body.data.find((x) => x.trackId === ids.copyTrack);
  assert.ok(m, 'match listed for the holder');
  const claim = await env.call('POST', '/api/v1/holder/claims', { as: users.other, body: { matchId: m.id, policy: 'monetise' } });
  assert.equal(claim.status, 201);
});

test('other holders do not see the match', async () => {
  const list = await env.call('GET', '/api/v1/holder/matches', { as: users.listener });
  assert.equal(list.body.data.length, 0);
});

test('unrelated audio uploaded to a track records no match', async () => {
  const rel = await env.call('POST', `/api/v1/studio/artists/${ids.artist}/releases`, { as: users.creator, body: { title: 'Original', type: 'single' } });
  const t = await env.call('POST', `/api/v1/studio/releases/${rel.body.data.id}/tracks`, { as: users.creator, body: { title: 'Own Song', position: 1 } });
  const r = await upload('POST', `/api/v1/studio/tracks/${t.body.data.id}/audio`, { as: users.creator, bytes: wavBytes(otherSong) });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.matched, false);
});

test('a non-member cannot upload audio for a track', async () => {
  const r = await upload('POST', `/api/v1/studio/tracks/${ids.copyTrack}/audio`, { as: users.listener, bytes: wavBytes(ref) });
  assert.equal(r.status, 403);
});

test('bytes that are not audio are refused as unreadable', async () => {
  const r = await upload('POST', `/api/v1/studio/tracks/${ids.copyTrack}/audio`, { as: users.creator, bytes: Buffer.from('this is not audio at all') });
  assert.equal(r.status, 422);
  assert.equal(r.body.error.code, 'rule_violation');
});

test('an empty upload is refused', async () => {
  const r = await upload('POST', `/api/v1/studio/tracks/${ids.copyTrack}/audio`, { as: users.creator, bytes: Buffer.alloc(0) });
  assert.equal(r.status, 400);
});
