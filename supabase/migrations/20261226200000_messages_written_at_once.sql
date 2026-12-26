-- Two at once in one chat (two devices, or a device and a scheduled task): nobody's message is lost (docs/superpowers/specs/2026-10-06-split-storage-design.md, the note of 2026-12-26).
-- 1. The page may send messages that moved to another place of their chat.
-- 2. Messages that come from the page are told to the other devices.
-- 3. A reply of the server does not delete one that somebody else wrote at its place; it goes behind it.

create or replace function public.upsert_workspace_messages(p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_entity_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_rows is null or p_rows = 'null'::jsonb then
    return;
  end if;
  if pg_catalog.jsonb_typeof(p_rows) <> 'array' then
    raise exception 'JSON array required';
  end if;
  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    group by (items.value ->> 'id')::uuid
    having pg_catalog.count(*) > 1
  ) then
    raise exception 'Duplicate workspace message ids are not allowed';
  end if;

  for v_entity_id in
    select distinct (items.value ->> 'conversation_id')::uuid
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    order by (items.value ->> 'conversation_id')::uuid
  loop
    if v_entity_id is null then
      raise exception 'Workspace message conversation id is required';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(
      public.workspace_entity_lock_key('conversation', v_entity_id)
    );
    if exists (
      select 1
      from public.workspace_tombstones tombstones
      where tombstones.user_id = v_user_id
        and tombstones.entity_type = 'conversation'
        and tombstones.entity_id = v_entity_id
    ) then
      raise exception 'Workspace conversation is deleted';
    end if;
    if not exists (
      select 1
      from public.workspace_conversations conversations
      where conversations.id = v_entity_id
        and conversations.user_id = v_user_id
    ) then
      raise exception 'Workspace conversation not found';
    end if;
  end loop;

  for v_entity_id in
    select distinct (items.value ->> 'id')::uuid
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    order by (items.value ->> 'id')::uuid
  loop
    if v_entity_id is null then
      raise exception 'Workspace message id is required';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(
      public.workspace_entity_lock_key('message', v_entity_id)
    );
    if exists (
      select 1
      from public.workspace_messages messages
      where messages.id = v_entity_id
        and messages.user_id <> v_user_id
    ) then
      raise exception 'Workspace message belongs to another user';
    end if;
  end loop;

  -- Messages that take another place in their chat (one written elsewhere at the same time was put before them): out of the way first, then each to its new place, so that no two stand at one place in
  -- between. A place held by a message that is not in this upload is refused as before (23505): the page brings that message in and sends again.
  with moved as (
    select messages.id, pg_catalog.row_number() over (order by messages.id) as n
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    join public.workspace_messages messages on messages.id = (items.value ->> 'id')::uuid
    where messages.user_id = v_user_id and messages.sequence <> (items.value ->> 'sequence')::bigint
  )
  update public.workspace_messages messages
  set sequence = - (pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()) * 1000000))::bigint - moved.n
  from moved
  where messages.id = moved.id;
  if found then
    update public.workspace_messages messages
    set sequence = (items.value ->> 'sequence')::bigint
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    where messages.id = (items.value ->> 'id')::uuid and messages.user_id = v_user_id and messages.sequence <> (items.value ->> 'sequence')::bigint;
  end if;

  with written as (
    insert into public.workspace_messages (
      id, user_id, conversation_id, role, parts, metadata, status, sequence,
      created_at, deleted_at
    )
    select
      (items.value ->> 'id')::uuid,
      v_user_id,
      (items.value ->> 'conversation_id')::uuid,
      items.value ->> 'role',
      case
        when pg_catalog.jsonb_typeof(items.value -> 'parts') = 'array'
          then items.value -> 'parts'
        else '[]'::jsonb
      end,
      case
        when pg_catalog.jsonb_typeof(items.value -> 'metadata') = 'object'
          then items.value -> 'metadata'
        else null
      end,
      coalesce(items.value ->> 'status', 'complete'),
      (items.value ->> 'sequence')::bigint,
      (items.value ->> 'created_at')::timestamptz,
      (items.value ->> 'deleted_at')::timestamptz
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    on conflict (id) do update
    set conversation_id = excluded.conversation_id,
        role = excluded.role,
        parts = excluded.parts,
        metadata = case
          when excluded.metadata is null then workspace_messages.metadata
          else excluded.metadata
        end,
        status = excluded.status,
        sequence = excluded.sequence,
        created_at = excluded.created_at,
        deleted_at = excluded.deleted_at
    where workspace_messages.user_id = v_user_id
      -- (A row that says what is there already is no change, and nobody has to hear of it.)
      and (workspace_messages.conversation_id, workspace_messages.role, workspace_messages.parts, workspace_messages.metadata, workspace_messages.status, workspace_messages.sequence, workspace_messages.created_at, workspace_messages.deleted_at)
        is distinct from (excluded.conversation_id, excluded.role, excluded.parts, coalesce(excluded.metadata, workspace_messages.metadata), excluded.status, excluded.sequence, excluded.created_at, excluded.deleted_at)
      -- A reply the server is still writing is the server's: a copy of the message the browser holds (empty, or half written)
      -- must not replace what the server has written. The browser's write of the finished message goes through as before.
      and not exists (
        select 1
        from public.server_runs runs
        where runs.message_id = workspace_messages.id
          and runs.status in ('queued', 'running')
      )
    returning conversation_id
  )
  -- The conversation's own mark tells the other devices that messages came (as server_upsert_workspace_message does). The page sends the conversation first and its messages after it: a device that heard of the
  -- first looked before the second was there, and was not told again.
  update public.workspace_conversations conversations
  set updated_at = pg_catalog.now()
  where conversations.user_id = v_user_id
    and conversations.id in (select written.conversation_id from written);
