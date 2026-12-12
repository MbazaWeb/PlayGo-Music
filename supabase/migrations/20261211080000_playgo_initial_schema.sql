-- Generated from ordered schema-source files. Review and commit before deployment.

-- SOURCE 01_identity_catalogue.sql
-- Initial schema source. Apply only through generated migration.
create schema playgo_private;
revoke all on schema playgo_private from public, anon, authenticated;
grant usage on schema playgo_private to service_role;
alter default privileges in schema playgo_private revoke execute on functions from public;
alter default privileges in schema playgo_private revoke all on tables from public, anon, authenticated;
create table public.profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '' check(length(display_name)<=100),
 handle text unique check(handle ~ '^[a-z0-9_]{3,30}$'),
 locale text not null default 'en', country char(2), avatar_key text,
 created_at timestamptz not null default now()
);
create table playgo_private.user_roles (
 user_id uuid references auth.users(id) on delete cascade,
 role text check(role in ('admin','moderator','finance_reviewer','finance_approver','sales','support')),
 primary key(user_id,role)
);
create table public.artists (
 id uuid primary key default gen_random_uuid(), slug text not null unique check(slug ~ '^[a-z0-9-]{3,80}$'),
 display_name text not null check(length(display_name) between 1 and 120), bio text not null default '' check(length(bio)<=4000),
 country char(2), artwork_key text, status text not null default 'pending' check(status in ('pending','active','suspended')),
 created_at timestamptz not null default now()
);
create table playgo_private.artist_memberships (
 artist_id uuid references public.artists(id) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade,
 permission text not null check(permission in ('owner','editor','viewer','finance')),
 primary key(artist_id,user_id)
);
create table public.releases (
 id uuid primary key default gen_random_uuid(), artist_id uuid not null references public.artists(id),
 title text not null check(length(title) between 1 and 200), type text not null check(type in ('single','ep','album')),
 status text not null default 'draft' check(status in ('draft','submitted','approved','live','rejected','withdrawn')),
 release_at timestamptz, upc text, artwork_key text, created_at timestamptz not null default now()
);
create table public.tracks (
 id uuid primary key default gen_random_uuid(), release_id uuid not null references public.releases(id),
 title text not null check(length(title) between 1 and 200), position integer not null check(position>0),
 duration_ms integer check(duration_ms>0), isrc text, explicit boolean not null default false,
 language text, status text not null default 'draft' check(status in ('draft','processing','ready','approved','live','withdrawn')),
 created_at timestamptz not null default now(), unique(release_id,position)
);
create table public.genres (id uuid primary key default gen_random_uuid(), slug text unique not null, name text not null);
create table public.track_genres (track_id uuid references public.tracks(id), genre_id uuid references public.genres(id),primary key(track_id,genre_id));
create table public.contributors (track_id uuid references public.tracks(id),artist_id uuid references public.artists(id),role text,primary key(track_id,artist_id,role));
create table playgo_private.assets (
 id uuid primary key default gen_random_uuid(), artist_id uuid references public.artists(id),
 kind text not null check(kind in ('master','rendition','artwork','evidence','ad','report')),
 bucket text not null, object_key text not null, version integer not null default 1 check(version>0),
 byte_size bigint check(byte_size>=0), sha256 text check(sha256 ~ '^[a-f0-9]{64}$'), mime text,
 status text not null default 'reserved' check(status in ('reserved','uploaded','processing','ready','quarantined','deleted')),
 created_at timestamptz not null default now(),unique(bucket,object_key)
);
create table playgo_private.track_assets (
 track_id uuid references public.tracks(id),asset_id uuid references playgo_private.assets(id),rendition text not null,
 primary key(track_id,asset_id)
);
create table playgo_private.upload_sessions (
 id uuid primary key default gen_random_uuid(),asset_id uuid not null references playgo_private.assets(id),
 user_id uuid not null references auth.users(id),expires_at timestamptz not null,
 status text not null default 'reserved' check(status in ('reserved','complete','expired')),idempotency_key text not null unique
);
create table playgo_private.processing_jobs (
 id uuid primary key default gen_random_uuid(),asset_id uuid not null references playgo_private.assets(id),kind text not null,
 status text not null default 'queued' check(status in ('queued','running','retry_wait','succeeded','failed','dead_letter','cancelled')),
 attempts integer not null default 0 check(attempts>=0),lease_until timestamptz,lease_token uuid,next_attempt_at timestamptz not null default now(),error_code text,unique(asset_id,kind)
);
create table playgo_private.moderation_reviews (
 id uuid primary key default gen_random_uuid(),release_id uuid not null references public.releases(id),
 reviewer_id uuid references auth.users(id),decision text not null check(decision in ('approved','rejected','changes_requested')),reason text,created_at timestamptz not null default now()
);
create table playgo_private.rights_declarations (
 id uuid primary key default gen_random_uuid(),track_id uuid not null references public.tracks(id),ai_tool text,
 declared_by uuid not null references auth.users(id),evidence_asset_id uuid references playgo_private.assets(id),
 version integer not null check(version>0),status text not null default 'pending' check(status in ('pending','verified','rejected')),unique(track_id,version)
);
create table playgo_private.ai_providers(id uuid primary key default gen_random_uuid(),code text unique not null,name text not null,status text not null default 'prospective' check(status in ('prospective','active','disabled')));
create table playgo_private.provider_agreements(
 id uuid primary key default gen_random_uuid(),provider_id uuid not null references playgo_private.ai_providers(id),
 version integer not null,status text not null default 'draft' check(status in ('draft','active','revoked','expired')),
 effective_from timestamptz not null,effective_to timestamptz,scopes text[] not null default '{}',
 worldwide boolean not null default false,contract_asset_id uuid references playgo_private.assets(id),
 check(effective_to is null or effective_to>effective_from),unique(provider_id,version)
);
create table playgo_private.provider_accounts(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id),provider_id uuid not null references playgo_private.ai_providers(id),external_subject text not null,credential_ref text,status text not null default 'pending',unique(provider_id,external_subject));
create table playgo_private.provider_tracks(id uuid primary key default gen_random_uuid(),provider_id uuid not null references playgo_private.ai_providers(id),external_track_id text not null,provenance jsonb not null default '{}',unique(provider_id,external_track_id));
create table playgo_private.track_licenses(
 id uuid primary key default gen_random_uuid(),track_id uuid not null references public.tracks(id),
 provider_track_id uuid references playgo_private.provider_tracks(id),agreement_id uuid references playgo_private.provider_agreements(id),
 license_type text not null check(license_type in ('independent','partner')),status text not null default 'pending' check(status in ('pending','verified','revoked')),
 scopes text[] not null default '{}',worldwide boolean not null default false,
 valid_from timestamptz not null default now(),valid_to timestamptz,
 declaration_id uuid not null references playgo_private.rights_declarations(id),
 check(valid_to is null or valid_to>valid_from),
 check((license_type='independent' and agreement_id is null and provider_track_id is null) or (license_type='partner' and agreement_id is not null and provider_track_id is not null))
);
create unique index track_one_verified_license on playgo_private.track_licenses(track_id) where status='verified';
create table playgo_private.license_consents(license_id uuid references playgo_private.track_licenses(id),user_id uuid references auth.users(id),terms_version text not null,accepted_at timestamptz not null default now(),primary key(license_id,user_id));
create table playgo_private.import_jobs(id uuid primary key default gen_random_uuid(),provider_track_id uuid not null references playgo_private.provider_tracks(id),artist_id uuid not null references public.artists(id),idempotency_key text unique not null,status text not null default 'pending');
create table playgo_private.takedowns(id uuid primary key default gen_random_uuid(),track_id uuid not null references public.tracks(id),status text not null default 'active' check(status in ('active','resolved')),reason text not null,created_at timestamptz not null default now());
create index releases_artist_status on public.releases(artist_id,status);
create index tracks_release_status on public.tracks(release_id,status);
create index memberships_user on playgo_private.artist_memberships(user_id);
create index takedowns_track on playgo_private.takedowns(track_id) where status='active';
create index jobs_pending on playgo_private.processing_jobs(next_attempt_at) where status in ('queued','retry_wait');

