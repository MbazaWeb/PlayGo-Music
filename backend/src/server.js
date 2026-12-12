// Entry point. Configuration comes from the environment; nothing is hard-coded.
//   DATABASE_URL   PostgreSQL connection string (PlayGo schema applied)
//   JWT_SECRET     Supabase JWT secret used to verify access tokens
//   PORT           default 8787
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createDb } from './db.js';
import { createApp } from './app.js';

export function buildServer({ db, jwtSecret }) {
  const app = createApp({ db, jwtSecret });
  return createServer((req, res) => {
    const requestId = randomUUID();
    app.handle(req, res, requestId);
  });
}

// Run only when executed directly, not when imported by tests.
if (import.meta.url === `file://${process.argv[1]}`) {
  const { DATABASE_URL, JWT_SECRET, PORT = '8787' } = process.env;
  if (!DATABASE_URL || !JWT_SECRET) {
    console.error('DATABASE_URL and JWT_SECRET are required');
    process.exit(1);
  }
  const db = createDb({ databaseUrl: DATABASE_URL });
  buildServer({ db, jwtSecret: JWT_SECRET }).listen(Number(PORT), () => {
    console.log(`PlayGo API v1 listening on ${PORT}`);
  });
}
