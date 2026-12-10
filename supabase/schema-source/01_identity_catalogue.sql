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
