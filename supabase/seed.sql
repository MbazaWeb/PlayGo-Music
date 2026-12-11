-- Reference data only. No fake music, paid revenue, admin accounts or active partners.
insert into public.genres(slug,name) values ('gospel','Gospel'),('afrobeat','Afrobeat'),('amapiano','Amapiano'),('bongo-flava','Bongo Flava'),('hip-hop','Hip Hop'),('instrumental','Instrumental') on conflict(slug) do nothing;
insert into playgo_private.ai_providers(code,name) values ('suno','Suno'),('udio','Udio') on conflict(code) do nothing;
insert into playgo_private.placements(code,enabled) values ('inter-track',false),('home-banner',false),('sponsored-playlist',false) on conflict(code) do nothing;
insert into playgo_private.stores(code,name) values ('spotify','Spotify'),('apple-music','Apple Music'),('boomplay','Boomplay') on conflict(code) do nothing;
