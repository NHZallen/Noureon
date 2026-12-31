-- An upload is told what it wrote, and does not come round again (docs/superpowers/specs/2026-12-30-sync-plan.md, fourth step; NOU-284).
--
-- A page sent its conversations and its messages, fetched both again to see whether they had arrived, and was then told of its own change and fetched them once more.
-- 1. save_workspace_rows: folders, conversations and messages in one go (all of it or none), and what is stored now with its numbers as the answer. The parts of a message that are stored as they were sent
--    are not sent back.
-- 2. fetch_workspace_changes: as fetch_workspace_delta, but of the numbers the page names as its own it is told the number alone.
-- The functions of before stay as they are for the pages that use them.

create or replace function public.save_workspace_rows(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_folders jsonb := case when pg_catalog.jsonb_typeof(p_rows -> 'folders') = 'array' then p_rows -> 'folders' else '[]'::jsonb end;
  v_conversations jsonb := case when pg_catalog.jsonb_typeof(p_rows -> 'conversations') = 'array' then p_rows -> 'conversations' else '[]'::jsonb end;
  v_messages jsonb := case when pg_catalog.jsonb_typeof(p_rows -> 'messages') = 'array' then p_rows -> 'messages' else '[]'::jsonb end;
  v_folder_ids uuid[];
  v_conversation_ids uuid[];
  v_entity_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select coalesce(pg_catalog.array_agg((items.value ->> 'id')::uuid), '{}') into v_folder_ids from pg_catalog.jsonb_array_elements(v_folders) items(value);
  select coalesce(pg_catalog.array_agg(ids.id), '{}') into v_conversation_ids from (
    select (items.value ->> 'id')::uuid as id from pg_catalog.jsonb_array_elements(v_conversations) items(value)
    union
    select (items.value ->> 'conversation_id')::uuid from pg_catalog.jsonb_array_elements(v_messages) items(value)
  ) ids where ids.id is not null;

  -- Every lock the three writes take is taken now, in the one order everybody takes them (folders, then conversations, each by id): one after another they could wait for each other crosswise.
  for v_entity_id in
    select ids.id from (
      select pg_catalog.unnest(v_folder_ids) as id
      union
      select (items.value ->> 'folder_id')::uuid from pg_catalog.jsonb_array_elements(v_conversations) items(value)
    ) ids where ids.id is not null order by ids.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(public.workspace_entity_lock_key('folder', v_entity_id));
  end loop;
  for v_entity_id in select ids.id from pg_catalog.unnest(v_conversation_ids) ids(id) order by ids.id loop
    perform pg_catalog.pg_advisory_xact_lock(public.workspace_entity_lock_key('conversation', v_entity_id));
  end loop;

  if pg_catalog.jsonb_array_length(v_folders) > 0 then perform public.upsert_workspace_folders(v_folders); end if;
  if pg_catalog.jsonb_array_length(v_conversations) > 0 then perform public.upsert_workspace_conversations(v_conversations); end if;
  if pg_catalog.jsonb_array_length(v_messages) > 0 then perform public.upsert_workspace_messages(v_messages); end if;

  return pg_catalog.jsonb_build_object(
    'folders', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(folders)) from public.workspace_folders folders
      where folders.user_id = v_user_id and folders.id = any(v_folder_ids)
    ), '[]'::jsonb),
    -- (Those that only got a message too: it changes their number.)
    'conversations', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(conversations)) from public.workspace_conversations conversations
      where conversations.user_id = v_user_id and conversations.id = any(v_conversation_ids)
    ), '[]'::jsonb),
    -- `live`: a reply the server is still writing; what the page sent of it was left out (upsert_workspace_messages).
    'messages', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'row', case when messages.parts = items.value -> 'parts' then pg_catalog.to_jsonb(messages) - 'parts' else pg_catalog.to_jsonb(messages) end,
        'live', exists (select 1 from public.server_runs runs where runs.message_id = messages.id and runs.status in ('queued', 'running'))
      ))
      from pg_catalog.jsonb_array_elements(v_messages) items(value)
      join public.workspace_messages messages on messages.id = (items.value ->> 'id')::uuid and messages.user_id = v_user_id
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.save_workspace_rows(jsonb) from public, anon, service_role;
grant execute on function public.save_workspace_rows(jsonb) to authenticated;

create or replace function public.fetch_workspace_changes(
  p_after_seq bigint,
  p_limit integer,
  p_known bigint[]
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_after_seq bigint := greatest(coalesce(p_after_seq, 0), 0);
  v_page_limit integer := greatest(1, least(coalesce(p_limit, 500), 1000));
  v_known bigint[] := coalesce(p_known, '{}');
  v_finished bigint;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  v_finished := public.workspace_finished_sync_seq(v_user_id);

  with candidates as (
    select 'folders'::text as collection, folders.id::text as entity_id, folders.sync_seq,
      case when folders.sync_seq = any(v_known) then null else pg_catalog.to_jsonb(folders) end as row_data
    from public.workspace_folders folders
    where folders.user_id = v_user_id and folders.sync_seq > v_after_seq and folders.sync_seq <= v_finished
    union all
    select 'conversations'::text, conversations.id::text, conversations.sync_seq,
      case when conversations.sync_seq = any(v_known) then null else pg_catalog.to_jsonb(conversations) end
    from public.workspace_conversations conversations
    where conversations.user_id = v_user_id and conversations.sync_seq > v_after_seq and conversations.sync_seq <= v_finished
    union all
    select 'messages'::text, messages.id::text, messages.sync_seq,
      case when messages.sync_seq = any(v_known) then null else pg_catalog.to_jsonb(messages) end
    from public.workspace_messages messages
    where messages.user_id = v_user_id and messages.sync_seq > v_after_seq and messages.sync_seq <= v_finished
    union all
    select 'astras'::text, astras.id::text, astras.sync_seq, pg_catalog.to_jsonb(astras)
    from public.workspace_astras astras
    where astras.user_id = v_user_id and astras.sync_seq > v_after_seq and astras.sync_seq <= v_finished
    union all
    select 'tombstones'::text, pg_catalog.concat_ws(':', tombstones.entity_type, tombstones.entity_id::text), tombstones.sync_seq, pg_catalog.to_jsonb(tombstones)
    from public.workspace_tombstones tombstones
    where tombstones.user_id = v_user_id and tombstones.sync_seq > v_after_seq and tombstones.sync_seq <= v_finished
    order by sync_seq, collection, entity_id
    limit v_page_limit + 1
  ),
  page as (
    select collection, entity_id, sync_seq, row_data
    from candidates
    order by sync_seq, collection, entity_id
    limit v_page_limit
  )
  select pg_catalog.jsonb_build_object(
    'changes', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('collection', page.collection, 'sync_seq', page.sync_seq, 'row', page.row_data)
        order by page.sync_seq, page.collection, page.entity_id
      )
      from page
    ), '[]'::jsonb),
    'next_seq', coalesce((select pg_catalog.max(page.sync_seq) from page), v_after_seq),
    'has_more', (select pg_catalog.count(*) > v_page_limit from candidates)
  )
  into v_result;
  return v_result;
end;
$$;
revoke all on function public.fetch_workspace_changes(bigint, integer, bigint[]) from public, anon, service_role;
grant execute on function public.fetch_workspace_changes(bigint, integer, bigint[]) to authenticated;

-- (One text for both.)
create or replace function public.fetch_workspace_delta(
  p_after_seq bigint default 0,
  p_limit integer default 500
)
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select public.fetch_workspace_changes(p_after_seq, p_limit, '{}'::bigint[]);
$$;
