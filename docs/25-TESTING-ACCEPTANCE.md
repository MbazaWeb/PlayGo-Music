# Testing and acceptance plan v1 draft
## Strategy
Every requirement has a stable test identifier, owner and evidence in CI. Unit tests (Vitest) for validation, authorization helpers, stream state machine, money allocation and ranking. Integration tests against isolated real PostgreSQL and object-storage test buckets; no production credentials. Contract tests for API schemas, signed URLs, queues and provider callbacks. Playwright for responsive web; physical Android/iOS and Maestro candidate for native. Mock external providers only in nonproduction; label sandbox results. Test data synthetic and resettable. Security: dependency/secret scans, RLS negative tests, IDOR, CSRF, upload abuse, replay, rate limits, session revocation and audit review.
| Gate | Required scenarios |
|---|---|
| T01 Identity FR01 | Signup/login/reset, same account on devices, role escalation denied, revoked session denied |
| T02 Catalogue FR02 | Search, charts, unavailable/territory/explicit filtering, cache invalidation after takedown |
| T03 Player FR03 | Queue, seek, repeat, route navigation, 30-minute locked-phone playback, interruption/Bluetooth, network/URL expiry, no duplicate events |
| T04 Library FR04 | Like/follow/playlist sync, privacy, deletion, concurrent edits |
| T05 Creator FR05–06 | Membership checks, upload interrupted/resumed, invalid bytes, encoding retry, review/rejection, scheduled publish, master inaccessible |
| T06 Streams FR07 | Duplicate event and sequence, seek fraud, implausible elapsed, bot bursts, partition rollover, rollup consistency |
| T07 Ads FR08 | Approval/funding, expired token, frequency cap, consent, concurrent budget reservation, invalid impression reversal, no fill fallback |
| T08 Partner FR09 | Versioned eligibility, appeal, no unauthorized activation |
| T09 Finance FR10 | Zero receipts/denominator, exact minor-unit rounding, split total, duplicate settlement, concurrent withdrawals, failed/replayed provider callbacks, reconciliation, ledger balances |
| T10 Distribution FR11 | Disabled without partner, rejected store, duplicate webhook, unmatched report, cash reconciliation, takedown confirmation |
| T11 Admin/privacy FR12–13 | Cross-role denial, two-person approval, audit immutability, data export/deletion and retention exception |
## Performance and reliability
Proposed initial reference load: 100 concurrent listeners, 10 concurrent uploads, 20 playback event requests/sec sustained for 30 minutes; increase to measured launch forecast before production. Catalogue API p95 <500ms, playback start p95 <3s on defined reference network, API errors <1% excluding intentional 4xx. Run burst, soak, queue backlog, database outage, storage outage, provider timeout and restore drills. Verify RPO/RTO against doc14; monitor memory, CPU, bandwidth, DB locks, query plans and cost. Targets are not achieved results.
## Release gate
All critical tests pass on exact release SHA; no unresolved critical/high exploitable security defects; migrations tested forward and restore rehearsed; accessibility WCAG 2.2 AA checks plus manual keyboard and screen reader; physical mobile smoke; no placeholder interactions; legal/payment/partner feature flags approved; rollback and observability demonstrated. Evidence includes CI run, artifact, environment, device, test count and failures. Failure blocks promotion; exceptions require written risk approval, never waive financial integrity or unauthorized access. No tests implemented or executed by this document.