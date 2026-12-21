-- Overwriting a stored file, not just adding one.
--
-- The three storage policies covered reading, adding and removing, which was
-- enough while every upload wrote a fresh path. Importing a muṣḥaf does not:
-- a page of an edition has ONE path, so bringing the same page in again is an
-- overwrite. Without an update policy that overwrite is refused, and a bad
-- import could never be corrected by repeating it.
create policy storage_company_scoped_update on storage.objects
  for update using (
    bucket_id in ('asset-images','title-deeds','agreements','receipts','attachments','mushaf')
    and (storage.foldername(name))[1] = core.current_company_id()::text
  ) with check (
    bucket_id in ('asset-images','title-deeds','agreements','receipts','attachments','mushaf')
    and (storage.foldername(name))[1] = core.current_company_id()::text
  );
