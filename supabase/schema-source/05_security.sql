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
