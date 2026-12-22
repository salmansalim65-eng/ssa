-- A personal notebook, kept the way a notebook is kept.
--
-- Class Notes gave a shape that works: the tabs along the top, the pages down
-- one side, and the open page filling the middle. The same shape is wanted for
-- somebody's OWN notes — passports, travel, contacts, things to do — which
-- today live in a notebook on a laptop that can lose its place and refuse to
-- open.
--
-- The difference is who it belongs to. Class notes are the company's: anybody
-- with the permission reads them. These are one person's, so they hang off the
-- USER and not the company, and the policies say user_id = auth.uid() and
-- nothing else. No permission to grant, no sharing, no owner but the writer —
-- an administrator of the company is a stranger to this table.
--
-- A page is one body of text rather than points and examples, because this is
-- not a lesson being recorded: it is a page somebody writes, or pastes in from
-- the notebook they are leaving.

create table if not exists core.note_sections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  -- the tab's colour, as a notebook's tabs are coloured; free text so a hex
  -- from anywhere can be kept without a migration
  colour text not null default '#6b7280' check (length(colour) <= 32),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_note_sections_user on core.note_sections (user_id, position, created_at);

create table if not exists core.note_pages (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references core.note_sections(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  title text not null check (length(btrim(title)) between 1 and 300),
  -- generous: a page pasted out of another notebook can be long, and cutting
  -- somebody's own note in half to fit a column is not a thing to do
  body text not null default '' check (length(body) <= 200000),
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_note_pages_section on core.note_pages (section_id, position, created_at);

alter table core.note_sections enable row level security;
alter table core.note_pages enable row level security;

drop policy if exists note_sections_own on core.note_sections;
create policy note_sections_own on core.note_sections
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists note_pages_own on core.note_pages;
create policy note_pages_own on core.note_pages
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on core.note_sections to authenticated;
grant select, insert, update, delete on core.note_pages to authenticated;

-- A page says when it was last written, so the list can show it without the
-- writer having to remember.
create or replace function core.note_pages_touch()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_note_pages_touch on core.note_pages;
create trigger trg_note_pages_touch before update on core.note_pages
  for each row execute function core.note_pages_touch();