-- SOURCE 02_listener_playback.sql
create table public.playlists(id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),title text not null check(length(title) between 1 and 150),visibility text not null default 'private' check(visibility in ('private','public')),created_at timestamptz not null default now());
create table public.playlist_tracks(id uuid primary key default gen_random_uuid(),playlist_id uuid not null references public.playlists(id) on delete cascade,track_id uuid not null references public.tracks(id),position integer not null check(position>0),unique(playlist_id,position));
create table public.likes(user_id uuid references auth.users(id) on delete cascade default auth.uid(),track_id uuid references public.tracks(id),created_at timestamptz not null default now(),primary key(user_id,track_id));
create table public.follows(user_id uuid references auth.users(id) on delete cascade default auth.uid(),artist_id uuid references public.artists(id),created_at timestamptz not null default now(),primary key(user_id,artist_id));
create table public.listening_history(user_id uuid references auth.users(id) on delete cascade,track_id uuid references public.tracks(id),last_played_at timestamptz not null,position_ms integer not null check(position_ms>=0),primary key(user_id,track_id));
create table public.user_preferences(user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),settings jsonb not null default '{}' check(jsonb_typeof(settings)='object'));
create table playgo_private.playback_sessions(id uuid primary key default gen_random_uuid(),listener_id uuid references auth.users(id) on delete set null,guest_id text,track_id uuid not null references public.tracks(id),started_at timestamptz not null default now(),expires_at timestamptz not null,territory char(2) not null,policy_version integer not null default 1,check(expires_at>started_at),last_sequence integer not null default -1,last_position_ms integer not null default 0,last_received_at timestamptz,last_kind text,listened_ms bigint not null default 0 check(listened_ms>=0));
create table playgo_private.playback_event_keys(event_id uuid primary key,session_id uuid not null references playgo_private.playback_sessions(id),sequence integer not null check(sequence>=0),received_at timestamptz not null default now(),unique(session_id,sequence));
create table playgo_private.playback_events(event_id uuid not null references playgo_private.playback_event_keys(event_id),session_id uuid not null references playgo_private.playback_sessions(id),received_at timestamptz not null,kind text not null check(kind in ('start','heartbeat','pause','seek','resume','end','buffer','error')),position_ms integer not null check(position_ms>=0),credited_ms integer not null check(credited_ms>=0),primary key(received_at,event_id)) partition by range(received_at);
create table playgo_private.playback_events_default partition of playgo_private.playback_events default;
create table playgo_private.eligible_streams(id uuid primary key default gen_random_uuid(),session_id uuid not null unique references playgo_private.playback_sessions(id),track_id uuid not null references public.tracks(id),qualifying_ms bigint not null check(qualifying_ms>=30000),policy_version integer not null,status text not null default 'pending' check(status in ('pending','eligible','held','invalid')),qualified_at timestamptz not null default now());
create table playgo_private.fraud_flags(id uuid primary key default gen_random_uuid(),session_id uuid references playgo_private.playback_sessions(id),reason text not null,status text not null default 'open' check(status in ('open','confirmed','released')),created_at timestamptz not null default now());
create table playgo_private.daily_track_metrics(day date,track_id uuid references public.tracks(id),territory char(2),streams bigint not null default 0 check(streams>=0),listening_ms bigint not null default 0 check(listening_ms>=0),primary key(day,track_id,territory));
create index playback_session_track_time on playgo_private.playback_sessions(track_id,started_at);
create index playback_event_session_time on playgo_private.playback_events(session_id,received_at);
create index eligible_stream_time on playgo_private.eligible_streams(qualified_at,status);
create index playlists_owner on public.playlists(owner_id);

-- SOURCE 03_advertising_finance.sql
create table playgo_private.advertisers(id uuid primary key default gen_random_uuid(),name text not null,status text not null default 'pending' check(status in ('pending','active','suspended')));
create table playgo_private.advertiser_memberships(advertiser_id uuid references playgo_private.advertisers(id),user_id uuid references auth.users(id),role text not null check(role in ('owner','editor','billing','viewer')),primary key(advertiser_id,user_id));
create table playgo_private.campaigns(id uuid primary key default gen_random_uuid(),advertiser_id uuid not null references playgo_private.advertisers(id),budget_minor bigint not null check(budget_minor>=0),funded_minor bigint not null default 0 check(funded_minor>=0),reserved_minor bigint not null default 0 check(reserved_minor>=0),spent_minor bigint not null default 0 check(spent_minor>=0),currency char(3) not null check(currency ~ '^[A-Z]{3}$'),start_at timestamptz not null,end_at timestamptz not null,status text not null default 'draft' check(status in ('draft','review','approved','active','paused','completed','rejected')),pricing_model text not null check(pricing_model in ('cpm','cpc','fixed')),rate_minor bigint not null check(rate_minor>=0),check(end_at>start_at),check(reserved_minor+spent_minor<=least(budget_minor,funded_minor)));
create table playgo_private.creatives(id uuid primary key default gen_random_uuid(),campaign_id uuid not null references playgo_private.campaigns(id),asset_id uuid not null references playgo_private.assets(id),status text not null default 'pending' check(status in ('pending','approved','rejected')));
create table playgo_private.placements(id uuid primary key default gen_random_uuid(),code text not null unique,enabled boolean not null default false);
create table playgo_private.ad_decisions(id uuid primary key default gen_random_uuid(),campaign_id uuid not null references playgo_private.campaigns(id),session_id uuid references playgo_private.playback_sessions(id),placement_id uuid not null references playgo_private.placements(id),amount_minor bigint not null check(amount_minor>=0),expires_at timestamptz not null,status text not null default 'reserved' check(status in ('reserved','charged','expired','invalid')));
create table playgo_private.ad_impressions(id uuid primary key default gen_random_uuid(),event_id uuid not null unique,decision_id uuid not null unique references playgo_private.ad_decisions(id),validity text not null check(validity in ('pending','valid','invalid')),occurred_at timestamptz not null default now());
create table playgo_private.ad_clicks(id uuid primary key default gen_random_uuid(),event_id uuid unique not null,impression_id uuid not null references playgo_private.ad_impressions(id),validity text not null check(validity in ('pending','valid','invalid')));
create table playgo_private.campaign_charges(id uuid primary key default gen_random_uuid(),campaign_id uuid not null references playgo_private.campaigns(id),decision_id uuid not null unique references playgo_private.ad_decisions(id),amount_minor bigint not null check(amount_minor>=0),currency char(3) not null);
create table playgo_private.invoices(id uuid primary key default gen_random_uuid(),advertiser_id uuid not null references playgo_private.advertisers(id),amount_minor bigint not null check(amount_minor>0),currency char(3) not null,status text not null default 'pending' check(status in ('pending','paid','void','refunded')));
create table playgo_private.receipts(id uuid primary key default gen_random_uuid(),invoice_id uuid not null references playgo_private.invoices(id),provider text not null,provider_ref text not null,amount_minor bigint not null check(amount_minor>0),currency char(3) not null,unique(provider,provider_ref));
create table playgo_private.partner_applications(id uuid primary key default gen_random_uuid(),artist_id uuid not null references public.artists(id),status text not null default 'pending' check(status in ('pending','approved','rejected','suspended')),policy_version integer not null,created_at timestamptz not null default now());
create table playgo_private.eligibility_snapshots(id uuid primary key default gen_random_uuid(),artist_id uuid not null references public.artists(id),policy_version integer not null,metrics jsonb not null,eligible boolean not null,created_at timestamptz not null default now());
create table playgo_private.beneficiaries(id uuid primary key default gen_random_uuid(),kind text not null check(kind in ('artist','provider','platform','contributor')),artist_id uuid references public.artists(id),provider_id uuid references playgo_private.ai_providers(id),user_id uuid references auth.users(id),status text not null default 'pending' check(status in ('pending','verified','suspended')),check((kind='artist' and artist_id is not null and provider_id is null and user_id is null) or (kind='provider' and provider_id is not null and artist_id is null and user_id is null) or (kind='contributor' and user_id is not null and artist_id is null and provider_id is null) or (kind='platform' and artist_id is null and provider_id is null and user_id is null)));
create unique index beneficiary_artist_unique on playgo_private.beneficiaries(artist_id) where artist_id is not null;
create unique index beneficiary_provider_unique on playgo_private.beneficiaries(provider_id) where provider_id is not null;
create unique index beneficiary_contributor_unique on playgo_private.beneficiaries(user_id) where user_id is not null;
create unique index beneficiary_platform_unique on playgo_private.beneficiaries(kind) where kind='platform';
create table playgo_private.revenue_split_versions(id uuid primary key default gen_random_uuid(),license_id uuid not null references playgo_private.track_licenses(id),version integer not null check(version>0),effective_from timestamptz not null,effective_to timestamptz,status text not null default 'draft' check(status in ('draft','active','retired')),check(effective_to is null or effective_to>effective_from),unique(license_id,version));
create table playgo_private.revenue_split_parties(split_version_id uuid references playgo_private.revenue_split_versions(id),beneficiary_id uuid references playgo_private.beneficiaries(id),basis_points integer not null check(basis_points between 1 and 10000),primary key(split_version_id,beneficiary_id));
create table playgo_private.revenue_receipts(id uuid primary key default gen_random_uuid(),source text not null,external_ref text not null,currency char(3) not null check(currency ~ '^[A-Z]{3}$'),amount_minor bigint not null check(amount_minor>=0),received_at timestamptz not null,status text not null default 'pending' check(status in ('pending','cleared','reversed')),unique(source,external_ref));
create table playgo_private.settlement_periods(id uuid primary key default gen_random_uuid(),start_date date not null,end_date date not null,source text not null,currency char(3) not null,status text not null default 'open' check(status in ('open','review','approved','posted','closed')),policy_version integer not null,preview_hash text,reviewer_id uuid references auth.users(id),approver_id uuid references auth.users(id),check(end_date>start_date),check(reviewer_id is null or approver_id is null or reviewer_id<>approver_id),unique(start_date,end_date,source,currency));
create table playgo_private.royalty_allocations(id uuid primary key default gen_random_uuid(),period_id uuid not null references playgo_private.settlement_periods(id),beneficiary_id uuid not null references playgo_private.beneficiaries(id),amount_minor bigint not null check(amount_minor>=0),unique(period_id,beneficiary_id));
create table playgo_private.ledger_accounts(id uuid primary key default gen_random_uuid(),beneficiary_id uuid references playgo_private.beneficiaries(id),account_type text not null check(account_type in ('cash','revenue','expense','payable','reserved','clearing')),currency char(3) not null check(currency ~ '^[A-Z]{3}$'),code text not null unique);
create table playgo_private.ledger_transactions(id uuid primary key default gen_random_uuid(),idempotency_key text not null unique,period_id uuid references playgo_private.settlement_periods(id),description text not null,posted_at timestamptz not null default now());
create table playgo_private.ledger_entries(id uuid primary key default gen_random_uuid(),transaction_id uuid not null references playgo_private.ledger_transactions(id),account_id uuid not null references playgo_private.ledger_accounts(id),currency char(3) not null,debit_minor bigint not null default 0,credit_minor bigint not null default 0,check((debit_minor>0 and credit_minor=0) or (credit_minor>0 and debit_minor=0)));
create index ledger_entries_account on playgo_private.ledger_entries(account_id);
create table playgo_private.payout_requests(id uuid primary key default gen_random_uuid(),beneficiary_id uuid not null references playgo_private.beneficiaries(id),amount_minor bigint not null check(amount_minor>0),currency char(3) not null,status text not null default 'requested' check(status in ('requested','reserved','approved','submitted','pending','paid','failed','unknown','reversed')),idempotency_key text not null unique,created_at timestamptz not null default now());
create table playgo_private.payout_attempts(id uuid primary key default gen_random_uuid(),payout_id uuid not null references playgo_private.payout_requests(id),provider text not null,provider_ref text,status text not null,unique(provider,provider_ref));
create table playgo_private.partner_statements(id uuid primary key default gen_random_uuid(),provider_id uuid not null references playgo_private.ai_providers(id),period_id uuid not null references playgo_private.settlement_periods(id),currency char(3) not null,status text not null default 'draft',unique(provider_id,period_id,currency));
create table playgo_private.partner_payouts(id uuid primary key default gen_random_uuid(),provider_id uuid not null references playgo_private.ai_providers(id),payout_id uuid not null unique references playgo_private.payout_requests(id));
create table playgo_private.reconciliation_items(id uuid primary key default gen_random_uuid(),source text not null,reference text not null,status text not null default 'open',details jsonb not null default '{}',unique(source,reference));

