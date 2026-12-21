-- A mushaf page behind a class note.
--
-- A tafsir class is taught off the page: the teacher points at an ayah on the
-- open muṣḥaf and explains it. Class Notes could hold what was said but not
-- what it was said about, so the notes lost their anchor.
--
-- The page itself is a SCAN, and it is the person's own copy. It is never
-- committed: this repository is public, and a scan somebody paid for has no
-- business in it. It is uploaded to private storage instead, and read back
-- through a signed URL that lasts an hour. The Arabic is never re-typed —
-- the scan is the text, exactly as the calligrapher set it.
--
-- Where each ayah SITS on that scan is kept in the page record as fractions of
-- the image, not pixels, so the same geometry holds whatever size the scan is
-- and whatever width it is shown at. An ayah is a LIST of boxes, because an
-- ayah runs to the end of a line and continues at the right of the next: one
-- box per run of a line it occupies.

insert into storage.buckets (id, name, public)
values ('mushaf', 'mushaf', false)
on conflict (id) do nothing;

-- The three storage policies name their buckets, so the new one joins each.
drop policy if exists storage_company_scoped_select on storage.objects;
create policy storage_company_scoped_select on storage.objects
  for select using (
    bucket_id in ('asset-images','title-deeds','agreements','receipts','attachments','mushaf')
    and (storage.foldername(name))[1] = core.current_company_id()::text
  );

drop policy if exists storage_company_scoped_insert on storage.objects;
create policy storage_company_scoped_insert on storage.objects
  for insert with check (
    bucket_id in ('asset-images','title-deeds','agreements','receipts','attachments','mushaf')
    and (storage.foldername(name))[1] = core.current_company_id()::text
  );

drop policy if exists storage_company_scoped_delete on storage.objects;
create policy storage_company_scoped_delete on storage.objects
  for delete using (
    bucket_id in ('asset-images','title-deeds','agreements','receipts','attachments','mushaf')
    and (storage.foldername(name))[1] = core.current_company_id()::text
  );

create table if not exists core.class_mushaf_pages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references core.companies(id) on delete cascade,
  -- The muṣḥaf's own page number, which is how a class refers to it.
  page_number int not null check (page_number between 1 and 604),
  image_path text not null,
  image_width int not null check (image_width > 0),
  image_height int not null check (image_height > 0),
  -- Ayah number (as text) -> [{x0,y0,x1,y1}] in fractions of the image, 0..1.
  -- In the row rather than in code because it belongs to THIS scan: a
  -- differently cropped scan of the same page needs different fractions, and
  -- correcting them should not need a deploy.
  ayah_boxes jsonb not null default '{}'::jsonb,
  -- A scan taken on a phone carries the phone with it: a status bar at the top
  -- and a home indicator at the bottom. Neither is part of the muṣḥaf. They are
  -- HIDDEN rather than cut out of the file, because the file is the person's
  -- own and re-uploading it is work they should not repeat. Fractions of the
  -- image height; the geometry above stays in FULL-image fractions and the
  -- reader maps it onto whatever window is left, so trimming never moves a
  -- mark off its ayah.
  crop_top numeric(6,5) not null default 0 check (crop_top >= 0 and crop_top < 0.5),
  crop_bottom numeric(6,5) not null default 0 check (crop_bottom >= 0 and crop_bottom < 0.5),
  uploaded_by uuid default auth.uid(),
  uploaded_at timestamptz not null default now(),
  unique (company_id, page_number)
);

alter table core.class_mushaf_pages enable row level security;

create policy class_mushaf_pages_select on core.class_mushaf_pages
  for select using (company_id = core.current_company_id());

-- Writing a page scan is part of keeping class notes, so it rides on the same
-- permission rather than inventing one of its own.
create policy class_mushaf_pages_write on core.class_mushaf_pages
  for all using (
    company_id = core.current_company_id()
    and core.user_has_permission('class_notes', 'edit')
  ) with check (
    company_id = core.current_company_id()
    and core.user_has_permission('class_notes', 'edit')
  );

grant select, insert, update, delete on core.class_mushaf_pages to authenticated;
