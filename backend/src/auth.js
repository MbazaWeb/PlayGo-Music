// Verifies Supabase-style HS256 access tokens (sub = auth.users.id). No dependencies.
// Asymmetric (JWKS) verification is not implemented yet; see docs/59-AURA-INTEGRATION.md.
import { createHmac, timingSafeEqual } from 'node:crypto';

const decodePart = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/** Returns { sub, email } for a valid token, or null. */
export function verifyJwt(token, secret, now = Date.now()) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [h, p, s] = parts;
    const header = decodePart(h);
    if (header.alg !== 'HS256') return null;
    const expected = createHmac('sha256', secret).update(`${h}.${p}`).digest();
    const given = Buffer.from(s, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const claims = decodePart(p);
    if (!claims.sub || typeof claims.sub !== 'string') return null;
    if (claims.exp && claims.exp * 1000 < now) return null;
    if (claims.aud && claims.aud !== 'authenticated') return null;
    return { sub: claims.sub, email: claims.email };
  } catch {
    return null;
  }
}

/** Signs a token. Used by tests and local development only. */
export function signJwt(claims, secret, ttlSeconds = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ aud: 'authenticated', role: 'authenticated', iat: now, exp: now + ttlSeconds, ...claims })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
