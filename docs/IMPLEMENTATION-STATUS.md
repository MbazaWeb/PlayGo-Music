# Implementation status
First foundation PR introduces tested-in-CI candidate pure domain modules for rights eligibility and integer royalty allocation, plus test workflow. No application UI, authentication, live database, media delivery or production payment claimed. Next.js/Expo dependency selection and lockfiles still required. Existing Supabase projects belong to other applications; do not reuse them. New isolated project requires owner to choose organization. Cloudflare credentials/buckets and Vercel team/project must be established separately. AI partner, distributor, advertising and payout contracts are pending. Do not enable monetization or publish unlicensed tracks.

## Aura integration (docs/59)

- `apps/aura`: Aura player plus Studio and Admin pages, built by `npm run build`.
- `backend/`: API v1 slice over the PlayGo schema. 24 backend tests pass in PGlite. The repo-level suite passes (108 tests).
- Not implemented: audio processing, licence issuance, JWKS, guest playback, provider import, settlement. See docs/59 for the full list.
- Creator policy (docs/60): claims, disputes, strikes, eligibility and audio matching (ffmpeg decode, fingerprint, reference registration) are in migrations and backend code, with 50 backend tests passing. Re-matching on new references, upload-first publishing and the revenue ledger are not built.
