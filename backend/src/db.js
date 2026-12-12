// Database access for the API.
//  - Production: PostgreSQL via DATABASE_URL (Supabase project or any Postgres with the PlayGo schema).
//  - Local dev and tests: PGlite (in-process Postgres) loaded with the same SQL.
// Every request runs inside a transaction that switches to the database role that matches the caller
// (anon, authenticated or service_role), so Row Level Security and grants apply exactly as in Supabase.
import pg from 'pg';

const ROLES = new Set(['anon', 'authenticated', 'service_role']);

export function createDb({ databaseUrl, pglite } = {}) {
  const pool = pglite ? null : new pg.Pool({ connectionString: databaseUrl, max: 10 });
  let chain = Promise.resolve();

  // PGlite is a single connection: serialise its use.
  const serial = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };

  async function withConnection(fn) {
    if (pool) {
      const client = await pool.connect();
      try {
        return await fn({
          query: (sql, params) => client.query(sql, params).then((r) => r.rows),
          exec: (sql) => client.query(sql),
        });
      } finally {
        client.release();
      }
    }
    return serial(() =>
      fn({
        query: (sql, params) => pglite.query(sql, params).then((r) => r.rows),
        exec: (sql) => pglite.exec(sql),
      })
    );
  }

  return {
    /** Runs fn(query) as the given database role. actor: { role, uid? }. */
    async tx(actor, fn) {
      if (!ROLES.has(actor.role)) throw new Error(`unknown database role ${actor.role}`);
      return withConnection(async (c) => {
        await c.exec('begin');
        try {
          await c.exec(`set local role ${actor.role}`);
          if (actor.uid) {
            await c.query("select set_config('request.jwt.claim.sub', $1, true)", [actor.uid]);
          }
          const out = await fn(c.query);
          await c.exec('commit');
          return out;
        } catch (err) {
          await c.exec('rollback').catch(() => {});
          throw err;
        }
      });
    },
    async ping() {
      return withConnection((c) => c.query('select 1 as ok'));
    },
    async close() {
      if (pool) await pool.end();
    },
  };
}