end;
$$;

revoke all on function public.upsert_workspace_messages(jsonb) from public, anon;
grant execute on function public.upsert_workspace_messages(jsonb) to authenticated;

create or replace function public.server_upsert_workspace_message(p_user_id uuid, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message_id uuid;
  v_conversation_id uuid;
  v_sequence bigint;
  v_existing_user uuid;
  v_existing_status text;
  v_existing_deleted timestamptz;
  v_existing_sequence bigint;
  v_other_id uuid;
  v_other_goes boolean;
  v_is_new boolean;
begin
  if p_user_id is null then
    raise exception 'User id required';
  end if;
  if p_row is null or pg_catalog.jsonb_typeof(p_row) <> 'object' then
    raise exception 'JSON object required';
  end if;
  v_message_id := (p_row ->> 'id')::uuid;
  v_conversation_id := (p_row ->> 'conversation_id')::uuid;
  v_sequence := (p_row ->> 'sequence')::bigint;
  if v_message_id is null or v_conversation_id is null then
    raise exception 'Message id and conversation id are required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(public.workspace_entity_lock_key('conversation', v_conversation_id));
  if exists (
    select 1 from public.workspace_tombstones tombstones
    where tombstones.user_id = p_user_id
      and tombstones.entity_type = 'conversation'
      and tombstones.entity_id = v_conversation_id
  ) then
    raise exception 'Workspace conversation is deleted';
  end if;
  if not exists (
    select 1 from public.workspace_conversations conversations
    where conversations.id = v_conversation_id and conversations.user_id = p_user_id
  ) then
    raise exception 'Workspace conversation not found';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(public.workspace_entity_lock_key('message', v_message_id));
  select messages.user_id, messages.status, messages.deleted_at, messages.sequence
    into v_existing_user, v_existing_status, v_existing_deleted, v_existing_sequence
  from public.workspace_messages messages
  where messages.id = v_message_id;
  v_is_new := not found;
  if not v_is_new then
    if v_existing_user <> p_user_id then
      raise exception 'Workspace message belongs to another user';
    end if;
    if v_existing_deleted is not null then
      return;
    end if;
    if v_existing_status in ('complete', 'error') and coalesce(p_row ->> 'status', 'complete') = 'streaming' then
      return;
    end if;
  elsif v_sequence is null then
    -- A message that takes the next place in the conversation (a note of how a visual check ended, a corrected reply): the place is found
    -- here, under the lock, so the server does not need to read the table.
    -- Only the messages that are still there count (not the ones cut away or moved out of the way): the pages number their messages
    -- by their order, so a place after a deleted one would never match the number the page gives the same message, and the page's
    -- sync would stop on it. A deleted message that holds the place is moved out of the way just below.
    select coalesce(pg_catalog.max(messages.sequence) filter (where messages.deleted_at is null and messages.sequence >= 0), -1) + 1 into v_sequence
    from public.workspace_messages messages
    where messages.conversation_id = v_conversation_id and messages.user_id = p_user_id;
  end if;
  if v_is_new and v_sequence is not null then
    -- Another message holds the place this one takes. One that is deleted, or a reply from before the cut of an edit (the page says when in `messagesCutAt`), is moved out of the way. Any other was written by
    -- somebody else a moment before (another device, a scheduled task) and stays where it is: this one takes the next place. (Before, every reply that stood there was deleted.)
    select messages.id, messages.deleted_at is not null
        or (messages.role = 'model' and messages.created_at <= public.workspace_safe_timestamptz(conversations.metadata ->> 'messagesCutAt'))
      into v_other_id, v_other_goes
    from public.workspace_messages messages
    join public.workspace_conversations conversations on conversations.id = messages.conversation_id
    where messages.conversation_id = v_conversation_id
      and messages.user_id = p_user_id
      and messages.sequence = v_sequence
      and messages.id <> v_message_id
    for update of messages;
    if found and v_other_goes is true then
      update public.workspace_messages
      set sequence = - (pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()) * 1000000))::bigint,
          deleted_at = coalesce(deleted_at, pg_catalog.now())
      where id = v_other_id;
    elsif found then
      -- (Behind the last one that is still there; a deleted one that holds that place is moved out of the way.)
      select pg_catalog.max(messages.sequence) + 1 into v_sequence
      from public.workspace_messages messages
      where messages.conversation_id = v_conversation_id and messages.user_id = p_user_id and messages.deleted_at is null;
      update public.workspace_messages
      set sequence = - (pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()) * 1000000))::bigint
      where conversation_id = v_conversation_id and user_id = p_user_id and sequence = v_sequence;
    end if;
  end if;

  insert into public.workspace_messages (
    id, user_id, conversation_id, role, parts, metadata, status, sequence, created_at
  )
  values (
    v_message_id,
    p_user_id,
    v_conversation_id,
    coalesce(p_row ->> 'role', 'model'),
    case when pg_catalog.jsonb_typeof(p_row -> 'parts') = 'array' then p_row -> 'parts' else '[]'::jsonb end,
    case when pg_catalog.jsonb_typeof(p_row -> 'metadata') = 'object' then p_row -> 'metadata' else null end,
    coalesce(p_row ->> 'status', 'complete'),
    coalesce(v_sequence, v_existing_sequence),
    coalesce((p_row ->> 'created_at')::timestamptz, pg_catalog.now())
  )
  on conflict (id) do update
  set parts = excluded.parts,
      metadata = case when excluded.metadata is null then public.workspace_messages.metadata else excluded.metadata end,
      status = excluded.status
  where public.workspace_messages.user_id = p_user_id;

  -- The conversation's own mark (its updated_at and its place in the sync order are set by its triggers) tells the pages that a message came.
  if coalesce(p_row ->> 'status', 'complete') <> 'streaming' then
    update public.workspace_conversations conversations
    set updated_at = pg_catalog.now()
    where conversations.id = v_conversation_id and conversations.user_id = p_user_id;
  end if;
end;
$$;

revoke all on function public.server_upsert_workspace_message(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.server_upsert_workspace_message(uuid, jsonb) to service_role;