-- SOURCE 04_distribution_operations.sql
create table playgo_private.stores(id uuid primary key default gen_random_uuid(),code text unique not null,name text not null,enabled boolean not null default false);
create table playgo_private.store_policies(id uuid primary key default gen_random_uuid(),store_id uuid not null references playgo_private.stores(id),version integer not null,rules jsonb not null,unique(store_id,version));
create table playgo_private.distribution_releases(id uuid primary key default gen_random_uuid(),release_id uuid not null references public.releases(id),store_id uuid not null references playgo_private.stores(id),status text not null default 'draft' check(status in ('draft','review','approved','submitted','accepted','rejected','live','takedown_pending','removed')),external_id text,unique(release_id,store_id));
create table playgo_private.delivery_attempts(id uuid primary key default gen_random_uuid(),distribution_release_id uuid not null references playgo_private.distribution_releases(id),request_key text unique not null,status text not null default 'pending');
create table playgo_private.external_statements(id uuid primary key default gen_random_uuid(),provider text not null,external_ref text not null,asset_id uuid not null references playgo_private.assets(id),unique(provider,external_ref));
create table playgo_private.external_statement_lines(id uuid primary key default gen_random_uuid(),statement_id uuid not null references playgo_private.external_statements(id),line_key text not null,track_id uuid references public.tracks(id),currency char(3) not null,amount_minor bigint not null,unique(statement_id,line_key));
create table playgo_private.external_receipts(id uuid primary key default gen_random_uuid(),provider text not null,external_ref text not null,amount_minor bigint not null check(amount_minor>=0),currency char(3) not null,unique(provider,external_ref));
create table playgo_private.distribution_takedowns(id uuid primary key default gen_random_uuid(),distribution_release_id uuid not null references playgo_private.distribution_releases(id),status text not null default 'pending');
create table playgo_private.audit_logs(id uuid primary key default gen_random_uuid(),actor_id uuid references auth.users(id) on delete set null,action text not null,resource text not null,resource_id uuid,details jsonb not null default '{}',created_at timestamptz not null default now());
create table playgo_private.outbox_events(id uuid primary key default gen_random_uuid(),topic text not null,payload jsonb not null,idempotency_key text not null unique,status text not null default 'pending' check(status in ('pending','running','sent','failed')),attempts integer not null default 0,created_at timestamptz not null default now());
create table playgo_private.webhook_receipts(provider text,event_id text,received_at timestamptz not null default now(),primary key(provider,event_id));
create table playgo_private.policy_versions(id uuid primary key default gen_random_uuid(),domain text not null,version integer not null,rules jsonb not null,unique(domain,version));
create table playgo_private.deletion_requests(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete set null,status text not null default 'pending',created_at timestamptz not null default now());
create table playgo_private.support_cases(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete set null,subject text not null,status text not null default 'open',created_at timestamptz not null default now());
create table playgo_private.case_messages(id uuid primary key default gen_random_uuid(),case_id uuid not null references playgo_private.support_cases(id),author_id uuid references auth.users(id) on delete set null,body text not null,created_at timestamptz not null default now());
create table playgo_private.rights_claims(id uuid primary key default gen_random_uuid(),track_id uuid not null references public.tracks(id),claimant_id uuid references auth.users(id) on delete set null,evidence_asset_id uuid references playgo_private.assets(id),status text not null default 'pending',created_at timestamptz not null default now());
create table playgo_private.fingerprints(id uuid primary key default gen_random_uuid(),asset_id uuid not null references playgo_private.assets(id),algorithm_version text not null,digest text not null,unique(asset_id,algorithm_version));
create table playgo_private.match_candidates(id uuid primary key default gen_random_uuid(),fingerprint_id uuid not null references playgo_private.fingerprints(id),matched_fingerprint_id uuid not null references playgo_private.fingerprints(id),score numeric not null check(score between 0 and 1),status text not null default 'pending',check(fingerprint_id<>matched_fingerprint_id),unique(fingerprint_id,matched_fingerprint_id));
create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,event_type text not null,resource_id uuid,read_at timestamptz,created_at timestamptz not null default now());
create table public.notification_preferences(user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),settings jsonb not null default '{}');
create table playgo_private.device_tokens(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,token text not null unique,platform text not null);
create table playgo_private.notification_templates(id uuid primary key default gen_random_uuid(),code text not null,locale text not null,version integer not null,body text not null,unique(code,locale,version));
create table playgo_private.notification_delivery_attempts(id uuid primary key default gen_random_uuid(),notification_id uuid not null references public.notifications(id),channel text not null,status text not null default 'queued',idempotency_key text unique not null);
create table playgo_private.marketing_campaigns(id uuid primary key default gen_random_uuid(),name text not null,budget_minor bigint not null default 0 check(budget_minor>=0),currency char(3) not null,status text not null default 'draft');
create table playgo_private.referral_codes(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id),code text not null unique,active boolean not null default false);
create table playgo_private.attribution_events(id uuid primary key default gen_random_uuid(),event_id uuid unique not null,campaign_id uuid references playgo_private.marketing_campaigns(id),referral_id uuid references playgo_private.referral_codes(id),event_type text not null,occurred_at timestamptz not null default now());
create table playgo_private.consent_records(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,purpose text not null,version text not null,granted boolean not null,created_at timestamptz not null default now());
create table playgo_private.newsletter_subscriptions(id uuid primary key default gen_random_uuid(),user_id uuid not null unique references auth.users(id) on delete cascade,subscribed boolean not null default false);
create table playgo_private.sales_accounts(id uuid primary key default gen_random_uuid(),name text not null,advertiser_id uuid references playgo_private.advertisers(id));
create table playgo_private.sales_contacts(id uuid primary key default gen_random_uuid(),account_id uuid not null references playgo_private.sales_accounts(id),name text not null,email text);
create table playgo_private.sales_leads(id uuid primary key default gen_random_uuid(),account_id uuid not null references playgo_private.sales_accounts(id),owner_id uuid references auth.users(id),status text not null default 'new');
create table playgo_private.opportunities(id uuid primary key default gen_random_uuid(),lead_id uuid not null references playgo_private.sales_leads(id),stage text not null default 'qualified',estimated_minor bigint not null default 0 check(estimated_minor>=0),currency char(3) not null);
create table playgo_private.sales_activities(id uuid primary key default gen_random_uuid(),opportunity_id uuid not null references playgo_private.opportunities(id),actor_id uuid references auth.users(id),description text not null,created_at timestamptz not null default now());
create table playgo_private.proposals(id uuid primary key default gen_random_uuid(),opportunity_id uuid not null references playgo_private.opportunities(id),status text not null default 'draft',amount_minor bigint not null check(amount_minor>=0),currency char(3) not null);
create table playgo_private.sales_orders(id uuid primary key default gen_random_uuid(),proposal_id uuid not null references playgo_private.proposals(id),invoice_id uuid references playgo_private.invoices(id),campaign_id uuid references playgo_private.campaigns(id),status text not null default 'draft');
create table playgo_private.promotions(id uuid primary key default gen_random_uuid(),track_id uuid references public.tracks(id),campaign_id uuid references playgo_private.campaigns(id),kind text not null check(kind in ('editorial','sponsored','referral')),status text not null default 'draft',start_at timestamptz,end_at timestamptz,check(end_at is null or start_at is null or end_at>start_at),check(kind<>'sponsored' or campaign_id is not null));
create table playgo_private.promotion_events(id uuid primary key default gen_random_uuid(),promotion_id uuid not null references playgo_private.promotions(id),event_id uuid not null unique,event_type text not null,created_at timestamptz not null default now());
create index notifications_user_time on public.notifications(user_id,created_at desc);
create index support_user_time on playgo_private.support_cases(user_id,created_at desc);
create index outbox_pending on playgo_private.outbox_events(created_at) where status='pending';

