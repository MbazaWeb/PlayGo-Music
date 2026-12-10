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
