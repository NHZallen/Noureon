-- A space may read whatever the person has in Noureon (docs/superpowers/specs/2026-12-27-spaces-design.md, §4 and §12). What is new here: who they are and how much they have, every answer that was made for them, and
-- for a chat which model it is with, whether it is pinned or put away, and its project.

create or replace function public.server_space_account(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'name', public.project_person_name(p_user_id), 'email', people.email, 'joined', people.created_at, 'uid', (select uids.uid from public.user_uids uids where uids.user_id = p_user_id),
    'counts', pg_catalog.jsonb_build_object(
      'chats', (select pg_catalog.count(*) from public.workspace_conversations one where one.user_id = p_user_id and one.deleted_at is null),
      'archived', (select pg_catalog.count(*) from public.workspace_conversations one where one.user_id = p_user_id and one.deleted_at is null and one.archived),
      'messages', (select pg_catalog.count(*) from public.workspace_messages one where one.user_id = p_user_id and one.deleted_at is null and one.role = 'user'),
      'replies', (select pg_catalog.count(*) from public.workspace_messages one where one.user_id = p_user_id and one.deleted_at is null and one.role = 'model'),
      'projects', (select pg_catalog.count(*) from public.workspace_folders one where one.user_id = p_user_id and one.deleted_at is null),
      'projectsSharedWithThem', (select pg_catalog.count(*) from public.project_members one where one.member_id = p_user_id),
      'nouras', (select pg_catalog.count(*) from public.workspace_astras one where one.user_id = p_user_id and one.deleted_at is null),
      'skills', (select pg_catalog.count(*) from public.user_skills one where one.user_id = p_user_id),
      'tasks', (select pg_catalog.count(*) from public.scheduled_tasks one where one.user_id = p_user_id),
      'connectors', (select pg_catalog.count(*) from public.user_mcp_connections one where one.user_id = p_user_id and one.status = 'connected'),
      'spaces', (select pg_catalog.count(*) from public.spaces one where one.user_id = p_user_id)
    ))
  from auth.users people where people.id = p_user_id;
$$;

-- The answers the server made for a person, newest first: when, by which model, how long it took, how it ended and in which chat.
create or replace function public.server_space_answers(p_user_id uuid, p_since timestamptz default null, p_limit integer default 500)
returns table (at timestamptz, conversation_id uuid, chat text, provider text, model text, status text, seconds numeric, tool_calls integer)
language sql
stable
security definer
set search_path = ''
as $$
  select runs.created_at, runs.conversation_id, pg_catalog.left(coalesce(conversations.title, ''), 200), coalesce(runs.model ->> 'provider', ''), coalesce(runs.model ->> 'id', ''), runs.status,
    pg_catalog.round(pg_catalog.date_part('epoch', runs.finished_at - coalesce(runs.started_at, runs.created_at))::numeric, 1),
    case when runs.usage ->> 'toolCalls' ~ '^[0-9]{1,6}$' then (runs.usage ->> 'toolCalls')::integer else 0 end
  from public.server_runs runs
  left join public.workspace_conversations conversations on conversations.id = runs.conversation_id and conversations.user_id = p_user_id and conversations.deleted_at is null
  where runs.user_id = p_user_id and (p_since is null or runs.created_at >= p_since)
  order by runs.created_at desc
  limit least(greatest(p_limit, 1), 5000);
$$;

-- The projects of a person with their sources (one of them when it is named), their Nouras, and those of their settings that are named: the server may not read these tables itself.
create or replace function public.server_space_folders(p_user_id uuid, p_project_id uuid default null)
returns table (id uuid, name text, instructions text, sources jsonb, pinned boolean, shared boolean, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select folders.id, folders.name, folders.instructions, folders.sources, folders.pinned, folders.shared_at is not null, folders.updated_at
  from public.workspace_folders folders
  where folders.user_id = p_user_id and folders.deleted_at is null and (p_project_id is null or folders.id = p_project_id)
  order by folders.updated_at desc
  limit 200;
$$;

create or replace function public.server_space_nouras(p_user_id uuid)
returns table (id uuid, name text, description text, instructions text, category text, pinned boolean, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select nouras.id, nouras.name, coalesce(nouras.description, ''), pg_catalog.left(coalesce(nouras.instructions, ''), 20000), coalesce(nouras.metadata ->> 'category', ''), coalesce(nouras.metadata ->> 'pinned', 'false') = 'true', nouras.updated_at
  from public.workspace_astras nouras
  where nouras.user_id = p_user_id and nouras.deleted_at is null
  order by nouras.updated_at desc
  limit 300;
$$;

create or replace function public.server_space_settings(p_user_id uuid, p_names text[])
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(pg_catalog.jsonb_object_agg(setting.key, setting.value), '{}'::jsonb)
  from public.user_workspaces workspaces
  cross join lateral pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(workspaces.config) = 'object' then workspaces.config else '{}'::jsonb end) as setting
  where workspaces.user_id = p_user_id and setting.key = any (p_names) and setting.value <> 'null'::jsonb;
$$;

drop function if exists public.server_space_chats(uuid, integer);
create function public.server_space_chats(p_user_id uuid, p_limit integer default 100, p_project_id uuid default null)
returns table (id uuid, title text, project text, project_id uuid, messages bigint, provider text, model text, pinned boolean, archived boolean, created_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select conversations.id, pg_catalog.left(coalesce(conversations.title, ''), 200), coalesce(folders.name, ''), folders.id,
    (select pg_catalog.count(*) from public.workspace_messages messages where messages.user_id = p_user_id and messages.conversation_id = conversations.id and messages.deleted_at is null),
    coalesce(conversations.provider, ''), coalesce(conversations.model, ''), conversations.pinned, conversations.archived, conversations.created_at, conversations.updated_at
  from public.workspace_conversations conversations
  left join public.workspace_folders folders on folders.id = conversations.folder_id and folders.user_id = p_user_id and folders.deleted_at is null
  where conversations.user_id = p_user_id and conversations.deleted_at is null and coalesce(conversations.metadata ->> 'isTemporary', 'false') <> 'true' and (p_project_id is null or folders.id = p_project_id)
  order by conversations.updated_at desc
  limit least(greatest(p_limit, 1), 2000);
$$;

do $$
declare
  one text;
begin
  foreach one in array array[
    'public.server_space_account(uuid)',
    'public.server_space_answers(uuid, timestamptz, integer)',
    'public.server_space_chats(uuid, integer, uuid)',
    'public.server_space_folders(uuid, uuid)',
    'public.server_space_nouras(uuid)',
    'public.server_space_settings(uuid, text[])'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', one);
    execute format('grant execute on function %s to service_role', one);
  end loop;
end;
$$;
