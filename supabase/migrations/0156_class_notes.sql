-- Class Notes: the classes a person attends or teaches, topic by topic, with the
-- detailed points, examples and references said in each, so nothing said in
-- class is lost. Classes are found by course, topic, date or text.
--
-- The notes can be written by the person's assistant (Sara, a ChatGPT connector)
-- through the "SSA Class Notes" MCP server (app/api/class-notes/mcp). That door
-- holds no key of its own: it sends a token the person made on Class Notes ›
-- Connection (or by the OAuth sign-in), and the core.gpt_class_* functions below
-- check its SHA-256 on every call. A token reaches nothing but this company's
-- classes: reading always; saving a written DRAFT of notes only when the person
-- allowed it. It cannot make or delete a class, and cannot touch a class the
-- person has marked final. No audio or recording is stored anywhere: only text.
--
-- Not a voucher, no tasks, no owners, no due dates.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- How two titles are compared: case, spacing and the ends do not count.
create or replace function core.class_norm(p text)
returns text language sql immutable
set search_path = ''
as $$ select lower(regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g')) $$;

create table if not exists core.class_courses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references core.companies(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists uq_class_courses_name
  on core.class_courses (company_id, core.class_norm(name));

create table if not exists core.class_sessions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references core.companies(id) on delete cascade,
  course_id uuid not null references core.class_courses(id) on delete restrict,
  title text not null check (length(btrim(title)) between 1 and 300),
  class_date date not null,
  -- draft: the assistant may still save notes into it; final: read only for it.
  status text not null default 'draft' check (status in ('draft', 'final')),
  finalized_at timestamptz,
  finalized_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create index if not exists idx_class_sessions_company
  on core.class_sessions (company_id, class_date desc);
create index if not exists idx_class_sessions_course on core.class_sessions (course_id);

create table if not exists core.class_topics (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references core.class_sessions(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 300),
  position int not null default 0,
  created_at timestamptz not null default now()
);
-- One topic of a name per class: the assistant's second save finds the first.
create unique index if not exists uq_class_topics_title
  on core.class_topics (class_id, core.class_norm(title));

create table if not exists core.class_note_items (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references core.class_topics(id) on delete cascade,
  kind text not null default 'point' check (kind in ('point', 'example', 'reference')),
  body text not null check (length(btrim(body)) between 1 and 8000),
  -- something said unclearly (a word, a name, a reference): keep it, flagged,
  -- rather than guess.
  needs_verification boolean not null default false,
  verification_note text check (verification_note is null or length(verification_note) <= 1000),
  position int not null default 0,
  -- assistant: written by Sara, replaced whole by its next save of the topic;
  -- manual: written or corrected by the person, never touched by Sara.
  source text not null default 'manual' check (source in ('assistant', 'manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_class_note_items_topic on core.class_note_items (topic_id, position);

-- The assistant's tokens. Only the SHA-256 of a token is kept.
create table if not exists core.class_ai_tokens (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references core.companies(id) on delete cascade,
  user_id uuid not null,
  name text not null,
  token_sha256 text not null unique,
  can_write boolean not null default false,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Permissions: view / create / edit / delete, all to the system roles
-- ---------------------------------------------------------------------------
insert into core.permissions (module_key, action, label)
select 'class_notes', a.action, a.label
  from (values ('view', 'View class notes'), ('create', 'Create class notes'),
               ('edit', 'Edit class notes'), ('delete', 'Delete class notes')) a(action, label)
 where not exists (
   select 1 from core.permissions x where x.module_key = 'class_notes' and x.action = a.action
 );

insert into core.role_permissions (role_id, permission_id)
select r.id, p.id
  from core.roles r
  cross join core.permissions p
 where r.is_system_role
   and p.module_key = 'class_notes'
   and not exists (
     select 1 from core.role_permissions rp where rp.role_id = r.id and rp.permission_id = p.id
   );

-- core.user_has_permission for a named person and company (the token's), as the
-- assistant calls without a session.
create or replace function core.class_user_can(p_user uuid, p_company uuid, p_action text)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select
    exists (
      select 1 from core.user_roles ur join core.roles r on r.id = ur.role_id
       where ur.user_id = p_user and ur.company_id = p_company and r.is_system_role
    )
    or (
      exists (select 1 from core.user_permissions up where up.user_id = p_user and up.company_id = p_company)
      and exists (
        select 1 from core.user_permissions up
         where up.user_id = p_user and up.company_id = p_company
           and up.module_key = 'class_notes' and up.action = p_action and up.allowed
      )
    )
    or (
      not exists (select 1 from core.user_permissions up where up.user_id = p_user and up.company_id = p_company)
      and exists (
        select 1 from core.user_roles ur
          join core.role_permissions rp on rp.role_id = ur.role_id and rp.allowed
          join core.permissions p on p.id = rp.permission_id
         where ur.user_id = p_user and ur.company_id = p_company
           and p.module_key = 'class_notes' and p.action = p_action
      )
    );
$$;
revoke all on function core.class_user_can(uuid, uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security: the company you are in, and the class_notes permission
-- ---------------------------------------------------------------------------
alter table core.class_courses enable row level security;
alter table core.class_sessions enable row level security;
alter table core.class_topics enable row level security;
alter table core.class_note_items enable row level security;
alter table core.class_ai_tokens enable row level security;

drop policy if exists class_courses_select on core.class_courses;
create policy class_courses_select on core.class_courses for select
  using (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'view'));
drop policy if exists class_courses_insert on core.class_courses;
create policy class_courses_insert on core.class_courses for insert
  with check (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'create'));
drop policy if exists class_courses_update on core.class_courses;
create policy class_courses_update on core.class_courses for update
  using (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'edit'))
  with check (company_id = core.current_company_id());
drop policy if exists class_courses_delete on core.class_courses;
create policy class_courses_delete on core.class_courses for delete
  using (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'delete'));

drop policy if exists class_sessions_select on core.class_sessions;
create policy class_sessions_select on core.class_sessions for select
  using (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'view'));
drop policy if exists class_sessions_insert on core.class_sessions;
create policy class_sessions_insert on core.class_sessions for insert
  with check (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'create'));
drop policy if exists class_sessions_update on core.class_sessions;
create policy class_sessions_update on core.class_sessions for update
  using (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'edit'))
  with check (company_id = core.current_company_id());
drop policy if exists class_sessions_delete on core.class_sessions;
create policy class_sessions_delete on core.class_sessions for delete
  using (company_id = core.current_company_id() and core.user_has_permission('class_notes', 'delete'));

-- Topics and notes follow their class: seeing the class lets you see them, and
-- editing the class's content is the "edit" right.
drop policy if exists class_topics_select on core.class_topics;
create policy class_topics_select on core.class_topics for select
  using (exists (select 1 from core.class_sessions s where s.id = class_id));
drop policy if exists class_topics_write on core.class_topics;
create policy class_topics_write on core.class_topics for all
  using (core.user_has_permission('class_notes', 'edit') and exists (select 1 from core.class_sessions s where s.id = class_id))
  with check (core.user_has_permission('class_notes', 'edit') and exists (select 1 from core.class_sessions s where s.id = class_id));

drop policy if exists class_note_items_select on core.class_note_items;
create policy class_note_items_select on core.class_note_items for select
  using (exists (select 1 from core.class_topics t where t.id = topic_id));
drop policy if exists class_note_items_write on core.class_note_items;
create policy class_note_items_write on core.class_note_items for all
  using (core.user_has_permission('class_notes', 'edit') and exists (select 1 from core.class_topics t where t.id = topic_id))
  with check (core.user_has_permission('class_notes', 'edit') and exists (select 1 from core.class_topics t where t.id = topic_id));

-- Your own tokens: see them and stop them. Made only by create_class_ai_token.
drop policy if exists class_ai_tokens_select on core.class_ai_tokens;
create policy class_ai_tokens_select on core.class_ai_tokens for select
  using (user_id = auth.uid() and company_id = core.current_company_id());
drop policy if exists class_ai_tokens_update on core.class_ai_tokens;
create policy class_ai_tokens_update on core.class_ai_tokens for update
  using (user_id = auth.uid() and company_id = core.current_company_id())
  with check (user_id = auth.uid() and company_id = core.current_company_id());

grant select, insert, update, delete on core.class_courses, core.class_sessions,
  core.class_topics, core.class_note_items to authenticated;
grant select on core.class_ai_tokens to authenticated;
grant update (revoked_at) on core.class_ai_tokens to authenticated;

-- ---------------------------------------------------------------------------
-- The assistant's token
-- ---------------------------------------------------------------------------

-- Make a token in your own name, in the company you are in. Returned once; only
-- its SHA-256 is kept. Saving notes needs the "edit" right as well.
create or replace function core.create_class_ai_token(p_name text, p_can_write boolean default false)
returns text language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_company uuid := core.current_company_id();
  v_token text;
begin
  if auth.uid() is null or v_company is null or not core.user_has_permission('class_notes', 'view') then
    raise exception 'You do not have the right to use Class Notes.' using errcode = '42501';
  end if;
  if p_can_write and not core.user_has_permission('class_notes', 'edit') then
    raise exception 'You do not have the right to edit class notes, so the assistant cannot save them for you.' using errcode = '42501';
  end if;
  v_token := 'ssacn_' || encode(extensions.gen_random_bytes(32), 'hex');
  insert into core.class_ai_tokens (company_id, user_id, name, token_sha256, can_write)
  values (v_company, auth.uid(), left(coalesce(nullif(btrim(p_name), ''), 'Assistant'), 120),
          encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), coalesce(p_can_write, false));
  return v_token;
