# 59. Aura frontend and API v1 slice

Status: integration slice, not deployed. Branch `feat/aura-foundation`, not pushed or merged.

## What this adds

- `apps/aura/`: the Aura player (IndexedDB library, local scan, fingerprint recognition, Flow mode) moved in unchanged, plus two pages:
  - `studio/`: creator forms for artist, release, track with rights declaration, and submit.
  - `admin/`: review queue (approve, reject, publish), artist approval, rights verification.
- `backend/`: Node ESM API v1 slice over the PlayGo schema (`supabase/schema-source`). Business rules stay in the database (RPCs, RLS, `playgo_private.can_stream`). The API authenticates the caller, chooses the database role, validates input and maps errors to the envelope in docs/21.
- `scripts/build-web.mjs` now also copies `apps/aura`.

## Endpoints

| Method | Path | Role | Database call |
| --- | --- | --- | --- |
| GET | /api/v1/health | public | `select 1` |
| GET | /api/v1/catalog?q= | anon | `public.search_catalog` |
| GET | /api/v1/ai-partners | service | `ai_providers` |
| POST | /api/v1/studio/artists | creator | `public.create_artist` |
| POST | /api/v1/studio/artists/:id/releases | creator | `public.create_release` |
| POST | /api/v1/studio/releases/:id/tracks | creator | `public.add_draft_track` |
| POST | /api/v1/studio/tracks/:id/rights | creator | `public.declare_rights` |
| POST | /api/v1/studio/releases/:id/submit | creator | `public.submit_release` |
| POST | /api/v1/studio/tracks/:id/import | creator | refused without an active partner agreement; otherwise 501 |
| GET | /api/v1/admin/releases?status= | admin | queue read |
| POST | /api/v1/admin/releases/:id/review | admin | `playgo_private.review_release` |
| POST | /api/v1/admin/releases/:id/publish | admin | `playgo_private.publish_release` |
| POST | /api/v1/admin/artists/:id/status | admin | `public.artists.status` |
| POST | /api/v1/admin/rights/:id/verify | admin | `rights_declarations.status` |
| POST | /api/v1/admin/tracks/:id/withdraw | admin | `playgo_private.withdraw_track` |
| GET | /api/v1/admin/settlement/preview | admin | 501, not implemented |
| POST | /api/v1/playback/sessions | listener | `playgo_private.open_playback` |
| POST | /api/v1/playback/sessions/:id/events | listener | `playgo_private.ingest_playback` |

Admin is checked against `playgo_private.user_roles` in the database, never against a token claim.

## Decisions

- **No built-in AI generator.** `docs/08-DECISIONS.md` says "no generation", and partner outputs need signed licences. The generator in the earlier prototype is not ported. AI tracks enter only through partner agreements, and the import endpoint refuses until one is active.
- **Artist activation is admin-only.** Live checks confirmed that authenticated users get `permission denied` when they try to write `artists.status`, `releases.status`, `tracks.status`, `track_licenses`, `user_roles`, or the private `assets` table directly. The only path is the RPCs and the admin endpoints.
- **Service role is the privileged path.** Admin, playback and processing calls run as `service_role` with the verified caller's id passed as the actor, so the RPC audit trail records the right person.

## Verified

`cd backend && npm test`: 24 tests against the real schema (100 tables) running in PGlite. They cover the creator-to-publish flow, catalogue visibility, and these negative cases:

- anonymous and non-admin callers are refused
- a creator cannot review, publish, or activate their own artist
- a creator cannot add releases to, or submit, someone else's artist's work
- publishing before approval, or while the artist is pending, is blocked
- AI import is refused without an agreement
- playback from another user's session is refused, and out-of-order events are rejected
- a withdrawn track disappears from the catalogue

`npm test` at the repo root: 108 tests, including build checks for `apps/aura`.

## Mock, sandbox, production

| Area | Status |
| --- | --- |
| Database schema | Real PlayGo SQL, run in PGlite. Not yet run on a Supabase project. |
| Auth | HS256 Supabase-style token verification. JWKS and asymmetric keys are not implemented. |
| Audio processing and renditions | Not implemented. Tests seed a `ready` rendition directly. |
| Licence issuance | Not implemented. Tests insert an independent licence directly. |
| Playback guests | Not implemented. Listener tokens only. |
| Provider import | Gated; no provider connected; returns 501 after the gate. |
| Settlement | Not implemented; preview returns 501. No simulated payouts. |
| Aura frontend | Pages render and their scripts parse. Not yet exercised in a browser against the API. |

## Remaining before production

1. Run the schema on a Supabase project and confirm the default grants match the harness.
2. JWKS verification, rate limits, telemetry and the other gates in docs/35 and docs/36.
3. Real processing pipeline for renditions and licence issuance, with audit.
4. Browser tests for the Studio and Admin pages against a running API.
5. Decide how the Aura player replaces `apps/web` (docs/08).