-- SOURCE 05_security.sql
-- All application tables are explicitly protected. Private tables are backend-only.
do $$ declare r record; begin
 for r in select tablename from pg_tables where schemaname='playgo_private' loop
 execute format('alter table playgo_private.%I enable row level security',r.tablename);
 execute format('revoke all on table playgo_private.%I from public, anon, authenticated',r.tablename);
 execute format('grant select,insert,update,delete on table playgo_private.%I to service_role',r.tablename);
 end loop;
 for r in select unnest(array['profiles','artists','releases','tracks','genres','track_genres','contributors','playlists','playlist_tracks','likes','follows','listening_history','user_preferences','notifications','notification_preferences']) as name loop
 execute format('alter table public.%I enable row level security',r.name);
 execute format('revoke all on table public.%I from public, anon, authenticated',r.name);
 execute format('grant select,insert,update,delete on table public.%I to service_role',r.name);
 end loop;
end $$;
-- These private helpers have fixed search paths and no caller-supplied identity.
create function playgo_private.is_member(p_artist uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from playgo_private.artist_memberships m where m.artist_id=p_artist and m.user_id=auth.uid())
$$;
create function playgo_private.can_edit_artist(p_artist uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from playgo_private.artist_memberships m where m.artist_id=p_artist and m.user_id=auth.uid() and m.permission in ('owner','editor'))
$$;
-- Worldwide-only conservative pilot gate. Territory-specific licensing is not implemented.
create function playgo_private.can_stream(p_track uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(
 select 1 from public.tracks t join public.releases r on r.id=t.release_id join public.artists a on a.id=r.artist_id
 join playgo_private.track_licenses l on l.track_id=t.id
 join playgo_private.rights_declarations d on d.id=l.declaration_id and d.track_id=t.id
 where t.id=p_track and t.status='live' and r.status='live' and a.status='active'
 and (r.release_at is null or r.release_at<=now())
 and t.duration_ms>0 and l.status='verified' and d.status='verified' and l.worldwide
 and l.valid_from<=now() and (l.valid_to is null or now()<l.valid_to)
 and 'ad_supported_streaming'=any(l.scopes)
 and not exists(select 1 from playgo_private.takedowns k where k.track_id=t.id and k.status='active')
 and exists(select 1 from playgo_private.track_assets ta join playgo_private.assets s on s.id=ta.asset_id where ta.track_id=t.id and s.kind='rendition' and s.status='ready' and s.artist_id=r.artist_id)
 and (l.license_type='independent' or exists(
 select 1 from playgo_private.provider_agreements g join playgo_private.ai_providers p on p.id=g.provider_id
 join playgo_private.provider_tracks pt on pt.id=l.provider_track_id and pt.provider_id=p.id
 where g.id=l.agreement_id and p.status='active' and g.status='active' and g.contract_asset_id is not null and g.worldwide
 and g.effective_from<=now() and (g.effective_to is null or now()<g.effective_to)
 and 'ad_supported_streaming'=any(g.scopes)
 and exists(select 1 from playgo_private.license_consents c join playgo_private.artist_memberships m on m.user_id=c.user_id and m.artist_id=r.artist_id and m.permission='owner' where c.license_id=l.id)
 )))
$$;
create function playgo_private.release_visible(p_release uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.tracks t where t.release_id=p_release and playgo_private.can_stream(t.id))
$$;
revoke all on function playgo_private.is_member(uuid),playgo_private.can_edit_artist(uuid),playgo_private.can_stream(uuid),playgo_private.release_visible(uuid) from public,anon,authenticated;
grant usage on schema playgo_private to anon,authenticated;
grant execute on function playgo_private.is_member(uuid),playgo_private.can_edit_artist(uuid) to authenticated;
grant execute on function playgo_private.can_stream(uuid),playgo_private.release_visible(uuid) to anon,authenticated,service_role;
-- Anonymous policies are separate so they do not need membership helper privileges.
create policy profiles_self on public.profiles for select to authenticated using(user_id=(select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select on public.profiles to authenticated;
grant update(display_name,handle,locale,country) on public.profiles to authenticated;
create policy artists_public on public.artists for select to anon,authenticated using(status='active');
create policy artists_member on public.artists for select to authenticated using(playgo_private.is_member(id));
create policy artists_edit on public.artists for update to authenticated using(playgo_private.can_edit_artist(id)) with check(playgo_private.can_edit_artist(id));
grant select on public.artists to anon,authenticated;
grant update(display_name,bio,country) on public.artists to authenticated;
create policy releases_public on public.releases for select to anon,authenticated using(playgo_private.release_visible(id));
create policy releases_member on public.releases for select to authenticated using(playgo_private.is_member(artist_id));
create policy tracks_public on public.tracks for select to anon,authenticated using(playgo_private.can_stream(id));
create policy tracks_member on public.tracks for select to authenticated using(exists(select 1 from public.releases r where r.id=release_id and playgo_private.is_member(r.artist_id)));
create policy genres_read on public.genres for select to anon,authenticated using(true);
create policy track_genres_read on public.track_genres for select to anon,authenticated using(playgo_private.can_stream(track_id));
create policy contributors_read on public.contributors for select to anon,authenticated using(playgo_private.can_stream(track_id));
grant select on public.releases,public.tracks,public.genres,public.track_genres,public.contributors to anon,authenticated;
create policy playlists_public on public.playlists for select to anon,authenticated using(visibility='public');
create policy playlists_owner on public.playlists for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
grant select on public.playlists to anon,authenticated;
grant insert(title,visibility),update(title,visibility),delete on public.playlists to authenticated;
create policy playlist_items_public on public.playlist_tracks for select to anon,authenticated using(playgo_private.can_stream(track_id) and exists(select 1 from public.playlists p where p.id=playlist_id and p.visibility='public'));
create policy playlist_items_owner on public.playlist_tracks for select to authenticated using(exists(select 1 from public.playlists p where p.id=playlist_id and p.owner_id=(select auth.uid())));
create policy playlist_items_insert on public.playlist_tracks for insert to authenticated with check(playgo_private.can_stream(track_id) and exists(select 1 from public.playlists p where p.id=playlist_id and p.owner_id=(select auth.uid())));
create policy playlist_items_update on public.playlist_tracks for update to authenticated using(exists(select 1 from public.playlists p where p.id=playlist_id and p.owner_id=(select auth.uid()))) with check(exists(select 1 from public.playlists p where p.id=playlist_id and p.owner_id=(select auth.uid())));
create policy playlist_items_delete on public.playlist_tracks for delete to authenticated using(exists(select 1 from public.playlists p where p.id=playlist_id and p.owner_id=(select auth.uid())));
grant select on public.playlist_tracks to anon,authenticated;
grant insert(playlist_id,track_id,position),update(position),delete on public.playlist_tracks to authenticated;
create policy likes_self on public.likes for select to authenticated using(user_id=(select auth.uid()));
create policy likes_add on public.likes for insert to authenticated with check(user_id=(select auth.uid()) and playgo_private.can_stream(track_id));
create policy likes_delete on public.likes for delete to authenticated using(user_id=(select auth.uid()));
grant select,delete on public.likes to authenticated; grant insert(track_id) on public.likes to authenticated;
create policy follows_self on public.follows for select to authenticated using(user_id=(select auth.uid()));
create policy follows_add on public.follows for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.artists a where a.id=artist_id and a.status='active'));
create policy follows_delete on public.follows for delete to authenticated using(user_id=(select auth.uid()));
grant select,delete on public.follows to authenticated;grant insert(artist_id) on public.follows to authenticated;
create policy history_self on public.listening_history for select to authenticated using(user_id=(select auth.uid()));
grant select on public.listening_history to authenticated;
create policy preferences_self on public.user_preferences for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,delete on public.user_preferences to authenticated;grant insert(settings),update(settings) on public.user_preferences to authenticated;
create policy notifications_self on public.notifications for select to authenticated using(user_id=(select auth.uid()));
create policy notifications_read on public.notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select on public.notifications to authenticated;grant update(read_at) on public.notifications to authenticated;
create policy notification_prefs_self on public.notification_preferences for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,delete on public.notification_preferences to authenticated;grant insert(settings),update(settings) on public.notification_preferences to authenticated;
-- Server-managed signup profile creation. Trigger function is not callable by clients.
create function playgo_private.handle_signup() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.profiles(user_id) values(new.id) on conflict(user_id) do nothing;return new;end $$;
revoke all on function playgo_private.handle_signup() from public,anon,authenticated;
create trigger playgo_create_profile after insert on auth.users for each row execute function playgo_private.handle_signup();
insert into public.profiles(user_id) select id from auth.users on conflict(user_id) do nothing;
-- Storage remains R2 for music. No permissive Supabase storage buckets or policies.

-- SOURCE 06_functions.sql
-- Client RPCs use invoker rights; private definer functions derive identity from auth.uid().
create function playgo_private.create_artist(p_slug text,p_name text,p_country text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();v_id uuid;
begin
 if v_user is null or not exists(select 1 from auth.users u where u.id=v_user) then raise exception 'Authentication required' using errcode='42501';end if;
 if p_slug is null or p_slug !~ '^[a-z0-9-]{3,80}$' or p_name is null or length(btrim(p_name)) not between 1 and 120 or (p_country is not null and p_country !~ '^[A-Z]{2}$') then raise exception 'Invalid artist details' using errcode='22023';end if;
 insert into public.artists(slug,display_name,country) values(p_slug,btrim(p_name),p_country) returning id into v_id;
 insert into playgo_private.artist_memberships(artist_id,user_id,permission) values(v_id,v_user,'owner');
 insert into playgo_private.audit_logs(actor_id,action,resource,resource_id) values(v_user,'create','artist',v_id);
 return v_id;
end $$;
revoke all on function playgo_private.create_artist(text,text,text) from public,anon,authenticated;
grant execute on function playgo_private.create_artist(text,text,text) to authenticated;
create function public.create_artist(p_slug text,p_name text,p_country text default null) returns uuid language sql security invoker set search_path='' as $$ select playgo_private.create_artist(p_slug,p_name,p_country) $$;
create function playgo_private.create_release(p_artist uuid,p_title text,p_type text) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not playgo_private.can_edit_artist(p_artist) then raise exception 'Forbidden' using errcode='42501';end if;
 insert into public.releases(artist_id,title,type) values(p_artist,p_title,p_type) returning id into v_id;return v_id;
end $$;
revoke all on function playgo_private.create_release(uuid,text,text) from public,anon,authenticated;
grant execute on function playgo_private.create_release(uuid,text,text) to authenticated;
create function public.create_release(p_artist uuid,p_title text,p_type text) returns uuid language sql security invoker set search_path='' as $$ select playgo_private.create_release(p_artist,p_title,p_type) $$;
create function playgo_private.add_draft_track(p_release uuid,p_title text,p_position integer,p_explicit boolean default false) returns uuid language plpgsql security definer set search_path='' as $$
declare v_artist uuid;v_id uuid;v_status text;
begin
 select artist_id,status into v_artist,v_status from public.releases where id=p_release for update;
 if not found or not playgo_private.can_edit_artist(v_artist) then raise exception 'Forbidden' using errcode='42501';end if;
 if v_status<>'draft' then raise exception 'Release not editable' using errcode='22023';end if;
 insert into public.tracks(release_id,title,position,explicit) values(p_release,p_title,p_position,p_explicit) returning id into v_id;return v_id;
end $$;
revoke all on function playgo_private.add_draft_track(uuid,text,integer,boolean) from public,anon,authenticated;
grant execute on function playgo_private.add_draft_track(uuid,text,integer,boolean) to authenticated;
create function public.add_draft_track(p_release uuid,p_title text,p_position integer,p_explicit boolean default false) returns uuid language sql security invoker set search_path='' as $$ select playgo_private.add_draft_track(p_release,p_title,p_position,p_explicit) $$;
create function playgo_private.declare_rights(p_track uuid,p_tool text,p_evidence uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_artist uuid;v_id uuid;v_version integer;v_status text;
begin
 select r.artist_id,r.status into v_artist,v_status from public.tracks t join public.releases r on r.id=t.release_id where t.id=p_track for update of t,r;
 if not found or not playgo_private.can_edit_artist(v_artist) then raise exception 'Forbidden' using errcode='42501';end if;
 if v_status<>'draft' then raise exception 'Release not editable' using errcode='22023';end if;
 if p_evidence is not null and not exists(select 1 from playgo_private.assets a where a.id=p_evidence and a.artist_id=v_artist and a.kind='evidence' and a.status='ready') then raise exception 'Invalid evidence' using errcode='22023';end if;
 select coalesce(max(version),0)+1 into v_version from playgo_private.rights_declarations where track_id=p_track;
 insert into playgo_private.rights_declarations(track_id,ai_tool,declared_by,evidence_asset_id,version) values(p_track,p_tool,auth.uid(),p_evidence,v_version) returning id into v_id;
 return v_id;
end $$;
revoke all on function playgo_private.declare_rights(uuid,text,uuid) from public,anon,authenticated;
grant execute on function playgo_private.declare_rights(uuid,text,uuid) to authenticated;
create function public.declare_rights(p_track uuid,p_tool text,p_evidence uuid default null) returns uuid language sql security invoker set search_path='' as $$ select playgo_private.declare_rights(p_track,p_tool,p_evidence) $$;
create function public.search_catalog(p_query text,p_limit integer default 25) returns table(track_id uuid,title text,artist_name text,release_title text,duration_ms integer) language sql stable security invoker set search_path='' as $$
 select t.id,t.title,a.display_name,r.title,t.duration_ms from public.tracks t join public.releases r on r.id=t.release_id join public.artists a on a.id=r.artist_id
 where playgo_private.can_stream(t.id) and length(btrim(p_query)) between 1 and 120
 and (strpos(lower(t.title),lower(btrim(p_query)))>0 or strpos(lower(a.display_name),lower(btrim(p_query)))>0 or strpos(lower(r.title),lower(btrim(p_query)))>0)
 order by case when lower(t.title)=lower(btrim(p_query)) then 0 else 1 end,t.title,t.id limit least(greatest(coalesce(p_limit,25),1),100)
$$;
revoke all on function public.create_artist(text,text,text),public.create_release(uuid,text,text),public.add_draft_track(uuid,text,integer,boolean),public.declare_rights(uuid,text,uuid),public.search_catalog(text,integer) from public,anon,authenticated;
grant execute on function public.create_artist(text,text,text),public.create_release(uuid,text,text),public.add_draft_track(uuid,text,integer,boolean),public.declare_rights(uuid,text,uuid) to authenticated;
grant execute on function public.search_catalog(text,integer) to anon,authenticated;
-- Privileged operations are only reachable through a trusted backend. No public service-role credentials.
create function playgo_private.open_playback(p_track uuid,p_listener uuid,p_guest text,p_territory char(2)) returns uuid language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if (p_listener is null)=(p_guest is null) or p_territory is null or p_territory !~ '^[A-Z]{2}$' then raise exception 'Invalid listener' using errcode='22023';end if;
 if not playgo_private.can_stream(p_track) then raise exception 'Unavailable track' using errcode='42501';end if;
 insert into playgo_private.playback_sessions(track_id,listener_id,guest_id,territory,expires_at) values(p_track,p_listener,p_guest,p_territory,clock_timestamp()+interval '2 hours') returning id into v_id;return v_id;
end $$;
-- Backend must authenticate the session owner, rate-limit, validate event payload and handle guest token.
create function playgo_private.ingest_playback(p_session uuid,p_event uuid,p_seq integer,p_kind text,p_position integer) returns boolean language plpgsql security invoker set search_path='' as $$
declare s playgo_private.playback_sessions%rowtype;v_now timestamptz:=clock_timestamp();v_credit integer:=0;v_duration integer;v_delta integer;
begin
 select * into s from playgo_private.playback_sessions where id=p_session for update;
 if not found or s.expires_at<=v_now or not playgo_private.can_stream(s.track_id) then raise exception 'Session unavailable' using errcode='42501';end if;
 if exists(select 1 from playgo_private.playback_event_keys where event_id=p_event and session_id=p_session and sequence=p_seq) then return false;end if;
 select duration_ms into v_duration from public.tracks where id=s.track_id;
 if p_event is null or p_seq is null or p_seq<>s.last_sequence+1 or p_kind is null or p_kind not in ('start','heartbeat','pause','seek','resume','end','buffer','error') or p_position is null or p_position<0 or p_position>v_duration then raise exception 'Invalid event' using errcode='22023';end if;
 if (s.last_sequence=-1 and p_kind<>'start') or (s.last_sequence>=0 and p_kind='start') or s.last_kind in ('end','error') then raise exception 'Invalid transition' using errcode='22023';end if;
 if s.last_kind in ('start','heartbeat','resume') and p_kind in ('heartbeat','pause','end') then
 v_delta:=greatest(0,p_position-s.last_position_ms);
 v_credit:=least(v_delta,15000,greatest(0,floor(extract(epoch from v_now-s.last_received_at)*1000)::integer));
 end if;
 insert into playgo_private.playback_event_keys(event_id,session_id,sequence,received_at) values(p_event,p_session,p_seq,v_now);
 insert into playgo_private.playback_events(event_id,session_id,received_at,kind,position_ms,credited_ms) values(p_event,p_session,v_now,p_kind,p_position,v_credit);
 update playgo_private.playback_sessions set last_sequence=p_seq,last_position_ms=p_position,last_received_at=v_now,last_kind=p_kind,listened_ms=least(v_duration,listened_ms+v_credit) where id=p_session;
 if s.listener_id is not null then insert into public.listening_history(user_id,track_id,last_played_at,position_ms) values(s.listener_id,s.track_id,v_now,p_position) on conflict(user_id,track_id) do update set last_played_at=excluded.last_played_at,position_ms=excluded.position_ms;end if;
 if least(v_duration,s.listened_ms+v_credit)>=30000 then insert into playgo_private.eligible_streams(session_id,track_id,qualifying_ms,policy_version) values(p_session,s.track_id,least(v_duration,s.listened_ms+v_credit),s.policy_version) on conflict(session_id) do nothing;end if;
 return true;
end $$;
-- Qualification is pending until fraud review. No automatic royalty credits.
create function playgo_private.claim_processing_job(p_lease_seconds integer default 120) returns table(job_id uuid,asset_id uuid,lease_token uuid) language plpgsql security invoker set search_path='' as $$
begin
 return query with candidate as (select j.id from playgo_private.processing_jobs j where ((j.status in ('queued','retry_wait') and j.next_attempt_at<=now()) or (j.status='running' and j.lease_until<=now())) and j.attempts<5 order by j.next_attempt_at,j.id for update skip locked limit 1)
 update playgo_private.processing_jobs j set status='running',attempts=j.attempts+1,lease_until=clock_timestamp()+make_interval(secs=>least(greatest(coalesce(p_lease_seconds,120),30),900)),lease_token=gen_random_uuid() from candidate c where j.id=c.id returning j.id,j.asset_id,j.lease_token;
end $$;
create function playgo_private.complete_processing_job(p_job uuid,p_token uuid,p_success boolean,p_error text default null) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 update playgo_private.processing_jobs set status=case when p_success then 'succeeded' when attempts>=5 then 'dead_letter' else 'retry_wait' end,error_code=case when p_success then null else left(coalesce(p_error,'unknown'),100) end,next_attempt_at=clock_timestamp()+interval '1 minute',lease_until=null,lease_token=null where id=p_job and status='running' and lease_token=p_token and lease_until>clock_timestamp();
 return found;
end $$;
revoke all on function playgo_private.open_playback(uuid,uuid,text,char),playgo_private.ingest_playback(uuid,uuid,integer,text,integer),playgo_private.claim_processing_job(integer),playgo_private.complete_processing_job(uuid,uuid,boolean,text) from public,anon,authenticated;
grant execute on function playgo_private.open_playback(uuid,uuid,text,char),playgo_private.ingest_playback(uuid,uuid,integer,text,integer),playgo_private.claim_processing_job(integer),playgo_private.complete_processing_job(uuid,uuid,boolean,text) to service_role;

-- SOURCE 07_financial_guards.sql
-- Ledger and revenue splits: private server-only primitive functions, not a live payment integration.
create function playgo_private.prevent_mutation() returns trigger language plpgsql set search_path='' as $$ begin raise exception 'Immutable record' using errcode='55000';end $$;
create trigger ledger_tx_immutable before update or delete on playgo_private.ledger_transactions for each row execute function playgo_private.prevent_mutation();
create trigger ledger_entry_immutable before update or delete on playgo_private.ledger_entries for each row execute function playgo_private.prevent_mutation();
create trigger audit_immutable before update or delete on playgo_private.audit_logs for each row execute function playgo_private.prevent_mutation();
-- Only the posting function can insert ledger rows as service_role; direct write grants revoked.
revoke insert,update,delete on playgo_private.ledger_transactions,playgo_private.ledger_entries from service_role;
revoke update,delete on playgo_private.audit_logs from service_role;
-- Owner-only private security-definer, granted exclusively to service_role. No user-supplied authorization identity.
create function playgo_private.post_journal(p_key text,p_description text,p_entries jsonb,p_period uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_tx uuid;v_item jsonb;v_account uuid;v_currency char(3);v_debit bigint;v_credit bigint;v_prior jsonb;v_normalized jsonb;v_prior_desc text;v_prior_period uuid;
begin
 if p_key is null or length(p_key) not between 1 and 200 or p_description is null or length(p_description) not between 1 and 500 or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 2 and 1000 then raise exception 'Invalid journal' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key,0));
 -- Normalize before checking retries, preserving duplicates and comparing exact integer amounts.
 select jsonb_agg(jsonb_build_object('account_id',x.account_id,'debit_minor',coalesce(x.debit_minor,0),'credit_minor',coalesce(x.credit_minor,0)) order by x.account_id,coalesce(x.debit_minor,0),coalesce(x.credit_minor,0)) into v_normalized from jsonb_to_recordset(p_entries) as x(account_id uuid,debit_minor bigint,credit_minor bigint);
 select id,description,period_id into v_tx,v_prior_desc,v_prior_period from playgo_private.ledger_transactions where idempotency_key=p_key;
 if found then
 select jsonb_agg(jsonb_build_object('account_id',e.account_id,'debit_minor',e.debit_minor,'credit_minor',e.credit_minor) order by e.account_id,e.debit_minor,e.credit_minor) into v_prior from playgo_private.ledger_entries e where transaction_id=v_tx;
 if v_prior is distinct from v_normalized or v_prior_desc is distinct from p_description or v_prior_period is distinct from p_period then raise exception 'Idempotency conflict' using errcode='23505';end if;
 return v_tx;
 end if;
 if p_period is not null and not exists(select 1 from playgo_private.settlement_periods p where p.id=p_period and p.status='approved' and p.reviewer_id is not null and p.approver_id is not null and p.reviewer_id<>p.approver_id) then raise exception 'Settlement not approved' using errcode='42501';end if;
 insert into playgo_private.ledger_transactions(idempotency_key,description,period_id) values(p_key,p_description,p_period) returning id into v_tx;
 for v_item in select value from jsonb_array_elements(v_normalized) loop
 v_account:=(v_item->>'account_id')::uuid;v_debit:=(v_item->>'debit_minor')::bigint;v_credit:=(v_item->>'credit_minor')::bigint;
 select currency into v_currency from playgo_private.ledger_accounts where id=v_account for share;
 if not found then raise exception 'Unknown account' using errcode='22023';end if;
 insert into playgo_private.ledger_entries(transaction_id,account_id,currency,debit_minor,credit_minor) values(v_tx,v_account,v_currency,v_debit,v_credit);
 end loop;
 if exists(select 1 from playgo_private.ledger_entries where transaction_id=v_tx group by currency having sum(debit_minor)<>sum(credit_minor)) then raise exception 'Unbalanced journal' using errcode='23514';end if;
 return v_tx;
end $$;
revoke all on function playgo_private.post_journal(text,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function playgo_private.post_journal(text,text,jsonb,uuid) to service_role;
-- Immutable effective splits; no overlapping active periods, enforce exact 10000 bps at activation.
create function playgo_private.guard_split_version() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then if old.status<>'draft' then raise exception 'Historical split immutable';end if;return old;end if;
 if tg_op='UPDATE' and old.status<>'draft' then
  if old.status='active' and new.status='retired' and (to_jsonb(new)-'status')=(to_jsonb(old)-'status') then return new;end if;
  raise exception 'Historical split immutable';
 end if;
 if new.status='active' then
 perform pg_advisory_xact_lock(hashtextextended(new.license_id::text,1));
 if not exists(select 1 from playgo_private.track_licenses l where l.id=new.license_id and l.status='verified') then raise exception 'License not verified';end if;
 if (select coalesce(sum(basis_points),0) from playgo_private.revenue_split_parties where split_version_id=new.id)<>10000 then raise exception 'Split must total 10000';end if;
 if exists(select 1 from playgo_private.revenue_split_versions x where x.license_id=new.license_id and x.id<>new.id and x.status='active' and tstzrange(x.effective_from,x.effective_to,'[)') && tstzrange(new.effective_from,new.effective_to,'[)')) then raise exception 'Overlapping active split';end if;
 end if;return new;
end $$;
create trigger guard_split_version before insert or update or delete on playgo_private.revenue_split_versions for each row execute function playgo_private.guard_split_version();
create function playgo_private.guard_split_party() returns trigger language plpgsql set search_path='' as $$
declare v_id uuid;v_status text;
begin
 if tg_op='UPDATE' and new.split_version_id<>old.split_version_id then raise exception 'Cannot move split party';end if;
 v_id:=case when tg_op='DELETE' then old.split_version_id else new.split_version_id end;
 select status into v_status from playgo_private.revenue_split_versions where id=v_id for update;
 if v_status is distinct from 'draft' then raise exception 'Active or historical split immutable';end if;
 if tg_op='DELETE' then return old;else return new;end if;
end $$;
create trigger guard_split_party before insert or update or delete on playgo_private.revenue_split_parties for each row execute function playgo_private.guard_split_party();
-- Reservation primitive for fixed integer-minor-unit ad pricing only; CPM batching is deferred.
create function playgo_private.reserve_ad(p_campaign uuid,p_session uuid,p_placement uuid,p_amount bigint,p_decision uuid) returns uuid language plpgsql security invoker set search_path='' as $$
declare c playgo_private.campaigns%rowtype;d playgo_private.ad_decisions%rowtype;
begin
 if p_decision is null or p_amount is null or p_amount<=0 then raise exception 'Invalid reservation';end if;
 select * into c from playgo_private.campaigns where id=p_campaign for update;
 if not found then raise exception 'Unknown campaign';end if;
 select * into d from playgo_private.ad_decisions where id=p_decision;
 if found then if d.campaign_id<>p_campaign or d.session_id is distinct from p_session or d.placement_id<>p_placement or d.amount_minor<>p_amount then raise exception 'Idempotency conflict';end if;return d.id;end if;
 if c.status<>'active' or c.start_at>now() or c.end_at<=now() or c.pricing_model<>'fixed' or p_amount<>c.rate_minor or c.spent_minor+c.reserved_minor+p_amount>least(c.budget_minor,c.funded_minor) then raise exception 'Campaign unavailable';end if;
 if not exists(select 1 from playgo_private.placements where id=p_placement and enabled) or not exists(select 1 from playgo_private.creatives x join playgo_private.assets a on a.id=x.asset_id where x.campaign_id=p_campaign and x.status='approved' and a.status='ready') then raise exception 'Placement or creative unavailable';end if;
 update playgo_private.campaigns set reserved_minor=reserved_minor+p_amount where id=p_campaign;
 insert into playgo_private.ad_decisions(id,campaign_id,session_id,placement_id,amount_minor,expires_at) values(p_decision,p_campaign,p_session,p_placement,p_amount,now()+interval '5 minutes');
 return p_decision;
end $$;
-- Validity must be established by trusted ad verification before calling this primitive.
create function playgo_private.finalize_ad(p_decision uuid,p_event uuid,p_valid boolean) returns boolean language plpgsql security invoker set search_path='' as $$
declare d playgo_private.ad_decisions%rowtype;c playgo_private.campaigns%rowtype;v_charge boolean;
begin
 select * into d from playgo_private.ad_decisions where id=p_decision for update;
 if not found then raise exception 'Unknown decision';end if;
 if d.status<>'reserved' then return false;end if;
 select * into c from playgo_private.campaigns where id=d.campaign_id for update;
 v_charge:=coalesce(p_valid,false) and d.expires_at>now() and c.status='active' and c.end_at>now();
 if v_charge then
 insert into playgo_private.ad_impressions(event_id,decision_id,validity) values(p_event,p_decision,'valid');
 insert into playgo_private.campaign_charges(campaign_id,decision_id,amount_minor,currency) values(c.id,d.id,d.amount_minor,c.currency);
 end if;
 update playgo_private.campaigns set reserved_minor=reserved_minor-d.amount_minor,spent_minor=spent_minor+case when v_charge then d.amount_minor else 0 end where id=c.id;
 update playgo_private.ad_decisions set status=case when v_charge then 'charged' when d.expires_at<=now() then 'expired' else 'invalid' end where id=d.id;
 return v_charge;
end $$;
revoke all on function playgo_private.reserve_ad(uuid,uuid,uuid,bigint,uuid),playgo_private.finalize_ad(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function playgo_private.reserve_ad(uuid,uuid,uuid,bigint,uuid),playgo_private.finalize_ad(uuid,uuid,boolean) to service_role;

-- SOURCE 08_release_workflows.sql
-- Creator submission and backend-only moderator publication.
create function playgo_private.submit_release(p_release uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare r public.releases%rowtype;
begin
 select * into r from public.releases where id=p_release for update;
 if not found or not playgo_private.can_edit_artist(r.artist_id) then raise exception 'Forbidden' using errcode='42501';end if;
 if r.status='submitted' then return false;end if;
 if r.status<>'draft' then raise exception 'Invalid release state' using errcode='22023';end if;
 if not exists(select 1 from public.tracks where release_id=r.id) or exists(select 1 from public.tracks t where t.release_id=r.id and (not exists(select 1 from playgo_private.rights_declarations d where d.track_id=t.id and d.status in ('pending','verified')) or not exists(select 1 from playgo_private.track_assets ta join playgo_private.assets a on a.id=ta.asset_id where ta.track_id=t.id and a.artist_id=r.artist_id and a.kind='rendition' and a.status='ready'))) then raise exception 'Tracks, rights declarations and ready renditions required' using errcode='22023';end if;
 update public.releases set status='submitted' where id=r.id;
 insert into playgo_private.outbox_events(topic,payload,idempotency_key) values('release.submitted',jsonb_build_object('releaseId',r.id),'release.submitted:'||r.id::text) on conflict(idempotency_key) do nothing;
 insert into playgo_private.audit_logs(actor_id,action,resource,resource_id) values(auth.uid(),'submit','release',r.id);
 return true;
end $$;
revoke all on function playgo_private.submit_release(uuid) from public,anon,authenticated;
grant execute on function playgo_private.submit_release(uuid) to authenticated;
create function public.submit_release(p_release uuid) returns boolean language sql security invoker set search_path='' as $$ select playgo_private.submit_release(p_release) $$;
revoke all on function public.submit_release(uuid) from public,anon,authenticated;
grant execute on function public.submit_release(uuid) to authenticated;
create function playgo_private.accept_partner_license(p_license uuid,p_terms_version text) returns boolean language plpgsql security definer set search_path='' as $$
declare v_artist uuid;v_version text;
begin
 select r.artist_id,g.version::text into v_artist,v_version from playgo_private.track_licenses l join public.tracks t on t.id=l.track_id join public.releases r on r.id=t.release_id join playgo_private.provider_agreements g on g.id=l.agreement_id where l.id=p_license and l.license_type='partner' and l.status in ('pending','verified') and g.status='active' and g.effective_from<=now() and (g.effective_to is null or now()<g.effective_to);
 if not found or auth.uid() is null or not exists(select 1 from playgo_private.artist_memberships m where m.artist_id=v_artist and m.user_id=auth.uid() and m.permission='owner') then raise exception 'Forbidden' using errcode='42501';end if;
 if p_terms_version is distinct from v_version then raise exception 'Terms version mismatch' using errcode='22023';end if;
 insert into playgo_private.license_consents(license_id,user_id,terms_version) values(p_license,auth.uid(),p_terms_version) on conflict(license_id,user_id) do nothing;
 return found;
end $$;
revoke all on function playgo_private.accept_partner_license(uuid,text) from public,anon,authenticated;
grant execute on function playgo_private.accept_partner_license(uuid,text) to authenticated;
create function public.accept_partner_license(p_license uuid,p_terms_version text) returns boolean language sql security invoker set search_path='' as $$ select playgo_private.accept_partner_license(p_license,p_terms_version) $$;
revoke all on function public.accept_partner_license(uuid,text) from public,anon,authenticated;
grant execute on function public.accept_partner_license(uuid,text) to authenticated;
-- Trusted backend resolves actor from verified auth; service_role only. Scheduled publication is separate.
create function playgo_private.review_release(p_actor uuid,p_release uuid,p_decision text,p_reason text default null) returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.releases%rowtype;
begin
 if not exists(select 1 from playgo_private.user_roles where user_id=p_actor and role in ('admin','moderator')) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into r from public.releases where id=p_release for update;
 if not found or r.status<>'submitted' or p_decision is null or p_decision not in ('approved','rejected','changes_requested') then raise exception 'Invalid review state' using errcode='22023';end if;
 if p_decision<>'approved' and coalesce(length(btrim(p_reason)),0)=0 then raise exception 'Reason required' using errcode='22023';end if;
 insert into playgo_private.moderation_reviews(release_id,reviewer_id,decision,reason) values(p_release,p_actor,p_decision,p_reason);
 update public.releases set status=case when p_decision='approved' then 'approved' when p_decision='rejected' then 'rejected' else 'draft' end where id=p_release;
 insert into playgo_private.audit_logs(actor_id,action,resource,resource_id,details) values(p_actor,'review','release',p_release,jsonb_build_object('decision',p_decision));
 return true;
end $$;
create function playgo_private.publish_release(p_actor uuid,p_release uuid) returns boolean language plpgsql security invoker set search_path='' as $$
declare r public.releases%rowtype;
begin
 if not exists(select 1 from playgo_private.user_roles where user_id=p_actor and role in ('admin','moderator')) then raise exception 'Forbidden' using errcode='42501';end if;
 select * into r from public.releases where id=p_release for update;
 if not found or r.status<>'approved' or (r.release_at is not null and r.release_at>now()) then raise exception 'Release not ready' using errcode='22023';end if;
 if not exists(select 1 from public.tracks where release_id=p_release) then raise exception 'No tracks';end if;
 update public.releases set status='live' where id=p_release;
 update public.tracks set status='live' where release_id=p_release;
 -- Atomic rollback if ANY track fails the real rights, takedown, artist and rendition gate.
 if exists(select 1 from public.tracks t where t.release_id=p_release and not playgo_private.can_stream(t.id)) then raise exception 'Publication rights or media gate failed' using errcode='42501';end if;
 insert into playgo_private.audit_logs(actor_id,action,resource,resource_id) values(p_actor,'publish','release',p_release);
 insert into playgo_private.outbox_events(topic,payload,idempotency_key) values('release.published',jsonb_build_object('releaseId',p_release),'release.published:'||p_release::text) on conflict(idempotency_key) do nothing;
 return true;
end $$;
create function playgo_private.withdraw_track(p_actor uuid,p_track uuid,p_reason text) returns boolean language plpgsql security invoker set search_path='' as $$
declare v_id uuid;
begin
 if not exists(select 1 from playgo_private.user_roles where user_id=p_actor and role in ('admin','moderator')) then raise exception 'Forbidden' using errcode='42501';end if;
 if coalesce(length(btrim(p_reason)),0)=0 then raise exception 'Reason required';end if;
 update public.tracks set status='withdrawn' where id=p_track;
 if not found then raise exception 'Track not found';end if;
 insert into playgo_private.takedowns(track_id,reason) values(p_track,p_reason) returning id into v_id;
 insert into playgo_private.audit_logs(actor_id,action,resource,resource_id) values(p_actor,'withdraw','track',p_track);
 insert into playgo_private.outbox_events(topic,payload,idempotency_key) values('track.withdrawn',jsonb_build_object('trackId',p_track,'takedownId',v_id),'track.withdrawn:'||v_id::text);
 return true;
end $$;
revoke all on function playgo_private.review_release(uuid,uuid,text,text),playgo_private.publish_release(uuid,uuid),playgo_private.withdraw_track(uuid,uuid,text) from public,anon,authenticated;
grant execute on function playgo_private.review_release(uuid,uuid,text,text),playgo_private.publish_release(uuid,uuid),playgo_private.withdraw_track(uuid,uuid,text) to service_role;
-- Restrict currency/beneficiary changes on accounts once created, to preserve historical interpretation.
create trigger ledger_account_immutable before update or delete on playgo_private.ledger_accounts for each row execute function playgo_private.prevent_mutation();
revoke update,delete on playgo_private.ledger_accounts from service_role;
-- No authenticated direct modification of publication, rights or finance state.
