// API v1 routes. Business rules live in the PlayGo database (RPCs, RLS, can_stream);
// this layer authenticates the caller, picks the database role, validates input and maps errors.
import { ApiError, Validator, readJson, readRaw, requireUuid, sendData, sendError, toApiError } from './http.js';
import { decodePcm, DecodeError } from './audio/decode.js';
import { fingerprintPcm } from './audio/fingerprint.js';
import { findBestReference } from './audio/match.js';
import { verifyJwt } from './auth.js';

const RELEASE_TYPES = ['single', 'ep', 'album'];
const REVIEW_DECISIONS = ['approved', 'rejected', 'changes_requested'];
const PLAYBACK_KINDS = ['start', 'heartbeat', 'pause', 'seek', 'resume', 'end', 'buffer', 'error'];

export function createApp({ db, jwtSecret }) {
  // Resolves the caller from the Authorization header. Missing/invalid token -> null user.
  function userFrom(req) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    return token ? verifyJwt(token, jwtSecret) : null;
  }
  function requireUser(req) {
    const user = userFrom(req);
    if (!user) throw new ApiError(401, 'unauthenticated', 'sign in required');
    return user;
  }
  // Admin is checked against the database, never against a claim in the token.
  async function requireAdmin(req) {
    const user = requireUser(req);
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select 1 as ok from playgo_private.user_roles where user_id = $1 and role = 'admin'`, [user.sub])
    );
    if (!rows.length) throw new ApiError(403, 'forbidden', 'admin role required');
    return user;
  }

  const routes = [];
  const route = (method, pattern, handler, { raw = false } = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
    routes.push({ method, re, keys, handler, raw });
  };

  // ---- Public -------------------------------------------------------------
  route('GET', '/api/v1/health', async () => {
    const rows = await db.ping();
    return { data: { status: 'ok', database: rows[0].ok === 1 ? 'up' : 'down' } };
  });

  route('GET', '/api/v1/catalog', async (req) => {
    const url = new URL(req.url, 'http://localhost');
    const v = new Validator({ q: url.searchParams.get('q'), limit: Number(url.searchParams.get('limit') || 25) });
    const q = v.str('q', { min: 1, max: 120 });
    const limit = v.int('limit', { min: 1, max: 100 });
    v.done();
    const rows = await db.tx({ role: 'anon' }, (query) =>
      query(`select * from public.search_catalog($1, $2)`, [q, limit])
    );
    return { data: rows.map(mapTrack) };
  });

  route('GET', '/api/v1/ai-partners', async () => {
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select code, status from playgo_private.ai_providers order by code`)
    );
    // Only providers with an agreement are shown as connected. Nothing is connected until a signed agreement exists.
    return { data: rows.map((r) => ({ code: r.code, status: r.status })), meta: { connected: rows.filter((r) => r.status === 'active').length } };
  });

  // ---- Studio (creator) ---------------------------------------------------
  route('POST', '/api/v1/studio/artists', async (req, body) => {
    const user = requireUser(req);
    const v = new Validator(body);
    const slug = v.str('slug', { min: 3, max: 80, pattern: /^[a-z0-9-]+$/ });
    const name = v.str('name', { max: 120 });
    const country = v.str('country', { optional: true, min: 2, max: 2, pattern: /^[A-Z]{2}$/ });
    v.done();
    const rows = await db.tx({ role: 'authenticated', uid: user.sub }, (q) =>
      q(`select public.create_artist($1, $2, $3) as id`, [slug, name, country])
    );
    return { status: 201, data: { id: rows[0].id } };
  });

  route('POST', '/api/v1/studio/artists/:artist/releases', async (req, body, p) => {
    const user = requireUser(req);
    const artist = requireUuid(p.artist, 'artist');
    const v = new Validator(body);
    const title = v.str('title', { max: 200 });
    const type = v.oneOf('type', RELEASE_TYPES);
    v.done();
    const rows = await db.tx({ role: 'authenticated', uid: user.sub }, (q) =>
      q(`select public.create_release($1, $2, $3) as id`, [artist, title, type])
    );
    return { status: 201, data: { id: rows[0].id } };
  });

  route('POST', '/api/v1/studio/releases/:release/tracks', async (req, body, p) => {
    const user = requireUser(req);
    const release = requireUuid(p.release, 'release');
    const v = new Validator(body);
    const title = v.str('title', { max: 200 });
    const position = v.int('position', { min: 1, max: 999 });
    const explicit = body.explicit === undefined ? false : body.explicit === true;
    v.done();
    const rows = await db.tx({ role: 'authenticated', uid: user.sub }, (q) =>
      q(`select public.add_draft_track($1, $2, $3, $4) as id`, [release, title, position, explicit])
    );
    return { status: 201, data: { id: rows[0].id } };
  });

  route('POST', '/api/v1/studio/tracks/:track/rights', async (req, body, p) => {
    const user = requireUser(req);
    const track = requireUuid(p.track, 'track');
    const v = new Validator(body);
    const tool = v.str('tool', { max: 80, optional: true });
    const evidence = body.evidenceAssetId ? requireUuid(body.evidenceAssetId, 'evidenceAssetId') : null;
    v.done();
    const rows = await db.tx({ role: 'authenticated', uid: user.sub }, (q) =>
      q(`select public.declare_rights($1, $2, $3) as id`, [track, tool, evidence])
    );
    return { status: 201, data: { id: rows[0].id } };
  });

  route('POST', '/api/v1/studio/releases/:release/submit', async (req, _b, p) => {
    const user = requireUser(req);
    const release = requireUuid(p.release, 'release');
    const rows = await db.tx({ role: 'authenticated', uid: user.sub }, (q) =>
      q(`select public.submit_release($1) as ok`, [release])
    );
    return { data: { submitted: rows[0].ok === true } };
  });

  // AI-generated import. There is no built-in generator. Import needs an active partner agreement for the artist.
  route('POST', '/api/v1/studio/tracks/:track/import', async (req, _b, p) => {
    requireUser(req);
    const track = requireUuid(p.track, 'track');
    await db.tx({ role: 'service_role' }, (q) => q(`select 1 from public.tracks where id = $1`, [track]));
    const agreements = await db.tx({ role: 'service_role' }, (q) =>
      q(
        `select a.id from playgo_private.provider_agreements a
           join playgo_private.ai_providers p on p.id = a.provider_id
          where a.status = 'active' and p.status = 'active'
            and now() >= a.effective_from and (a.effective_to is null or now() < a.effective_to)
          limit 1`,
        []
      )
    );
    if (!agreements.length) {
      throw new ApiError(422, 'rule_violation', 'no active AI partner agreement for this artist; AI tracks need a signed partner licence');
    }
    throw new ApiError(501, 'not_implemented', 'provider import is not implemented yet');
  });

  // ---- Admin ----------------------------------------------------------------
  route('GET', '/api/v1/admin/releases', async (req) => {
    await requireAdmin(req);
    const url = new URL(req.url, 'http://localhost');
    const status = url.searchParams.get('status') || 'submitted';
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(
        `select r.id, r.title, r.type, r.status, a.display_name as artist
           from public.releases r join public.artists a on a.id = r.artist_id
          where r.status = $1 order by r.id limit 100`,
        [status]
      )
    );
    return { data: rows };
  });

  // Artist approval. Only admins change artist status; creators cannot activate themselves.
  route('POST', '/api/v1/admin/artists/:artist/status', async (req, body, p) => {
    await requireAdmin(req);
    const artist = requireUuid(p.artist, 'artist');
    const v = new Validator(body);
    const status = v.oneOf('status', ['pending', 'active', 'suspended']);
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`update public.artists set status = $2 where id = $1 returning id, status`, [artist, status])
    );
    if (!rows.length) throw new ApiError(404, 'not_found', 'artist not found');
    return { data: rows[0] };
  });

  route('POST', '/api/v1/admin/releases/:release/review', async (req, body, p) => {
    const admin = await requireAdmin(req);
    const release = requireUuid(p.release, 'release');
    const v = new Validator(body);
    const decision = v.oneOf('decision', REVIEW_DECISIONS);
    const reason = v.str('reason', { optional: true, max: 1000 });
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.review_release($1, $2, $3, $4) as ok`, [admin.sub, release, decision, reason])
    );
    return { data: { reviewed: rows[0].ok === true } };
  });

  route('POST', '/api/v1/admin/releases/:release/publish', async (req, _b, p) => {
    const admin = await requireAdmin(req);
    const release = requireUuid(p.release, 'release');
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.publish_release($1, $2) as ok`, [admin.sub, release])
    );
    return { data: { published: rows[0].ok === true } };
  });

  route('POST', '/api/v1/admin/tracks/:track/withdraw', async (req, body, p) => {
    const admin = await requireAdmin(req);
    const track = requireUuid(p.track, 'track');
    const v = new Validator(body);
    const reason = v.str('reason', { max: 1000 });
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.withdraw_track($1, $2, $3) as ok`, [admin.sub, track, reason])
    );
    return { data: { withdrawn: rows[0].ok === true } };
  });

  route('POST', '/api/v1/admin/rights/:declaration/verify', async (req, body, p) => {
    await requireAdmin(req);
    const declaration = requireUuid(p.declaration, 'declaration');
    const v = new Validator(body);
    const status = v.oneOf('status', ['verified', 'rejected']);
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(
        `update playgo_private.rights_declarations set status = $2 where id = $1 and status = 'pending' returning id`,
        [declaration, status]
      )
    );
    if (!rows.length) throw new ApiError(409, 'conflict', 'declaration is not pending');
    return { data: { id: rows[0].id, status } };
  });

  // ---- Rights holders and claims (docs/60) -------------------------------
  route('POST', '/api/v1/rights-holders', async (req, body) => {
    const user = requireUser(req);
    const v = new Validator(body);
    const name = v.str('displayName', { max: 200 });
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`insert into playgo_private.rights_holders (user_id, display_name) values ($1, $2) returning id, status`, [user.sub, name])
    );
    return { status: 201, data: rows[0] };
  });

  route('POST', '/api/v1/admin/rights-holders/:holder/status', async (req, body, p) => {
    await requireAdmin(req);
    const holder = requireUuid(p.holder, 'holder');
    const v = new Validator(body);
    const status = v.oneOf('status', ['pending', 'verified', 'suspended']);
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`update playgo_private.rights_holders set status = $2 where id = $1 returning id, status`, [holder, status])
    );
    if (!rows.length) throw new ApiError(404, 'not_found', 'rights holder not found');
    return { data: rows[0] };
  });

  route('POST', '/api/v1/holder/claims', async (req, body) => {
    const user = requireUser(req);
    const v = new Validator(body);
    const match = requireUuid(body.matchId, 'matchId');
    const policy = v.oneOf('policy', ['block', 'monetise', 'track']);
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.file_claim($1, $2, $3) as id`, [user.sub, match, policy])
    );
    return { status: 201, data: { id: rows[0].id } };
  });

  route('POST', '/api/v1/studio/claims/:claim/dispute', async (req, body, p) => {
    const user = requireUser(req);
    const claim = requireUuid(p.claim, 'claim');
    const v = new Validator(body);
    const reason = v.str('reason', { max: 2000 });
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.dispute_claim($1, $2, $3) as id`, [user.sub, claim, reason])
    );
    return { status: 201, data: { id: rows[0].id } };
  });

  route('POST', '/api/v1/admin/disputes/:dispute/decide', async (req, body, p) => {
    const admin = await requireAdmin(req);
    const dispute = requireUuid(p.dispute, 'dispute');
    const v = new Validator(body);
    const decision = v.oneOf('decision', ['uphold', 'release']);
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.decide_dispute($1, $2, $3) as ok`, [admin.sub, dispute, decision])
    );
    return { data: { decided: rows[0].ok === true } };
  });

  route('GET', '/api/v1/studio/artists/:artist/eligibility', async (req, _b, p) => {
    const user = requireUser(req);
    const artist = requireUuid(p.artist, 'artist');
    const member = await db.tx({ role: 'service_role' }, (q) =>
      q(`select 1 from playgo_private.artist_memberships where artist_id = $1 and user_id = $2`, [artist, user.sub])
    );
    if (!member.length) throw new ApiError(403, 'forbidden', 'not a member of this artist');
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.eligible_to_earn($1) as eligible, playgo_private.strike_count($1) as strikes`, [artist])
    );
    return { data: { eligible: rows[0].eligible === true, strikes: Number(rows[0].strikes) } };
  });

  // ---- Audio fingerprinting and matching (docs/60) ------------------------
  async function decodeOrFail(buffer) {
    if (!buffer.length) throw new ApiError(400, 'invalid_input', 'send the audio file as the request body');
    try {
      return fingerprintPcm(await decodePcm(buffer));
    } catch (err) {
      if (err instanceof DecodeError && err.code === 'decoder_unavailable') throw new ApiError(501, 'not_implemented', err.message);
      if (err instanceof DecodeError) throw new ApiError(422, 'rule_violation', err.message);
      throw err;
    }
  }

  // A verified rights holder registers a reference recording. The body is the raw audio file.
  route('POST', '/api/v1/holder/references', async (req, buffer) => {
    const user = requireUser(req);
    const title = new URL(req.url, 'http://localhost').searchParams.get('title');
    const v = new Validator({ title });
    const t = v.str('title', { max: 200 });
    v.done();
    // Check the holder before decoding, so unauthorised callers never trigger audio work.
    const holder = await db.tx({ role: 'service_role' }, (q) =>
      q(`select status from playgo_private.rights_holders where user_id = $1`, [user.sub])
    );
    if (!holder.length || holder[0].status !== 'verified') throw new ApiError(403, 'forbidden', 'rights holder is not verified');
    const fp = await decodeOrFail(buffer);
    if (!fp.hashes.length) throw new ApiError(422, 'rule_violation', 'audio is too short to fingerprint');
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.register_reference($1, $2, $3::bigint[], $4::int[]) as id`,
        [user.sub, t, Array.from(fp.hashes, Number), Array.from(fp.times)])
    );
    return { status: 201, data: { id: rows[0].id, hashes: fp.hashes.length } };
  }, { raw: true });

  // The creator uploads a track's audio. If it matches a reference, the match is recorded for the holder.
  route('POST', '/api/v1/studio/tracks/:track/audio', async (req, buffer, p) => {
    const user = requireUser(req);
    const track = requireUuid(p.track, 'track');
    const member = await db.tx({ role: 'service_role' }, (q) =>
      q(`select 1 from public.tracks t join public.releases r on r.id = t.release_id
           join playgo_private.artist_memberships m on m.artist_id = r.artist_id
          where t.id = $1 and m.user_id = $2 and m.permission in ('owner','editor')`, [track, user.sub])
    );
    if (!member.length) throw new ApiError(403, 'forbidden', 'not allowed to upload audio for this track');
    const fp = await decodeOrFail(buffer);
    const best = await db.tx({ role: 'service_role' }, (q) => findBestReference(fp, q));
    if (!best) return { data: { matched: false } };
    const score = Math.min(10000, best.votes * 50);
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.record_match($1, $2, $3) as id`, [track, best.holderId, score])
    );
    return { data: { matched: true, matchId: rows[0].id, scoreBp: score } };
  }, { raw: true });

  // Matches for the caller's rights holder, so they can file claims.
  route('GET', '/api/v1/holder/matches', async (req) => {
    const user = requireUser(req);
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select tm.id, tm.track_id as "trackId", t.title, tm.score_bp as "scoreBp"
           from playgo_private.track_matches tm
           join playgo_private.rights_holders h on h.id = tm.holder_id
           join public.tracks t on t.id = tm.track_id
          where h.user_id = $1 order by tm.created_at desc limit 100`, [user.sub])
    );
    return { data: rows };
  });

  // Settlement is a planned feature. Not implemented; no simulated payouts.
  route('GET', '/api/v1/admin/settlement/preview', async () => {
    throw new ApiError(501, 'not_implemented', 'settlement preview is not implemented yet');
  });

  // ---- Playback (listener) -------------------------------------------------
  route('POST', '/api/v1/playback/sessions', async (req, body) => {
    const user = requireUser(req);
    const v = new Validator(body);
    const track = requireUuid(body.trackId, 'trackId');
    const territory = v.str('territory', { min: 2, max: 2, pattern: /^[A-Z]{2}$/ });
    v.done();
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.open_playback($1, $2, null, $3) as id`, [track, user.sub, territory])
    );
    return { status: 201, data: { sessionId: rows[0].id } };
  });

  route('POST', '/api/v1/playback/sessions/:session/events', async (req, body, p) => {
    const user = requireUser(req);
    const session = requireUuid(p.session, 'session');
    const v = new Validator(body);
    const eventId = body.eventId ? requireUuid(body.eventId, 'eventId') : null;
    if (!eventId) v.fail('eventId', 'required');
    const seq = v.int('seq', { min: 0, max: 1e9 });
    const kind = v.oneOf('kind', PLAYBACK_KINDS);
    const position = v.int('position', { min: 0, max: 86400000 });
    v.done();
    // The session must belong to the caller. Checked before the event is ingested.
    const owned = await db.tx({ role: 'service_role' }, (q) =>
      q(`select 1 from playgo_private.playback_sessions where id = $1 and listener_id = $2`, [session, user.sub])
    );
    if (!owned.length) throw new ApiError(403, 'forbidden', 'session does not belong to you');
    const rows = await db.tx({ role: 'service_role' }, (q) =>
      q(`select playgo_private.ingest_playback($1, $2, $3, $4, $5) as applied`, [session, eventId, seq, kind, position])
    );
    return { data: { applied: rows[0].applied === true } };
  });

  return {
    async handle(req, res, requestId) {
      try {
        const url = new URL(req.url, 'http://localhost');
        const matches = routes.filter((r) => r.re.test(url.pathname));
        if (!matches.length) throw new ApiError(404, 'not_found', 'no such endpoint');
        const r = matches.find((m) => m.method === req.method);
        if (!r) throw new ApiError(405, 'method_not_allowed', 'method not allowed');
        const params = Object.fromEntries(
          r.keys.map((k, i) => [k, decodeURIComponent(url.pathname.match(r.re)[i + 1])])
        );
        const body = r.raw ? await readRaw(req) : ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readJson(req) : {};
        const handler = r.handler;
        const result = await handler(req, body, params);
        // Handlers return data, or { status, data, meta } to set a status code.
        const status = result?.status || 200;
        const payload = result && 'data' in result ? result.data : result;
        sendData(res, status, payload, requestId, result?.meta);
      } catch (err) {
        // Full detail goes to the server log only; the client gets a safe message.
        if (!(err && err.status)) console.error(`[${requestId}]`, err?.code, err?.message);
        sendError(res, toApiError(err), requestId);
      }
    },
  };
}

function mapTrack(r) {
  return { trackId: r.track_id, title: r.title, artist: r.artist_name, release: r.release_title, durationMs: r.duration_ms };
}