end $$;
revoke all on function core.create_class_ai_token(text, boolean) from public, anon;
grant execute on function core.create_class_ai_token(text, boolean) to authenticated;

-- The token's company and person, or 42501. p_write: the call saves notes.
create or replace function core.class_token_check(p_token text, p_write boolean)
returns table (company_id uuid, user_id uuid)
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  t core.class_ai_tokens;
begin
  select * into t from core.class_ai_tokens k
   where k.token_sha256 = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and k.revoked_at is null;
  if t.id is null or not core.class_user_can(t.user_id, t.company_id, 'view') then
    raise exception 'The Class Notes connection is missing, wrong or stopped. Connect SSA Class Notes again.' using errcode = '42501';
  end if;
  if p_write and not (t.can_write and core.class_user_can(t.user_id, t.company_id, 'edit')) then
    raise exception 'This connection may only read. Reconnect SSA Class Notes and allow saving notes.' using errcode = '42501';
  end if;
  update core.class_ai_tokens k set last_used_at = now()
   where k.id = t.id and (k.last_used_at is null or k.last_used_at < now() - interval '1 minute');
  return query select t.company_id, t.user_id;
end $$;
revoke all on function core.class_token_check(text, boolean) from public, anon, authenticated;

-- One class, whole: course, title, date, status and its topics with their notes.
create or replace function core.class_json(p_class uuid)
returns jsonb language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'class_id', s.id,
    'course', c.name,
    'title', s.title,
    'class_date', to_char(s.class_date, 'YYYY-MM-DD'),
    'status', s.status,
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object(
        'topic_id', t.id,
        'title', t.title,
        'notes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'kind', i.kind, 'text', i.body, 'needs_verification', i.needs_verification,
            'verification_note', i.verification_note, 'source', i.source
          ) order by i.position, i.created_at)
          from core.class_note_items i where i.topic_id = t.id), '[]'::jsonb)
      ) order by t.position, t.created_at)
      from core.class_topics t where t.class_id = s.id), '[]'::jsonb)
  )
  from core.class_sessions s join core.class_courses c on c.id = s.course_id
  where s.id = p_class;
