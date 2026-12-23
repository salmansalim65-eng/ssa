-- A class belongs to a sūra, and a note belongs to an ayah.
--
-- Until now a tafsīr note was tied to nothing in particular: it sat under a
-- topic whose title happened to mention a page. That breaks twice. A page
-- number only means something inside one printing, so the same note is lost
-- the moment the class reads from a different muṣḥaf — and a page is not one
-- sūra: page 265 of the Taj sixteen-line carries the end of Banī Isrā'īl AND
-- the opening of al-Kahf, and a note tied to that page would attach itself to
-- both.
--
-- So the anchor is the ayah itself, "17:1", which is the same ayah in every
-- printing ever set. A page then shows the notes of the ayahs that are
-- actually on it, and an ayah of another sūra on the same page shows its own
-- notes or none.
alter table core.class_note_items
  add column if not exists ayah_key text;

alter table core.class_note_items
  drop constraint if exists class_note_items_ayah_key_check;
alter table core.class_note_items
  add constraint class_note_items_ayah_key_check
  check (ayah_key is null or ayah_key ~ '^[0-9]{1,3}:[0-9]{1,3}$');

create index if not exists class_note_items_ayah_key_idx
  on core.class_note_items (ayah_key) where ayah_key is not null;

comment on column core.class_note_items.ayah_key is
  'The ayah this note explains, as "surah:ayah" — never a page number, which belongs to a printing rather than to the Qur''an.';

-- Which sūra a class is taught from, so its own pages can be opened from its
-- tab without hunting through the whole muṣḥaf. Null for a class that is not
-- read off one sūra, which is most of them.
alter table core.class_sessions
  add column if not exists surah int;

alter table core.class_sessions
  drop constraint if exists class_sessions_surah_check;
alter table core.class_sessions
  add constraint class_sessions_surah_check
  check (surah is null or surah between 1 and 114);

comment on column core.class_sessions.surah is
  'The sūra this class reads, 1..114. Null when the class is not tied to one.';

-- The pages of a printing that carry a given sūra, in order.
--
-- A page lists its own ayahs, so this is asked of the pages themselves rather
-- than worked out from a table of where each sūra starts: a page that was
-- never imported has no business appearing in the list, and one whose ayahs
-- were never measured is not there to appear.
create or replace function core.mushaf_pages_for_surah(p_edition text, p_surah int)
returns table (page_number int)
language sql
stable
security invoker
set search_path = core, public
as $$
  select p.page_number
  from core.class_mushaf_pages p
  where p.edition = p_edition
    and exists (
      select 1 from unnest(p.ayah_keys) as k
      where split_part(k, ':', 1) = p_surah::text
    )
  order by p.page_number
$$;

grant execute on function core.mushaf_pages_for_surah(text, int) to authenticated;

