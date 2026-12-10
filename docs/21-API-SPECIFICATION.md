# API contract v1 draft
REST JSON /api/v1; HTTPS; OpenAPI implementation pending. Auth bearer for native, secure SSR cookies for web; CSRF protection for cookie mutations; public endpoints read approved catalogue only. Validate Zod schemas, UUIDs, lengths, enum, MIME/size; reject unknown privileged fields. Cursor pagination limit 1..100. Response {data,meta:{requestId,nextCursor?}}; errors {error:{code,message,fieldErrors?},requestId}; 400 validation,401 auth,403 authorization,404 absent/hidden,409 conflict,422 policy,429 throttling,503 unavailable. UTC ISO dates, money integer minor units + currency. Idempotency-Key for uploads, events, settlement, billing and payouts; bind to actor/request hash; conflicting reuse 409. No secrets or raw stack traces.
| Method and path | Actor | Input / result |
|---|---|---|
| GET /me; PATCH /me | user | profile/preferences -> profile |
| GET /catalog/tracks; /artists/{id}; /releases/{id}; /search | public | query/cursor/territory -> published items |
| POST /playback/sessions | guest/user | trackId,device -> sessionId,mediaUrl,expiresAt |
| POST /playback/events | session owner | eventId,sequence,kind,positionMs,elapsedMs -> ack |
| GET/POST /playlists; PATCH/DELETE /playlists/{id} | listener | title,visibility,version -> playlist |
| PUT/DELETE /likes/{trackId}; /follows/{artistId} | user | idempotent state |
| GET /history | user | cursor -> history |
| POST /artists; PATCH /artists/{id} | creator | profile,version -> artist |
| POST /studio/releases; PATCH /studio/releases/{id} | member | metadata,version -> draft |
| POST /studio/uploads | member | releaseId,kind,mime,size,checksum -> assetId,uploadUrl |
| POST /studio/uploads/{id}/complete | member | checksum -> processing status |
| POST /studio/releases/{id}/submit | member | rights,splits,version -> review |
| GET /studio/analytics; /studio/earnings; /studio/wallet | member | artistId,period -> aggregates |
| POST /studio/partner-applications; /studio/payouts | authorized member | eligibility/amount/currency -> status |
| POST /studio/distribution | member | releaseId,storeIds -> pending |
| POST /admin/releases/{id}/decision; /admin/takedowns | moderator | decision,reason,version -> audit |
| POST /admin/settlements/preview; /admin/settlements/{id}/approve; /post | finance | period,policy,previewHash -> status |
| POST /ads/campaigns; PATCH /ads/campaigns/{id} | advertiser | budget,dates,creative,version -> campaign |
| POST /ads/decision; /ads/events | service/session | placement or signed decision,eventId -> ad/ack |
| POST /webhooks/{provider} | verified provider | signature,raw body,eventId -> durable ack |
| GET /health/live; /health/ready | monitoring | minimal status, no secrets |
Worker contracts: versioned job payload {jobId,assetId,attempt,traceId}; outbox committed with DB transaction; retries idempotent. Signed URLs short-lived; never expose master key; webhook replay window and unique receipt. API version compatibility tests; per-actor quotas, audit privileged calls. Exact JSON schemas, rate limits and OpenAPI generation to be implemented and contract-tested before clients consume endpoints.