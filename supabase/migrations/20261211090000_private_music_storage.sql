insert into storage.buckets (id, name, public, file_size_limit)
values ('playgo-private-music', 'playgo-private-music', false, 262144000);

create policy "PlayGo users can read their own music"
on storage.objects for select to authenticated
using (
  bucket_id = 'playgo-private-music'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "PlayGo users can upload their own music"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'playgo-private-music'
  and array_length(storage.foldername(name), 1) = 1
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and storage.filename(name) ~ '^[0-9a-f]{64}$'
);
