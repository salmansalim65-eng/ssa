-- The same picture may sit on two pages of a OneNote notebook.
--
-- OneNote gives an identical picture the same resource id wherever it appears
-- in a section. 0166 allowed each id once per PERSON, so the second page
-- carrying it was refused and the whole import stopped there. Files belong to
-- a page (their path and their delete-cascade both hang off it), so the rule
-- is once per PAGE: pressing import twice still stores nothing twice.
--
-- Looser than the index it replaces, so no existing row can break it.

drop index if exists core.idx_note_files_source;
create unique index idx_note_files_source
  on core.note_files (user_id, page_id, source, source_id) where source_id is not null;
