-- Claims, disputes, strikes and earnings eligibility (docs/60-CREATOR-POLICY.md).
-- Defaults below are placeholders set by the product owner; change them in docs/60 and here together.
--   MIN_LIVE_TRACKS = 3, STRIKE_LIMIT = 3, DISPUTE_WINDOW = 14 days.

create table playgo_private.rights_holders(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check(length(display_name) between 1 and 200),
  status text not null default 'pending' check(status in ('pending','verified','suspended')),
  created_at timestamptz not null default now()
);

-- Written only by the matching service. Nothing in the API creates a match from a request body.
create table playgo_private.track_matches(
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.tracks(id),
  holder_id uuid not null references playgo_private.rights_holders(id),
  score_bp integer not null check(score_bp between 0 and 10000),
  created_at timestamptz not null default now(),
  unique(track_id, holder_id)
);

create table playgo_private.claims(
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.tracks(id),
  holder_id uuid not null references playgo_private.rights_holders(id),
  match_id uuid not null references playgo_private.track_matches(id),
  policy text not null check(policy in ('block','monetise','track')),
  status text not null default 'open' check(status in ('open','disputed','upheld','released')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique(track_id, holder_id)
);

create table playgo_private.claim_disputes(
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references playgo_private.claims(id),
  artist_id uuid not null references public.artists(id),
  filed_by uuid not null references auth.users(id),
  reason text not null check(length(reason) between 1 and 2000),
  status text not null default 'open' check(status in ('open','resolved')),
  decision text check(decision in ('uphold','release')),
  decided_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table playgo_private.strikes(
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id),
  claim_id uuid not null references playgo_private.claims(id) unique,
  created_at timestamptz not null default now()
);

alter table playgo_private.rights_holders enable row level security;
alter table playgo_private.track_matches enable row level security;
alter table playgo_private.claims enable row level security;
alter table playgo_private.claim_disputes enable row level security;
alter table playgo_private.strikes enable row level security;
grant all on playgo_private.rights_holders, playgo_private.track_matches, playgo_private.claims,
  playgo_private.claim_disputes, playgo_private.strikes to service_role;

create function playgo_private.strike_count(p_artist uuid) returns integer language sql stable set search_path='' as $$
  select count(*)::integer from playgo_private.strikes where artist_id = p_artist
$$;

-- Earnings need a few live tracks and fewer than the strike limit.
create function playgo_private.eligible_to_earn(p_artist uuid) returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from public.artists a where a.id = p_artist and a.status = 'active')
     and (select count(*) from public.tracks t join public.releases r on r.id = t.release_id
           where r.artist_id = p_artist and t.status = 'live') >= 3
     and playgo_private.strike_count(p_artist) < 3
$$;

create function playgo_private.file_claim(p_actor uuid, p_match uuid, p_policy text) returns uuid language plpgsql set search_path='' as $$
declare m playgo_private.track_matches%rowtype; h playgo_private.rights_holders%rowtype; v_id uuid;
begin
  select * into m from playgo_private.track_matches where id = p_match;
  if not found then raise exception 'No such match' using errcode='22023'; end if;
  select * into h from playgo_private.rights_holders where id = m.holder_id;
  if h.user_id <> p_actor then raise exception 'Forbidden' using errcode='42501'; end if;
  if h.status <> 'verified' then raise exception 'Rights holder is not verified' using errcode='42501'; end if;
  if p_policy not in ('block','monetise','track') then raise exception 'Unknown policy' using errcode='22023'; end if;
  insert into playgo_private.claims(track_id, holder_id, match_id, policy)
    values (m.track_id, m.holder_id, m.id, p_policy) returning id into v_id;
  insert into playgo_private.audit_logs(actor_id, action, resource, resource_id) values (p_actor, 'claim', 'track', m.track_id);
  return v_id;
end $$;

create function playgo_private.dispute_claim(p_actor uuid, p_claim uuid, p_reason text) returns uuid language plpgsql set search_path='' as $$
declare c playgo_private.claims%rowtype; v_artist uuid; v_id uuid;
begin
  select * into c from playgo_private.claims where id = p_claim for update;
  if not found then raise exception 'No such claim' using errcode='22023'; end if;
  select r.artist_id into v_artist from public.tracks t join public.releases r on r.id = t.release_id where t.id = c.track_id;
  if not exists(select 1 from playgo_private.artist_memberships m
                where m.artist_id = v_artist and m.user_id = p_actor and m.permission in ('owner','editor')) then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if c.status not in ('open') then raise exception 'Claim cannot be disputed in its current state' using errcode='22023'; end if;
  if c.created_at + interval '14 days' < now() then raise exception 'Dispute window has closed' using errcode='22023'; end if;
  insert into playgo_private.claim_disputes(claim_id, artist_id, filed_by, reason)
    values (p_claim, v_artist, p_actor, p_reason) returning id into v_id;
  update playgo_private.claims set status = 'disputed' where id = p_claim;
  insert into playgo_private.audit_logs(actor_id, action, resource, resource_id) values (p_actor, 'dispute', 'claim', p_claim);
  return v_id;
end $$;

create function playgo_private.decide_dispute(p_admin uuid, p_dispute uuid, p_decision text) returns boolean language plpgsql set search_path='' as $$
declare d playgo_private.claim_disputes%rowtype; v_strikes integer;
begin
  if not exists(select 1 from playgo_private.user_roles where user_id = p_admin and role = 'admin') then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if p_decision not in ('uphold','release') then raise exception 'Unknown decision' using errcode='22023'; end if;
  select * into d from playgo_private.claim_disputes where id = p_dispute for update;
  if not found or d.status <> 'open' then raise exception 'Dispute is not open' using errcode='22023'; end if;
  update playgo_private.claim_disputes set status='resolved', decision=p_decision, decided_by=p_admin, resolved_at=now() where id = p_dispute;
  if p_decision = 'uphold' then
    update playgo_private.claims set status='upheld', decided_at=now() where id = d.claim_id;
    insert into playgo_private.strikes(artist_id, claim_id) values (d.artist_id, d.claim_id);
    v_strikes := playgo_private.strike_count(d.artist_id);
    if v_strikes >= 3 then
      update public.artists set status = 'suspended' where id = d.artist_id;
    end if;
  else
    update playgo_private.claims set status='released', decided_at=now() where id = d.claim_id;
  end if;
  insert into playgo_private.audit_logs(actor_id, action, resource, resource_id) values (p_admin, 'decide_dispute', 'claim_dispute', p_dispute);
  return true;
end $$;

revoke all on function playgo_private.strike_count(uuid), playgo_private.eligible_to_earn(uuid),
  playgo_private.file_claim(uuid,uuid,text), playgo_private.dispute_claim(uuid,uuid,text),
  playgo_private.decide_dispute(uuid,uuid,text) from public, anon, authenticated;
grant execute on function playgo_private.strike_count(uuid), playgo_private.eligible_to_earn(uuid),
  playgo_private.file_claim(uuid,uuid,text), playgo_private.dispute_claim(uuid,uuid,text),
  playgo_private.decide_dispute(uuid,uuid,text) to service_role;

-- Blocked claims remove a track from playback. Monetise and track-only claims do not.
create or replace function playgo_private.can_stream(p_track uuid) returns boolean language sql stable security definer set search_path='' as $$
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
 and not exists(select 1 from playgo_private.claims c where c.track_id=t.id and c.policy='block' and c.status in ('open','disputed','upheld'))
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
