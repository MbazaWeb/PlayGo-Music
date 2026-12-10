# Implementation master plan v1 draft
## Governance
Docs 01–56 form initial baseline; doc14 requirements, doc15 physical contract, doc21 API and doc25 acceptance govern implementation. Resolve conflicts by recorded decision and update affected docs, not silent assumptions. Confirmed: PlayGo Music, AI-first catalogue, no generation, free listening/creator uploads, advertising-funded monetization, authorized external distribution, unified account/backend. Proposed: advertiser path, 55% or other split, eligibility thresholds, stack, branding, launch markets. Open: legal, partner, payment/ad providers, budgets. Public repo, no secrets.
## Sequenced delivery
| Stage | Deliverables | Exit gate |
|---|---|---|
| 0 Decisions and spike | approve scope, provider budget, rights policy; prove background playback, signed delivery and queue encoding | recorded decisions, real-device/media proof, revised docs |
| 1 Foundation | monorepo, shared contracts, env validation, auth, migrations/RLS, CI, design tokens | T01, RLS negative tests, no secrets |
| 2 Catalogue/media | artist memberships, uploads, private buckets, FFmpeg jobs, review, publish, takedown | T02/T05 end-to-end, recovery and access tests |
| 3 Listener | responsive web, player, discovery/search, library, history, Android/iOS shells and native player | T03/T04 physical devices and web |
| 4 Creator/admin analytics | validated events, fraud review, aggregates, studio/admin workflow, partner eligibility | T06/T08/T11, real data, no fake metrics |
| 5 Advertising | admin campaigns, direct ad sales, proposed self-service /ads, budget and verified billing | T07, signed terms, actual payment sandbox and reconciliation |
| 6 Finance | receipts, split versioning, ledger, settlement, payouts, reconciliation | T09 and accountant/payment review, feature flag until real readiness |
| 7 Distribution | signed provider, store policy, delivery/status, report ingestion, takedowns | T10 with authorized provider evidence; otherwise disabled |
| 8 Release | security/performance/accessibility, backup/restore, monitoring, legal gate, staged web/mobile | doc25 exact SHA evidence and approved release |
## Work rules
Each ticket links requirement, migration/API/UI/tests, acceptance and dependency; no UI-only placeholders. Small reviewed PRs, exact SHA CI, no force push to main. Implement vertical slices from database to UI; feature flags disable incomplete money and provider flows. Document ADRs and change log. Use synthetic fixtures only in test/dev; production metrics from verified data. Never report successful payment, distribution or moderation until authoritative acknowledgement. Separate developer/test/production permissions.
## Release sequencing and commercial risks
Free catalogue pilot may launch after rights, privacy, moderation, storage and listener gates with clear non-monetized status. Activate creator ad royalties only after collected receipts, approved terms and ledger/payout gates. External distribution later only after commercial agreements. Do not imply guaranteed earnings. Monitor retained listeners, catalogue quality, cost per listening hour, ad fill and net CPM, fraud, settlement and support. Stop expansion if contribution margin or rights risk unacceptable. No estimates of delivery dates until team and budget known.
## Definition of done
Working real end-to-end path, permissions, error/retry states, tested migrations, exact CI evidence, accessible responsive UI, monitoring/runbook, documented decision, deployment/rollback and acceptance sign-off. Documentation baseline complete in coverage, not proof of implementation. Physical SQL, executable OpenAPI, Figma and live provider integration are implementation artifacts still pending.

## Commercial vertical slices
During stage 0 validate marketing positioning, rights-cleared creator recruitment and advertiser discovery. During stages 3–4 deliver consented attribution, public landing pages and aggregate growth reports. During stage 5 implement CRM/order-to-campaign workflow and sponsored promotions with budget, disclosure and fraud controls. Apply docs 30–34 readiness gates before public marketing, paid campaigns, royalty activation or external distribution. Sales and marketing must not bypass financial or rights controls.


## Media engineering and AI partner gates
Apply docs 35–36 for authorized AI partner licenses, import and three-party settlement; no free-tier commercialization without express permission. Stage 0 includes real-device playback and secure media gateway spikes (37–40). Stages 1–3 implement storage lifecycle, queues and player/media contracts (37–41,48,55). Stage 4 implements verification, fraud, rights matching, search and analytics (42–44,47,49). Stages 5–7 integrate payment and partner contracts (35–36,45). Notifications, localization and support are staged vertical slices (46,52,54). Stage 8 requires measured load, restore and monitoring, store compliance and developer quality gates (50–51,53,56). All commercial rights, money and store gates remain pending until verified. Documentation is not proof of execution.