$$;
revoke all on function core.class_json(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- What the assistant may call (anon + token)
-- ---------------------------------------------------------------------------

create or replace function core.gpt_class_courses(p_token text)
returns jsonb language plpgsql volatile security definer
set search_path = ''
as $$
declare v_company uuid;
begin
  select k.company_id into v_company from core.class_token_check(p_token, false) k;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'course', c.name,
      'classes', (select count(*) from core.class_sessions s where s.course_id = c.id)
    ) order by c.name)
    from core.class_courses c where c.company_id = v_company), '[]'::jsonb);
end $$;

-- Find classes by course, topic, date (from / to) or any text in a title, topic
-- or note. Newest first, at most 50.
create or replace function core.gpt_class_find(
  p_token text, p_course text default null, p_topic text default null,
  p_date_from date default null, p_date_to date default null, p_text text default null)
returns jsonb language plpgsql volatile security definer
set search_path = ''
as $$
declare v_company uuid;
begin
  select k.company_id into v_company from core.class_token_check(p_token, false) k;
  return coalesce((
    select jsonb_agg(x.j order by x.d desc, x.t)
    from (
      select s.class_date d, s.title t, jsonb_build_object(
        'class_id', s.id, 'course', c.name, 'title', s.title,
        'class_date', to_char(s.class_date, 'YYYY-MM-DD'), 'status', s.status,
        'topics', coalesce((select jsonb_agg(tp.title order by tp.position, tp.created_at)
                              from core.class_topics tp where tp.class_id = s.id), '[]'::jsonb)) j
      from core.class_sessions s join core.class_courses c on c.id = s.course_id
      where s.company_id = v_company
        and (nullif(btrim(p_course), '') is null or c.name ilike '%' || btrim(p_course) || '%')
        and (p_date_from is null or s.class_date >= p_date_from)
        and (p_date_to is null or s.class_date <= p_date_to)
        and (nullif(btrim(p_topic), '') is null or exists (
              select 1 from core.class_topics tp where tp.class_id = s.id and tp.title ilike '%' || btrim(p_topic) || '%'))
        and (nullif(btrim(p_text), '') is null
             or s.title ilike '%' || btrim(p_text) || '%'
             or exists (select 1 from core.class_topics tp where tp.class_id = s.id and tp.title ilike '%' || btrim(p_text) || '%')
             or exists (select 1 from core.class_topics tp join core.class_note_items i on i.topic_id = tp.id
                         where tp.class_id = s.id and i.body ilike '%' || btrim(p_text) || '%'))
      order by s.class_date desc, s.title
      limit 50
    ) x), '[]'::jsonb);
