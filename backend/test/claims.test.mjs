import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './harness.js';

let env, users;
const ids = {};
before(async () => { env = await boot(); users = env.users; });
after(async () => { await env?.close(); });

// Publishes one track end to end through the API, using the test fixtures for processing and licence issuance.
async function publishTrack(releaseId, title, position) {
  const t = await env.call('POST', `/api/v1/studio/releases/${releaseId}/tracks`, { as: users.creator, body: { title, position } });
  assert.equal(t.status, 201, `add track ${title}`);
  const d = await env.call('POST', `/api/v1/studio/tracks/${t.body.data.id}/rights`, { as: users.creator, body: { tool: 'none' } });
  await env.seedRendition(t.body.data.id, ids.artist);
  await env.call('POST', `/api/v1/studio/releases/${releaseId}/submit`, { as: users.creator });
  await env.call('POST', `/api/v1/admin/rights/${d.body.data.id}/verify`, { as: users.admin, body: { status: 'verified' } });
  await env.seedLicence(t.body.data.id, d.body.data.id);
  return t.body.data.id;
}

async function publishedRelease(title) {
  const r = await env.call('POST', `/api/v1/studio/artists/${ids.artist}/releases`, { as: users.creator, body: { title, type: 'single' } });
  const id = r.body.data.id;
  return id;
}

test('set up an active artist with a verified rights holder and a matched track', async () => {
  const a = await env.call('POST', '/api/v1/studio/artists', { as: users.creator, body: { slug: 'claim-artist', name: 'Claim Artist' } });
  ids.artist = a.body.data.id;
  await env.call('POST', `/api/v1/admin/artists/${ids.artist}/status`, { as: users.admin, body: { status: 'active' } });
  // Three live tracks in separate releases, so the artist meets the earnings threshold.
  ids.trackIds = [];
  for (const [i, title] of ['Claimed Song', 'Second Song', 'Third Song'].entries()) {
    const rel = await publishedRelease(`Release ${i + 1}`);
    ids.trackIds.push(await publishTrack(rel, title, 1));
    await env.call('POST', `/api/v1/admin/releases/${rel}/review`, { as: users.admin, body: { decision: 'approved' } });
    const pub = await env.call('POST', `/api/v1/admin/releases/${rel}/publish`, { as: users.admin });
    assert.equal(pub.status, 200, `publish ${title}`);
  }
  ids.track = ids.trackIds[0];
  const h = await env.call('POST', '/api/v1/rights-holders', { as: users.other, body: { displayName: 'Label Co' } });
  assert.equal(h.status, 201);
  assert.equal(h.body.data.status, 'pending');
  ids.holder = h.body.data.id;
  ids.match = await env.match(ids.track, ids.holder);
});

test('a pending rights holder cannot file a claim', async () => {
  const r = await env.call('POST', '/api/v1/holder/claims', { as: users.other, body: { matchId: ids.match, policy: 'block' } });
  assert.equal(r.status, 403);
});

test('an unknown claim policy is rejected as invalid input', async () => {
  const r = await env.call('POST', '/api/v1/holder/claims', { as: users.other, body: { matchId: ids.match, policy: 'delete' } });
  assert.equal(r.status, 400);
});

test('a verified holder files a blocking claim; the track stops streaming', async () => {
  await env.call('POST', `/api/v1/admin/rights-holders/${ids.holder}/status`, { as: users.admin, body: { status: 'verified' } });
  const r = await env.call('POST', '/api/v1/holder/claims', { as: users.other, body: { matchId: ids.match, policy: 'block' } });
  assert.equal(r.status, 201);
  ids.claim = r.body.data.id;
  const open = await env.call('POST', '/api/v1/playback/sessions', { as: users.listener, body: { trackId: ids.track, territory: 'TZ' } });
  assert.equal(open.status, 403);
});