-- The assistant writes notes through this function, so it has to be able to
-- say which ayah a note explains. Anything else about it is unchanged.
create or replace function core.gpt_class_save_notes(p_token text, p_class_id uuid, p_topics jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_company uuid;
  v_user uuid;
  v_status text;
  tp jsonb;
  it jsonb;
  v_topic uuid;
  v_title text;
  v_found text;
  v_new boolean;
  v_pos int;
  v_n int;
  v_kind text;
  v_body text;
  v_ayah text;
  v_out jsonb := '[]'::jsonb;
begin
  select k.company_id, k.user_id into v_company, v_user from core.class_token_check(p_token, true) k;
  select s.status into v_status from core.class_sessions s where s.id = p_class_id and s.company_id = v_company for update;
  if v_status is null then
    raise exception 'No such class. Use find_classes to get its class_id.' using errcode = '22023';
  end if;
  if v_status = 'final' then
    raise exception 'This class is marked final in SSA. Ask the user to reopen it before saving notes.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_topics) is distinct from 'array' or jsonb_array_length(p_topics) = 0 then
    raise exception 'Send topics: a list of {title, notes[]}.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_topics) > 60 then
    raise exception 'At most 60 topics in one save.' using errcode = '22023';
  end if;

  for tp in select * from jsonb_array_elements(p_topics) loop
    v_title := btrim(coalesce(tp->>'title', ''));
    v_topic := null;
    v_new := false;
    if tp ? 'topic_id' and nullif(tp->>'topic_id', '') is not null then
      begin
        select t.id, t.title into v_topic, v_title from core.class_topics t
         where t.id = (tp->>'topic_id')::uuid and t.class_id = p_class_id;
      exception when invalid_text_representation then v_topic := null;
      end;
      if v_topic is null then
        raise exception 'topic_id % is not a topic of this class.', tp->>'topic_id' using errcode = '22023';
      end if;
    else
      if v_title = '' or length(v_title) > 300 then
        raise exception 'Each topic needs a title (up to 300 characters).' using errcode = '22023';
      end if;
      select t.id, t.title into v_topic, v_found from core.class_topics t
       where t.class_id = p_class_id and core.class_norm(t.title) = core.class_norm(v_title);
      if v_topic is not null then
        v_title := v_found;
      else
        insert into core.class_topics (class_id, title, position)
        values (p_class_id, v_title,
                coalesce((select max(t.position) + 1 from core.class_topics t where t.class_id = p_class_id), 0))
        returning id into v_topic;
        v_new := true;
      end if;
    end if;

    if jsonb_typeof(tp->'notes') is distinct from 'array' then
      raise exception 'Topic "%" needs notes: a list of {kind, text}.', v_title using errcode = '22023';
    end if;
    if jsonb_array_length(tp->'notes') > 400 then
      raise exception 'At most 400 notes in topic "%".', v_title using errcode = '22023';
    end if;

    delete from core.class_note_items i where i.topic_id = v_topic and i.source = 'assistant';
    v_pos := coalesce((select max(i.position) + 1 from core.class_note_items i where i.topic_id = v_topic), 0);
    v_n := 0;
    for it in select * from jsonb_array_elements(tp->'notes') loop
      v_body := btrim(coalesce(it->>'text', ''));
      continue when v_body = '';
      if length(v_body) > 8000 then
        raise exception 'A note in topic "%" is longer than 8000 characters; split it.', v_title using errcode = '22023';
      end if;
      v_kind := coalesce(nullif(lower(btrim(it->>'kind')), ''), 'point');
      if v_kind not in ('point', 'example', 'reference') then
        raise exception 'kind must be point, example or reference (topic "%").', v_title using errcode = '22023';
      end if;
      -- Which ayah the note explains. Refused rather than silently dropped if
      -- it is not an ayah: a note hung on the wrong ayah is worse than one
      -- hung on none.
      v_ayah := nullif(btrim(coalesce(it->>'ayah', '')), '');
      if v_ayah is not null and v_ayah !~ '^[0-9]{1,3}:[0-9]{1,3}$' then
        raise exception 'ayah must be "surah:ayah", for example 17:1 (topic "%").', v_title using errcode = '22023';
      end if;
      continue when exists (
        select 1 from core.class_note_items i
         where i.topic_id = v_topic and i.source = 'manual' and core.class_norm(i.body) = core.class_norm(v_body));
      insert into core.class_note_items (topic_id, kind, body, needs_verification, verification_note, position, source, ayah_key)
      values (v_topic, v_kind, v_body,
              coalesce((it->>'needs_verification')::boolean, false),
              left(nullif(btrim(it->>'verification_note'), ''), 1000),
              v_pos, 'assistant', v_ayah);
      v_pos := v_pos + 1;
      v_n := v_n + 1;
    end loop;
    v_out := v_out || jsonb_build_object('topic_id', v_topic, 'title', v_title, 'notes_saved', v_n, 'new_topic', v_new);
  end loop;

  update core.class_sessions s set updated_at = now(), updated_by = v_user where s.id = p_class_id;
  return jsonb_build_object('class_id', p_class_id, 'status', 'draft', 'topics', v_out,
    'message', 'Saved as a draft in SSA › Class Notes. The user can open, correct and finalize it there.');
end $function$;