end $$;

create or replace function core.gpt_class_get(p_token text, p_class_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = ''
as $$
declare v_company uuid;
begin
  select k.company_id into v_company from core.class_token_check(p_token, false) k;
  if not exists (select 1 from core.class_sessions s where s.id = p_class_id and s.company_id = v_company) then
    raise exception 'No such class. Use find_classes to get its class_id.' using errcode = '22023';
  end if;
  return core.class_json(p_class_id);
end $$;

-- Save the assistant's written notes into a class, as a draft, topic by topic.
-- p_topics: [{ "topic_id"?: uuid, "title": text,
--              "notes": [{ "kind": point|example|reference, "text": text,
--                          "needs_verification"?: bool, "verification_note"?: text }] }]
-- A topic is found by its id, else by its title; only a title no topic of the
-- class has makes a new topic. The assistant's earlier notes of each topic sent
-- are replaced, so sending the same notes again makes no second copy; what the
-- person wrote or corrected stays, and a note matching it word for word is not
-- added again. Never makes a class; refuses a final class.
create or replace function core.gpt_class_save_notes(p_token text, p_class_id uuid, p_topics jsonb)
returns jsonb language plpgsql volatile security definer
set search_path = ''
as $$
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
      continue when exists (
        select 1 from core.class_note_items i
         where i.topic_id = v_topic and i.source = 'manual' and core.class_norm(i.body) = core.class_norm(v_body));
      insert into core.class_note_items (topic_id, kind, body, needs_verification, verification_note, position, source)
      values (v_topic, v_kind, v_body,
              coalesce((it->>'needs_verification')::boolean, false),
              left(nullif(btrim(it->>'verification_note'), ''), 1000),
              v_pos, 'assistant');
      v_pos := v_pos + 1;
      v_n := v_n + 1;
    end loop;
    v_out := v_out || jsonb_build_object('topic_id', v_topic, 'title', v_title, 'notes_saved', v_n, 'new_topic', v_new);
  end loop;

  update core.class_sessions s set updated_at = now(), updated_by = v_user where s.id = p_class_id;
  return jsonb_build_object('class_id', p_class_id, 'status', 'draft', 'topics', v_out,
    'message', 'Saved as a draft in SSA › Class Notes. The user can open, correct and finalize it there.');
end $$;

revoke all on function core.gpt_class_courses(text) from public;
revoke all on function core.gpt_class_find(text, text, text, date, date, text) from public;
revoke all on function core.gpt_class_get(text, uuid) from public;
revoke all on function core.gpt_class_save_notes(text, uuid, jsonb) from public;
grant execute on function core.gpt_class_courses(text) to anon, authenticated;
grant execute on function core.gpt_class_find(text, text, text, date, date, text) to anon, authenticated;
grant execute on function core.gpt_class_get(text, uuid) to anon, authenticated;
grant execute on function core.gpt_class_save_notes(text, uuid, jsonb) to anon, authenticated;

-- The assistant reaches classes only through the functions above, never the tables.
revoke all on core.class_courses, core.class_sessions, core.class_topics,
  core.class_note_items, core.class_ai_tokens from anon;
