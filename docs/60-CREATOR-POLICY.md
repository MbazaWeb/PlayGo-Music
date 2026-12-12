# 60. Creator policy: open upload, claims and earnings

Status: decided by the product owner on 2026-12-11. Implementation partly done (see "Built" and "Not built"). This supersedes the parts of docs/08 and docs/35 listed below.

## Decisions

| Topic | Decision |
| --- | --- |
| Signup | Open to any signed-in user. Creating an artist is allowed; earning is not (see eligibility). |
| Publishing | Upload-first, matched after upload. Target flow: tracks go live once automated checks pass; matching runs on upload and when reference files change. **Not yet switched on**; see "Not built". |
| Claims | Only verified rights holders with a registered reference can file. Outcomes: block, monetise, track. |
| Disputes | An artist on the track can dispute an open claim within 14 days. Only admins decide. |
| Strikes | An upheld dispute adds one strike. Three strikes suspend the artist. |
| AI tracks | Allowed with disclosure, under the same claim rules. No built-in generator. |
| Earnings eligibility | At least 3 live tracks, fewer than 3 strikes, artist active. |
| Revenue split (placeholder) | Ad revenue: 55% creator, 45% platform. Monetised claim: 55% to the rights holder, 45% platform, nothing to the creator for that track. |

Placeholders (14 days, 3 tracks, 3 strikes, 55/45) are defaults chosen to ship. Change them here and in the migration together.

## Built

- Migration `supabase/migrations/20261211100000_claims_strikes_eligibility.sql`: rights holders, track matches (written only by the matching service), claims, disputes, strikes, eligibility functions, and `can_stream` updated so blocking claims stop playback.
- API: `POST /rights-holders`, `POST /admin/rights-holders/:id/status`, `POST /holder/claims`, `POST /studio/claims/:id/dispute`, `POST /admin/disputes/:id/decide`, `GET /studio/artists/:id/eligibility`.
- Matching: `supabase/migrations/20261211110000_reference_matching.sql` and `backend/src/audio/`. Holders register reference recordings; creators upload track audio; a match is recorded for the holder when at least 12 aligned hashes agree (`MIN_VOTES`). Score is 50 basis points per vote, capped at 10000 (placeholder). Decoding uses ffmpeg with no shell. Routes: `POST /holder/references?title=`, `POST /studio/tracks/:id/audio`, `GET /holder/matches`.
- 50 backend tests pass in PGlite, including fingerprint unit tests and the API matching flow.
- Earlier claim, dispute and strike tests: pending holders refused, verified holders block a track, disputes keep the block until decided, releasing restores playback, three upheld strikes suspend the artist.

## Not built (and why)

1. **Re-matching when references change.** Matching runs when a track's audio is uploaded. Adding a new reference does not re-check existing tracks yet.
2. **Matching limits.** Repetitive audio (loops, repeated tones) can produce false matches; the synthetic test with repeated melodies did, and a sharpness check is not yet in place. Matching needs evaluation on real recordings before it drives claims.
3. **Upload-first publishing.** Going live without admin review is unsafe until matching exists, so releases still go through admin review. Switch it on only after matching runs.
4. **Revenue ledger and payouts.** The split above is a decision, not code. The ledger in docs/22 must be built, and a payment provider chosen, before any money moves. Settlement still returns 501.
5. **Holder identity checks.** Holders are verified by an admin by hand for now.
6. **Legal review.** Copyright and the AI-disclosure rule need review in the Tanzanian and target markets before launch.

## Superseded

- docs/08: "no generation" and "free ad-supported launch" remain true for the platform, but AI tracks are now allowed with disclosure (this section).
- docs/35: "no unlicensed publishing" is replaced by the claims model above: anything can be uploaded, rights holders can claim it, and claimed tracks are blocked or monetised by the holder.
