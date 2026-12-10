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
