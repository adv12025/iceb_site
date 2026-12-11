-- ============================================================================
-- Content file storage (run once in Supabase SQL Editor, AFTER migration 0012)
-- Public read, CR-only upload. No service key ever reaches the browser.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'content',
  'content',
  true,
  52428800, -- 50 MB
  array[
    'application/pdf',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public bucket URLs work without a SELECT policy. Deliberately do NOT add a
-- public SELECT policy: that would let anyone list every uploaded file path.
-- Only the exact public URL a page already links to is readable.
drop policy if exists "content public read" on storage.objects;

drop policy if exists "content CR upload" on storage.objects;
create policy "content CR upload"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'content'
    and name ~ '^(notes|archive)/[A-Za-z0-9._/-]+$'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'cr' and is_active
    )
  );

drop policy if exists "content CR update" on storage.objects;
create policy "content CR update"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'content'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'cr' and is_active
    )
  );

drop policy if exists "content CR delete" on storage.objects;
create policy "content CR delete"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'content'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'cr' and is_active
    )
  );
