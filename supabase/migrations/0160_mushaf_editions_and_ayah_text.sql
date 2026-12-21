-- A whole muṣḥaf, not one page at a time.
--
-- The trial page was a scan the teacher photographed and uploaded, with its
-- geometry measured by hand. That does not scale: a muṣḥaf is hundreds of
-- pages, and nobody is going to photograph and mark every one of them.
--
-- So a page now belongs to an EDITION. An edition is a printing — the Taj
-- Company sixteen-line muṣḥaf, say — and a page of it carries the same page
-- number the printed book does, which is how a class refers to it. Two
-- editions may both have a page 123 and they are different pages, so the page
-- number is unique per edition rather than outright.
--
-- Pages of a published edition come in with their ayah geometry already
-- measured and verified, which is the only honest way to light an ayah across
-- a whole muṣḥaf: a guess that is right on the page you checked and wrong on
-- the next is worse than no highlight at all.
--
-- The teacher's own scan stays exactly as it is, under the edition 'own-scan'.

alter table core.class_mushaf_pages
  add column if not exists edition text not null default 'own-scan';

-- An edition can be longer than the Madani muṣḥaf's 604 pages — the Taj
-- sixteen-line is 548, an Indo-Pak thirteen-line runs past 800.
alter table core.class_mushaf_pages
  drop constraint if exists class_mushaf_pages_page_number_check;
alter table core.class_mushaf_pages
  add constraint class_mushaf_pages_page_number_check
  check (page_number between 1 and 1200);

alter table core.class_mushaf_pages
  drop constraint if exists class_mushaf_pages_company_id_page_number_key;
create unique index if not exists class_mushaf_pages_edition_page_key
  on core.class_mushaf_pages (company_id, edition, page_number);

-- What the page holds, in the order it is read: "6:70", "6:71", ... The keys
-- of ayah_boxes are the same, so an ayah that runs across a page break appears
-- on BOTH pages with only the boxes that are actually on each.
alter table core.class_mushaf_pages
  add column if not exists ayah_keys text[] not null default '{}';
alter table core.class_mushaf_pages
  add column if not exists surah_label text;
alter table core.class_mushaf_pages
  add column if not exists juz_label text;
alter table core.class_mushaf_pages
  add column if not exists source text;

comment on column core.class_mushaf_pages.edition is
  'The printing this page belongs to. Page numbers are the printed book''s own, so they are unique per edition, not outright.';
comment on column core.class_mushaf_pages.ayah_keys is
  'The page''s ayahs in reading order, as "surah:ayah". An ayah split over a page break is listed on both pages.';

-- The words themselves, once for the whole muṣḥaf rather than per edition.
--
-- The Arabic on screen is the SCAN. This text is for the panel beside it: the
-- ayah you tapped, its translation, and what a reciter is reciting. It is
-- reference data, the same for every company, so it is not company-scoped —
-- but it is only readable signed in.
create table if not exists core.mushaf_ayahs (
  surah int not null check (surah between 1 and 114),
  ayah int not null check (ayah > 0),
  -- Indo-Pak orthography, to sit beside an Indo-Pak scan without jarring.
  text_arabic text,
  translation_ur text,
  translation_source text,
  primary key (surah, ayah)
);

alter table core.mushaf_ayahs enable row level security;

drop policy if exists mushaf_ayahs_select on core.mushaf_ayahs;
create policy mushaf_ayahs_select on core.mushaf_ayahs for select using (true);

-- Writing it is a class-notes job, like the pages themselves.
drop policy if exists mushaf_ayahs_write on core.mushaf_ayahs;
create policy mushaf_ayahs_write on core.mushaf_ayahs
  for all using (core.user_has_permission('class_notes', 'edit'))
  with check (core.user_has_permission('class_notes', 'edit'));

grant select, insert, update, delete on core.mushaf_ayahs to authenticated;
