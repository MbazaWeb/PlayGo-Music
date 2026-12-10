# Subsystem dependencies and integration
One monorepo, shared identity/API/database; independently deploy media and processing workers. Define ownership and authoritative records, never duplicate mutable truth across modules.
| Subsystem | Depends on | Emits / owns |
|---|---|---|
| Identity | Auth, profile, membership | identity and grants |
| Catalogue | identity, assets, rights, moderation | published track version |
| Media | storage, queue, encoder | validated rendition |
| Playback | catalogue, gateway, session | playback events |
| Verification | playback, fraud policy | qualified stream |
| Discovery | published catalogue, verified aggregates | search/recommendations |
| Ads | campaign, funding, placement, consent | verified ad event/charge |
| Finance | cleared receipts, streams, splits, fraud | posted ledger |
| Distribution | approved rights, partner contract, catalogue | provider delivery/status |
| AI partners | signed agreement, provenance, consent | track-specific license/split |
| Growth/sales | catalogue, consent, CRM, ads | attributed campaign/order |
| Support | identity, domain case refs | case/audit |
## Integration rules
Versioned REST and event contracts; transactional outbox; eventId, schemaVersion, resourceVersion, traceId, occurredAt. Idempotent consumers, explicit state transitions, retries and dead-letter handling. Avoid circular synchronous calls; no network inside DB financial locks. Catalogue publication requires ready assets and valid rights; search is derived, not authority. Playback continues when ads unavailable but no billing without evidence. Unlicensed provider imports/distribution fail closed. Finance only posts approved snapshots of receipts/eligible streams; no analytics write directly to ledger. Takedown event invalidates search, recommendations, promotion, gateway and partner delivery; authoritative eligibility recheck protects against lag.
## Cross-system gates
Trace upload->encode->review->publish->search->play->verify->aggregate; advertiser order->receipt->campaign->valid impression->settlement->payout; AI partner license->import->split->statement; distribution submit->confirmed status->statement->receipt; rights takedown propagates everywhere. Test dependency failure, replay, stale/out-of-order events, schema compatibility and reconciliation. Owner map, API/event schemas and executable tests pending implementation.