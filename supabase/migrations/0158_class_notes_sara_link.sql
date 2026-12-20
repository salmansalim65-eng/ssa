-- The link to the person's own Sara chat (a ChatGPT chat or GPT), opened by
-- "Sara se baat karein" on a class. One per person; only they see it.
create table if not exists core.class_notes_prefs (
  user_id uuid primary key default auth.uid(),
  sara_chat_url text check (
    sara_chat_url is null
    or (length(sara_chat_url) <= 500 and sara_chat_url ~ '^https://(chatgpt\.com|chat\.openai\.com)/')
  ),
  updated_at timestamptz not null default now()
);
alter table core.class_notes_prefs enable row level security;
drop policy if exists class_notes_prefs_own on core.class_notes_prefs;
create policy class_notes_prefs_own on core.class_notes_prefs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on core.class_notes_prefs to authenticated;
revoke all on core.class_notes_prefs from anon;
