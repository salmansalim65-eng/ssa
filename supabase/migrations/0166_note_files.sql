-- What a page carries besides its words.
--
-- A OneNote page is often a picture of something — a passport, a receipt, a
-- photographed page — or a file clipped into it. Bringing only the text across
-- would leave the part that mattered behind, so the pictures and the files
-- come too, into SSA's own private storage, under the page they belong to.
--
-- They are as private as the notes: the folder is the person's own user id,
-- and the policy says so. Nobody else — no colleague and no administrator of
-- the company — can list or read them, and the bucket is not public, so a
-- link only works for the few minutes it is signed for.
--
-- A handwritten page cannot be read as text at all. OneNote is read-only here
-- and nothing can be converted inside it, so those pages are exported by hand
-- as PDF and attached to the page here — the same table, the same folder, the
-- same policy; only `source` says which way it arrived.

insert into storage.buckets (id, name, public)
values ('note-files', 'note-files', false)
on conflict (id) do nothing;

-- These policies are the person's own, not the company's: My Notes hangs off
-- the user, so its files do too. The first folder of the path is the owner.
drop policy if exists note_files_own_select on storage.objects;
create policy note_files_own_select on storage.objects
  for select using (
    bucket_id = 'note-files' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists note_files_own_insert on storage.objects;
create policy note_files_own_insert on storage.objects
  for insert with check (
    bucket_id = 'note-files' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists note_files_own_update on storage.objects;
create policy note_files_own_update on storage.objects
  for update using (
    bucket_id = 'note-files' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists note_files_own_delete on storage.objects;
create policy note_files_own_delete on storage.objects
  for delete using (
    bucket_id = 'note-files' and (storage.foldername(name))[1] = auth.uid()::text
  );

create table if not exists core.note_files (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references core.note_pages(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  -- where the bytes are, inside the person's own folder
  path text not null,
  name text not null check (length(btrim(name)) between 1 and 300),
  content_type text,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  -- 'image' is shown on the page; 'file' is offered to open or save
  kind text not null default 'file' check (kind in ('image', 'file')),
  -- 'onenote' came with an import, 'manual' was attached here by hand
  source text not null default 'manual' check (source in ('onenote', 'manual')),
  -- the OneNote resource it came from, so a second import finds the same file
  -- instead of storing it again
  source_id text,
  position int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_note_files_page on core.note_files (page_id, position, created_at);
create unique index if not exists idx_note_files_source
  on core.note_files (user_id, source, source_id) where source_id is not null;

alter table core.note_files enable row level security;

drop policy if exists note_files_own on core.note_files;
create policy note_files_own on core.note_files
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on core.note_files to authenticated;

comment on table core.note_files is
  'Pictures and files belonging to a page of My Notes. As private as the page: the storage folder is the owner''s user id and the policy allows nobody else.';
