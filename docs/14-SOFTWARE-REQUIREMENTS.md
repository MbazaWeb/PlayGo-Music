# Software requirements specification v1.0 draft
## Scope and actors
Free ad-supported AI music streaming and authorized external distribution; no generation, editing, premium subscriptions or guaranteed earnings. Single identity, web routes /, /studio, /admin and proposed /ads; Android/iOS listener and creator. Actors: guest, listener, creator member/owner, moderator, finance operator, administrator, advertiser member, service worker. Roles additive, privileged grants server controlled.
## Functional requirements
| ID | Requirement | Acceptance |
|---|---|---|
| FR01 | Register, login, reset, logout, profile and consent | Same account on all devices; revoked sensitive session denied |
| FR02 | Browse published catalogue, search, genre, artist, album, charts | Draft/takedown and territory-blocked tracks absent |
| FR03 | Persistent player, queue, seek, shuffle, repeat, background native playback | Navigation preserves audio; interruption recovery tested |
| FR04 | Save likes, follows, playlists, history | Cross-device sync; private library inaccessible to others |
| FR05 | Creator onboarding, team roles, rights disclosure | No self-granted privileged role |
| FR06 | Upload master/artwork, validate, process, submit, schedule and moderate | Invalid files rejected; approved release only after assets ready |
| FR07 | Playback telemetry, dedupe, fraud review, aggregates | Replays/seek jumps cannot create qualifying streams |
| FR08 | Campaign creative, budget, placement, approval and billing | No charge beyond reserved budget or duplicate impression |
| FR09 | Partner program application and review | Versioned eligibility; rejected applicants receive reason |
| FR10 | Revenue receipts, allocation, ledger, statements and payout | Zero eligible revenue = zero pool; balanced ledger; no duplicate payment |
| FR11 | External store selection, delivery, status, statement and takedown | Disabled without signed partner; no invented live status |
| FR12 | Rights disputes, account moderation, audit, appeals | Privileged decisions recorded, takedown stops new playback |
| FR13 | User data export/deletion, consent and support | Private data verified and retention exceptions documented |
## Nonfunctional targets (proposed, measure before release)
API catalogue p95 <500 ms at agreed load; playback start p95 <3s on reference network; 99.9% monthly service availability target; WCAG 2.2 AA target; RPO 24h/RTO 4h initially, tighten financial recovery after risk review. Encrypt transport and backups; least privilege; accessible mobile-first UI; UTC storage/local rendering; localization-ready; no secret in clients. Capacity load tests defined in doc 25. Operational alerts for processing, playback, revenue reconciliation and fraud. No claim of achieved SLA.
## Release scope
MVP: FR01–07, moderation, privacy, basic admin. Ads/partner/finance next; external distribution gated on agreements. Feature flags fail closed. All screens require loading, empty, error, unauthorized and success states. Acceptance matrix in doc 25; open decisions in doc 08 and 29.