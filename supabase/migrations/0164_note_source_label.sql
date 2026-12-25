-- What a tafsīr passage is attributed to, said rather than worked out.
--
-- The approved draft of a tafsīr lesson is not one paragraph per ayah. It is a
-- short passage per claim, each marked in its corner with where that claim
-- comes from: «احسن البیان», «معارف القرآن», «تبیان القرآن», «مشترک» for one
-- they agree on, and «مفہومِ آیت» for the plain sense of the ayah, which is
-- nobody's commentary at all.
--
-- Most of those can be read off the passage, because it names its tafsīr in
-- the sentence. «مفہومِ آیت» cannot: it names nothing, and a passage that
-- names nothing must not be given a label by guesswork. So the draft's own
-- mark is kept, and the reading screen shows it.
alter table core.class_note_items
  add column if not exists source_label text;

alter table core.class_note_items
  drop constraint if exists class_note_items_source_label_check;
alter table core.class_note_items
  add constraint class_note_items_source_label_check
  check (source_label is null or (length(btrim(source_label)) between 1 and 60));

comment on column core.class_note_items.source_label is
  'The corner mark of a tafsīr passage, as the approved draft wrote it — never inferred. Null falls back to the tafsīr the passage names, and to no mark at all when it names none.';