test('a holder cannot file on someone else\'s match', async () => {
  const other = await env.call('POST', '/api/v1/rights-holders', { as: users.listener, body: { displayName: 'Other Co' } });
  await env.call('POST', `/api/v1/admin/rights-holders/${other.body.data.id}/status`, { as: users.admin, body: { status: 'verified' } });
  const r = await env.call('POST', '/api/v1/holder/claims', { as: users.listener, body: { matchId: ids.match, policy: 'track' } });
  assert.equal(r.status, 403);
});

test('the artist disputes the claim; the block stays while it is open', async () => {
  const d = await env.call('POST', `/api/v1/studio/claims/${ids.claim}/dispute`, { as: users.creator, body: { reason: 'Original work, licence attached' } });
  assert.equal(d.status, 201);
  ids.dispute = d.body.data.id;
  const open = await env.call('POST', '/api/v1/playback/sessions', { as: users.listener, body: { trackId: ids.track, territory: 'TZ' } });
  assert.equal(open.status, 403);
});

test('a claim cannot be disputed twice', async () => {
  const r = await env.call('POST', `/api/v1/studio/claims/${ids.claim}/dispute`, { as: users.creator, body: { reason: 'again' } });
  assert.equal(r.status, 422);
});

test('a non-member cannot dispute a claim', async () => {
  const r = await env.call('POST', `/api/v1/studio/claims/${ids.claim}/dispute`, { as: users.other, body: { reason: 'not mine' } });
  assert.equal(r.status, 403);
});

test('only admins decide disputes', async () => {
  const r = await env.call('POST', `/api/v1/admin/disputes/${ids.dispute}/decide`, { as: users.creator, body: { decision: 'release' } });
  assert.equal(r.status, 403);
});

test('releasing the claim restores playback and creates no strike', async () => {
  const r = await env.call('POST', `/api/v1/admin/disputes/${ids.dispute}/decide`, { as: users.admin, body: { decision: 'release' } });
  assert.equal(r.status, 200);
  const open = await env.call('POST', '/api/v1/playback/sessions', { as: users.listener, body: { trackId: ids.track, territory: 'TZ' } });
  assert.equal(open.status, 201);
  const e = await env.call('GET', `/api/v1/studio/artists/${ids.artist}/eligibility`, { as: users.creator });
  assert.equal(e.body.data.strikes, 0);
  assert.equal(e.body.data.eligible, true);
});

test('upheld disputes add strikes; the third suspends the artist', async () => {
  const strikes = [];
  for (let i = 0; i < 3; i++) {
    const rel = await publishedRelease(`Strike ${i}`);
    const t = await publishTrack(rel, `Strike song ${i}`, 1);
    await env.call('POST', `/api/v1/admin/releases/${rel}/review`, { as: users.admin, body: { decision: 'approved' } });
    await env.call('POST', `/api/v1/admin/releases/${rel}/publish`, { as: users.admin });
    const claim = await env.call('POST', '/api/v1/holder/claims', { as: users.other, body: { matchId: await env.match(t, ids.holder), policy: 'track' } });
    assert.equal(claim.status, 201, `claim ${i}`);
    const dispute = await env.call('POST', `/api/v1/studio/claims/${claim.body.data.id}/dispute`, { as: users.creator, body: { reason: `dispute ${i}` } });
    assert.equal(dispute.status, 201);
    const up = await env.call('POST', `/api/v1/admin/disputes/${dispute.body.data.id}/decide`, { as: users.admin, body: { decision: 'uphold' } });
    assert.equal(up.status, 200);
    strikes.push(i + 1);
  }
  const e = await env.call('GET', `/api/v1/studio/artists/${ids.artist}/eligibility`, { as: users.creator });
  assert.equal(e.body.data.strikes, 3);
  assert.equal(e.body.data.eligible, false);
  const check = await env.pglite.query(`select status from public.artists where id = $1`, [ids.artist]);
  assert.equal(check.rows[0].status, 'suspended');
});

test('a suspended artist\'s tracks no longer stream', async () => {
  const r = await env.call('POST', '/api/v1/playback/sessions', { as: users.listener, body: { trackId: ids.trackIds[1], territory: 'TZ' } });
  assert.equal(r.status, 403);
});
