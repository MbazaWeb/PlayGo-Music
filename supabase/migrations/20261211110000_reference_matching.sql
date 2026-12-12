-- Reference fingerprints and track matches (docs/60-CREATOR-POLICY.md). Hashes come from the audio
-- fingerprint in backend/src/audio; only the matching service writes here.

create table playgo_private.reference_fingerprints(
  id uuid primary key default gen_random_uuid(),
  holder_id uuid not null references playgo_private.rights_holders(id),
  title text not null check(length(title) between 1 and 200),
  created_at timestamptz not null default now()
);

create table playgo_private.reference_hashes(
  reference_id uuid not null references playgo_private.reference_fingerprints(id) on delete cascade,
  hash bigint not null check(hash between 0 and 4294967295),
  t integer not null check(t >= 0),
  primary key(reference_id, hash, t)
);
create index reference_hashes_hash on playgo_private.reference_hashes(hash);

alter table playgo_private.reference_fingerprints enable row level security;
alter table playgo_private.reference_hashes enable row level security;
grant all on playgo_private.reference_fingerprints, playgo_private.reference_hashes to service_role;

-- Only a verified rights holder can register a reference, and only for themselves.
create function playgo_private.register_reference(p_actor uuid, p_title text, p_hashes bigint[], p_times integer[])
returns uuid language plpgsql set search_path='' as $$
declare h playgo_private.rights_holders%rowtype; v_id uuid;
begin
  select * into h from playgo_private.rights_holders where user_id = p_actor;
  if not found or h.status <> 'verified' then raise exception 'Rights holder is not verified' using errcode='42501'; end if;
  if cardinality(p_hashes) <> cardinality(p_times) or cardinality(p_hashes) = 0 then
    raise exception 'Empty or inconsistent fingerprint' using errcode='22023';
  end if;
  insert into playgo_private.reference_fingerprints(holder_id, title) values (h.id, p_title) returning id into v_id;
  insert into playgo_private.reference_hashes(reference_id, hash, t)
    select v_id, u.hash, u.t from unnest(p_hashes, p_times) as u(hash, t)
    on conflict do nothing;
  insert into playgo_private.audit_logs(actor_id, action, resource, resource_id) values (p_actor, 'register', 'reference', v_id);
  return v_id;
end $$;

-- Records (or strengthens) the match between a track and a rights holder.
create function playgo_private.record_match(p_track uuid, p_holder uuid, p_score_bp integer) returns uuid
language plpgsql set search_path='' as $$
declare v_id uuid;
begin
  if p_score_bp < 0 or p_score_bp > 10000 then raise exception 'Score out of range' using errcode='22023'; end if;
  insert into playgo_private.track_matches(track_id, holder_id, score_bp) values (p_track, p_holder, p_score_bp)
    on conflict (track_id, holder_id) do update set score_bp = greatest(excluded.score_bp, playgo_private.track_matches.score_bp)
    returning id into v_id;
  return v_id;
end $$;

revoke all on function playgo_private.register_reference(uuid,text,bigint[],integer[]), playgo_private.record_match(uuid,uuid,integer)
  from public, anon, authenticated;
grant execute on function playgo_private.register_reference(uuid,text,bigint[],integer[]), playgo_private.record_match(uuid,uuid,integer)
  to service_role;
