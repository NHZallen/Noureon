-- What the server keeps sealed can be sealed again with a new master key (NOU-285).
--
-- server_reseal: puts a new envelope in the place of one, if that one is still there (somebody else may have written the row meanwhile); nothing else of the row changes. Only the server calls it.
-- server_sealed_secrets: secrets of the server's own, sealed. First of all the keys the links to pictures of the web are signed with: they were made from the master key, and a chat keeps such links for as
-- long as it is there, so they have to stay when the master key goes.

create table if not exists public.server_sealed_secrets (
  name text primary key check (char_length(name) between 1 and 100),
  envelope text not null check (char_length(envelope) <= 4000),
  key_version integer not null check (key_version between 1 and 32000),
  created_at timestamptz not null default now()
);

alter table public.server_sealed_secrets enable row level security;
revoke all on table public.server_sealed_secrets from public, anon, authenticated;
grant select, insert, update, delete on table public.server_sealed_secrets to service_role;

create or replace function public.server_reseal(p_table text, p_column text, p_from text, p_to text, p_version integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  version_column constant text := case p_table || '.' || p_column
    when 'user_credentials.envelope' then 'key_version'
    when 'user_mcp_connections.envelope' then 'key_version'
    when 'user_mcp_connections.pending_envelope' then 'pending_key_version'
    when 'mcp_oauth_clients.secret_envelope' then 'secret_key_version'
    when 'browser_logins.envelope' then 'key_version'
    when 'scheduled_tasks.key_envelope' then 'key_version'
    when 'spaces.key_envelope' then 'key_version'
    when 'server_sealed_secrets.envelope' then 'key_version'
  end;
  changed integer;
begin
  if version_column is null or p_from is null or p_to is null or p_version is null then
    raise exception 'invalid_reseal' using errcode = '22023';
  end if;
  execute format('update public.%I set %I = $1, %I = $2 where %I = $3', p_table, p_column, version_column, p_column) using p_to, p_version, p_from;
  get diagnostics changed = row_count;
  return changed > 0;
end;
$$;

revoke all on function public.server_reseal(text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.server_reseal(text, text, text, text, integer) to service_role;
