-- A read-only Class Notes connection asked to save notes is told so, not told
-- that it was stopped: the refusal is no longer an authorization error (42501),
-- which the MCP server answers with "connect again".
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('core.class_token_check(text,boolean)'::regprocedure);
  n := replace(d, $q$'This connection may only read. Reconnect SSA Class Notes and allow saving notes.' using errcode = '42501'$q$,
                  $q$'This connection may only read. Reconnect SSA Class Notes and allow saving notes.' using errcode = '22023'$q$);
  if n = d then raise exception 'patch failed'; end if;
  execute n;
end $$;
