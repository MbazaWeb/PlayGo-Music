// Boots the real PlayGo schema in PGlite (in-process PostgreSQL) and serves the API on an ephemeral port.
// Supabase-only pieces (auth schema, storage, roles) come from fixtures/stubs.sql.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createDb } from '../src/db.js';
import { buildServer } from '../src/server.js';
import { signJwt } from '../src/auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = path.resolve(here, '../../supabase/schema-source');
export const JWT_SECRET = 'test-secret-not-for-production';

export async function boot() {
  const pglite = new PGlite();
  await pglite.exec(readFileSync(path.join(here, 'fixtures/stubs.sql'), 'utf8'));
  for (const f of readdirSync(SCHEMA_DIR).filter((x) => /^\d+.*\.sql$/.test(x)).sort()) {
    await pglite.exec(readFileSync(path.join(SCHEMA_DIR, f), 'utf8'));
  }
  // Migrations after the schema snapshot, in filename order.
  const MIGRATIONS = path.resolve(here, '../../supabase/migrations');
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) {
    await pglite.exec(readFileSync(path.join(MIGRATIONS, f), 'utf8'));
  }
  // Same grants the earlier PGlite harness used: service_role is the backend's privileged role; anon and
  // authenticated get schema usage only. Table access for them still comes from the schema's own grants and RLS.
  await pglite.exec(`
    grant usage on schema public, auth, storage, playgo_private to anon, authenticated, service_role;
    grant all on all tables in schema public to service_role;
    grant all on all tables in schema playgo_private to service_role;
    grant all on all sequences in schema public to service_role;
    grant all on all sequences in schema playgo_private to service_role;
    grant execute on all functions in schema playgo_private to service_role;
  `);
  const db = createDb({ pglite });
  const server = buildServer({ db, jwtSecret: JWT_SECRET });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const users = {
    creator: '11111111-1111-1111-1111-111111111111',
    other: '33333333-3333-3333-3333-333333333333',
    listener: '44444444-4444-4444-4444-444444444444',
    admin: '22222222-2222-2222-2222-222222222222',
  };
  await pglite.exec(`insert into auth.users (id, email) values
    ('${users.creator}','creator@test.invalid'),('${users.other}','other@test.invalid'),
    ('${users.listener}','listener@test.invalid'),('${users.admin}','admin@test.invalid')`);
  await pglite.exec(`insert into playgo_private.user_roles (user_id, role) values ('${users.admin}','admin')`);

  const token = (uid) => signJwt({ sub: uid, email: `${uid}@test.invalid` }, JWT_SECRET);

  async function call(method, pathname, { as, body } = {}) {
    const res = await fetch(base + pathname, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(as ? { authorization: `Bearer ${token(as)}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  // Test fixtures only: stand in for the audio processing pipeline and licence issuance, which are not part of this API slice.
  async function seedRendition(trackId, artistId) {
    await pglite.exec(`
      update public.tracks set duration_ms = 180000, status = 'ready' where id = '${trackId}';
      insert into playgo_private.assets (id, artist_id, kind, bucket, object_key, status)
        values (gen_random_uuid(), '${artistId}', 'rendition', 'renditions', 'k-${trackId}', 'ready');
      insert into playgo_private.track_assets (track_id, asset_id, rendition)
        select '${trackId}', a.id, 'mp3_128' from playgo_private.assets a where a.object_key = 'k-${trackId}';
    `);
  }

  async function seedLicence(trackId, declarationId) {
    await pglite.exec(`
      insert into playgo_private.track_licenses (track_id, license_type, status, scopes, worldwide, declaration_id)
        values ('${trackId}', 'independent', 'verified', array['ad_supported_streaming'], true, '${declarationId}');
    `);
  }

  async function sqlAs(uid, sql) {
    await pglite.exec('begin');
    try {
      await pglite.exec('set local role authenticated');
      await pglite.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
      const r = await pglite.query(sql);
      await pglite.exec('commit');
      return r.rows;
    } catch (e) {
      await pglite.exec('rollback');
      throw e;
    }
  }

  return {
    users, base, tokenFor: token, call, db, pglite, sqlAs, seedRendition, seedLicence, match: async (trackId, holderId) => (await pglite.query(`insert into playgo_private.track_matches (track_id, holder_id, score_bp) values ($1,$2,9800) returning id`, [trackId, holderId])).rows[0].id,
    close: async () => { await new Promise((r) => server.close(r)); await pglite.close(); },
  };
}
