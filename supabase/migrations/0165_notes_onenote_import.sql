-- Bringing a personal OneNote notebook into My Notes.
--
-- The notes being moved live in somebody's own Microsoft account, in OneNote.
-- Copying them in by hand, a page at a time, is the thing this is meant to
-- replace — so the copying is done by the machine, and it has to be safe to
-- press twice. That needs two things remembered about every page it writes:
-- WHERE it came from, so the same OneNote page finds the same page here
-- instead of making a second one, and WHAT WAS IMPORTED, so a page the person
-- has since edited here is left exactly as they left it.
--
-- Nothing in OneNote is written to. The connection asks for reading only.

alter table core.note_sections add column if not exists source text;
alter table core.note_sections add column if not exists source_id text;

alter table core.note_pages add column if not exists source text;
alter table core.note_pages add column if not exists source_id text;
-- The text as it arrived. The page's own body may be edited afterwards, and
-- the two differing is exactly how an edited page is known — so the import
-- can leave it alone rather than writing over somebody's work.
alter table core.note_pages add column if not exists imported_body text;
alter table core.note_pages add column if not exists imported_at timestamptz;
-- What OneNote said about the page when it was taken, so an unchanged page
-- can be skipped instead of fetched again.
alter table core.note_pages add column if not exists source_changed_at timestamptz;

-- One imported thing lands in one place, per person. Two people may import
-- the same shared notebook and each gets their own copy.
create unique index if not exists idx_note_sections_source
  on core.note_sections (user_id, source, source_id) where source_id is not null;
create unique index if not exists idx_note_pages_source
  on core.note_pages (user_id, source, source_id) where source_id is not null;

comment on column core.note_pages.imported_body is
  'The text exactly as it was imported. Differs from body once the person has edited the page here, and the next import then leaves that page alone.';

-- The person's connection to their own Microsoft account.
--
-- One row per person, hanging off the user like the notes themselves: an
-- administrator of the company is a stranger to it. The refresh token is not
-- kept in the clear — it is sealed with a key only the server holds, so the
-- database, its backups and anybody who can read them cannot use it.
create table if not exists core.note_onenote (
  user_id uuid primary key default auth.uid(),
  -- which account was joined, so the person can see they joined the right one
  account text,
  -- the chosen notebook; null until one is picked
  notebook_id text,
  notebook_name text,
  -- sealed refresh token (AES-256-GCM). Never readable from SQL.
  secret text,
  connected_at timestamptz not null default now(),
  last_import_at timestamptz,
  last_error text
);

alter table core.note_onenote enable row level security;

drop policy if exists note_onenote_own on core.note_onenote;
create policy note_onenote_own on core.note_onenote
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on core.note_onenote to authenticated;

comment on table core.note_onenote is
  'One person''s read-only connection to their own OneNote. The token is sealed with a server key; the row alone cannot reach Microsoft.';
