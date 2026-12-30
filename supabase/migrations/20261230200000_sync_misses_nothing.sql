-- The sync misses nothing (docs/superpowers/specs/2026-12-30-sync-plan.md, first step; NOU-284).
--
-- 1. The number of a change (sync_seq) is taken when a write begins, and seen when it is finished. Two writes at the same time could finish the other way round: a device that read in between was told of the
--    higher number, and never asked for the lower one again. Now every write holds a shared lock of its account from before it takes a number until it is finished (shared: the writes do not wait for each
--    other), and who reads the changes waits for the writes under way, notes the last number given, lets go at once, and reads up to that number.
-- 2. workspace_sync_summary: what the cloud holds of each conversation in a few numbers, for a device to see whether it has it all.
-- 3. A page says which fields it changed (`changed`), and only those go over what is stored.

create or replace function public.assign_workspace_sync_seq()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock_shared(public.workspace_entity_lock_key('account-sync', new.user_id));
  new.sync_seq := pg_catalog.nextval('public.workspace_sync_seq'::regclass);
  return new;
end;
$$;

-- The last number up to which every change of this account is finished.
create or replace function public.workspace_finished_sync_seq(p_user_id uuid)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_last bigint;
begin
  -- The lock is let go when this inner block is taken back (a lock lives as long as the block it was taken in), so that no write waits while the changes are read. What a write numbers after this is higher.
  begin
    perform pg_catalog.pg_advisory_xact_lock(public.workspace_entity_lock_key('account-sync', p_user_id));
    select sequences.last_value into v_last from public.workspace_sync_seq sequences;
    raise exception using errcode = 'NRN01';
  exception when sqlstate 'NRN01' then
    null;
  end;
  return v_last;
end;
$$;
revoke all on function public.workspace_finished_sync_seq(uuid) from public, anon, authenticated, service_role;

create or replace function public.fetch_workspace_delta(
  p_after_seq bigint default 0,
  p_limit integer default 500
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
  v_finished bigint;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  v_finished := public.workspace_finished_sync_seq(v_user_id);

  with candidates as (
    select
      'folders'::text as collection,
      folders.id::text as entity_id,
      folders.sync_seq,
      pg_catalog.to_jsonb(folders) as row_data
    from public.workspace_folders folders
    where folders.user_id = v_user_id
      and folders.sync_seq > v_after_seq and folders.sync_seq <= v_finished

    union all

    select
      'conversations'::text,
      conversations.id::text,
      conversations.sync_seq,
      pg_catalog.to_jsonb(conversations)
    from public.workspace_conversations conversations
    where conversations.user_id = v_user_id
      and conversations.sync_seq > v_after_seq and conversations.sync_seq <= v_finished

    union all

    select
      'messages'::text,
      messages.id::text,
      messages.sync_seq,
      pg_catalog.to_jsonb(messages)
    from public.workspace_messages messages
    where messages.user_id = v_user_id
      and messages.sync_seq > v_after_seq and messages.sync_seq <= v_finished

    union all

    select
      'astras'::text,
      astras.id::text,
      astras.sync_seq,
      pg_catalog.to_jsonb(astras)
    from public.workspace_astras astras
    where astras.user_id = v_user_id
      and astras.sync_seq > v_after_seq and astras.sync_seq <= v_finished

    union all

    select
      'tombstones'::text,
      pg_catalog.concat_ws(':', tombstones.entity_type, tombstones.entity_id::text),
      tombstones.sync_seq,
      pg_catalog.to_jsonb(tombstones)
    from public.workspace_tombstones tombstones
    where tombstones.user_id = v_user_id
      and tombstones.sync_seq > v_after_seq and tombstones.sync_seq <= v_finished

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
        pg_catalog.jsonb_build_object(
          'collection', page.collection,
          'sync_seq', page.sync_seq,
          'row', page.row_data
        )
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

-- [id, number of the conversation, how many messages, their numbers added up, the lowest number of all]; for the folders, the Nouras and the deletion markers: [how many, added up, the lowest].
create or replace function public.workspace_sync_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select auth.uid() as id),
  conversations as (
    select c.id, c.sync_seq from public.workspace_conversations c, me where c.user_id = me.id
  ),
  messages as (
    select m.conversation_id, pg_catalog.count(*) as many, pg_catalog.sum(m.sync_seq) as total, pg_catalog.min(m.sync_seq) as lowest, pg_catalog.max(m.sync_seq) as highest
    from public.workspace_messages m, me where m.user_id = me.id group by m.conversation_id
  ),
  others as (
    select 'folders' as kind, f.sync_seq from public.workspace_folders f, me where f.user_id = me.id
    union all select 'astras', a.sync_seq from public.workspace_astras a, me where a.user_id = me.id
    union all select 'tombstones', t.sync_seq from public.workspace_tombstones t, me where t.user_id = me.id
  )
  select pg_catalog.jsonb_build_object(
    'seq', greatest((select pg_catalog.max(sync_seq) from conversations), (select pg_catalog.max(highest) from messages), (select pg_catalog.max(sync_seq) from others), 0)::text,
    'conversations', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(c.id, c.sync_seq::text, coalesce(m.many, 0), coalesce(m.total, 0)::text, least(c.sync_seq, m.lowest)::text))
      from conversations c left join messages m on m.conversation_id = c.id
    ), '[]'::jsonb),
    'others', coalesce((
      select pg_catalog.jsonb_object_agg(kind, numbers)
      from (select kind, pg_catalog.jsonb_build_array(pg_catalog.count(*), pg_catalog.sum(sync_seq)::text, pg_catalog.min(sync_seq)::text) as numbers from others group by kind) grouped
    ), '{}'::jsonb)
  );
$$;
revoke all on function public.workspace_sync_summary() from public, anon, service_role;
grant execute on function public.workspace_sync_summary() to authenticated;

-- The stored row with the fields `p_row` names in `changed`: 'title', or 'metadata.council' for one entry of the metadata (one that `p_row` does not have is taken out).
create or replace function public.workspace_row_with_changes(p_stored jsonb, p_row jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  with named as (select value as field from pg_catalog.jsonb_array_elements_text(p_row -> 'changed')),
  entries as (select pg_catalog.substr(field, 10) as entry from named where field like 'metadata.%')
  select p_stored
    || coalesce((select pg_catalog.jsonb_object_agg(field, p_row -> field) from named where field not like 'metadata.%' and field not in ('id', 'user_id', 'sync_seq') and p_row ? field), '{}'::jsonb)
    || case when p_stored ? 'metadata' and not exists (select 1 from named where field = 'metadata') then pg_catalog.jsonb_build_object('metadata',
         (case when pg_catalog.jsonb_typeof(p_stored -> 'metadata') = 'object' then p_stored -> 'metadata' else '{}'::jsonb end - coalesce((select pg_catalog.array_agg(entry) from entries), '{}'::text[]))
         || coalesce((select pg_catalog.jsonb_object_agg(entry, p_row -> 'metadata' -> entry) from entries where p_row -> 'metadata' ? entry), '{}'::jsonb))
       else '{}'::jsonb end;
$$;
revoke all on function public.workspace_row_with_changes(jsonb, jsonb) from public, anon, authenticated, service_role;

create or replace function public.upsert_workspace_conversations(p_rows jsonb)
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
    raise exception 'Duplicate workspace conversation ids are not allowed';
  end if;

  for v_entity_id in
    select distinct (items.value ->> 'folder_id')::uuid
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    where items.value ->> 'folder_id' is not null
      -- (A folder this page did not choose now is not what it asks for: what is stored is kept, see below.)
      and (pg_catalog.jsonb_typeof(items.value -> 'changed') is distinct from 'array' or items.value -> 'changed' ? 'folder_id')
    order by (items.value ->> 'folder_id')::uuid
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      public.workspace_entity_lock_key('folder', v_entity_id)
    );
    if exists (
      select 1
      from public.workspace_tombstones tombstones
      where tombstones.user_id = v_user_id
        and tombstones.entity_type = 'folder'
        and tombstones.entity_id = v_entity_id
    ) then
      raise exception 'Workspace folder is deleted';
    end if;
    if not exists (
      select 1
      from public.workspace_folders folders
      where folders.id = v_entity_id
        and folders.user_id = v_user_id
    ) then
      raise exception 'Workspace folder not found';
    end if;
  end loop;

  for v_entity_id in
    select distinct (items.value ->> 'id')::uuid
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    order by (items.value ->> 'id')::uuid
  loop
    if v_entity_id is null then
      raise exception 'Workspace conversation id is required';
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
    if exists (
      select 1
      from public.workspace_conversations conversations
      where conversations.id = v_entity_id
        and conversations.user_id <> v_user_id
    ) then
      raise exception 'Workspace conversation belongs to another user';
    end if;
  end loop;

  -- Only what this page changed goes over what is stored (`changed`); the rest is what the cloud has, which this page may not have heard of.
  select coalesce(pg_catalog.jsonb_agg(case
      when stored.id is null or pg_catalog.jsonb_typeof(items.value -> 'changed') is distinct from 'array' then items.value
      else public.workspace_row_with_changes(pg_catalog.to_jsonb(stored), items.value)
    end), '[]'::jsonb)
    into p_rows
  from pg_catalog.jsonb_array_elements(p_rows) items(value)
  left join public.workspace_conversations stored on stored.id = (items.value ->> 'id')::uuid and stored.user_id = v_user_id;

  insert into public.workspace_conversations (
    id, user_id, folder_id, title, summary, model, provider, metadata,
    archived, pinned, created_at, deleted_at
  )
  select
    (items.value ->> 'id')::uuid,
    v_user_id,
    (items.value ->> 'folder_id')::uuid,
    items.value ->> 'title',
    coalesce(items.value ->> 'summary', ''),
    items.value ->> 'model',
    items.value ->> 'provider',
    case
      when pg_catalog.jsonb_typeof(items.value -> 'metadata') = 'object'
        then items.value -> 'metadata'
      else '{}'::jsonb
    end,
    coalesce((items.value ->> 'archived')::boolean, false),
    coalesce((items.value ->> 'pinned')::boolean, false),
    (items.value ->> 'created_at')::timestamptz,
    (items.value ->> 'deleted_at')::timestamptz
  from pg_catalog.jsonb_array_elements(p_rows) items(value)
  on conflict (id) do update
  set folder_id = excluded.folder_id,
      title = excluded.title,
      summary = excluded.summary,
      model = excluded.model,
      provider = excluded.provider,
      metadata = excluded.metadata,
      archived = excluded.archived,
      pinned = excluded.pinned,
      created_at = excluded.created_at,
      deleted_at = excluded.deleted_at
  where workspace_conversations.user_id = v_user_id;
end;
$$;

create or replace function public.upsert_workspace_folders(p_rows jsonb)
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
    raise exception 'Duplicate workspace folder ids are not allowed';
  end if;

  for v_entity_id in
    select distinct (items.value ->> 'id')::uuid
    from pg_catalog.jsonb_array_elements(p_rows) items(value)
    order by (items.value ->> 'id')::uuid
  loop
    if v_entity_id is null then
      raise exception 'Workspace folder id is required';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(
      public.workspace_entity_lock_key('folder', v_entity_id)
    );
    if exists (
      select 1
      from public.workspace_tombstones tombstones
      where tombstones.user_id = v_user_id
        and tombstones.entity_type = 'folder'
        and tombstones.entity_id = v_entity_id
    ) then
      raise exception 'Workspace folder is deleted';
    end if;
    if exists (
      select 1
      from public.workspace_folders folders
      where folders.id = v_entity_id
        and folders.user_id <> v_user_id
    ) then
      raise exception 'Workspace folder belongs to another user';
    end if;
  end loop;

  -- Only what this page changed goes over what is stored (as for the conversations).
  select coalesce(pg_catalog.jsonb_agg(case
      when stored.id is null or pg_catalog.jsonb_typeof(items.value -> 'changed') is distinct from 'array' then items.value
      else public.workspace_row_with_changes(pg_catalog.to_jsonb(stored), items.value)
    end), '[]'::jsonb)
    into p_rows
  from pg_catalog.jsonb_array_elements(p_rows) items(value)
  left join public.workspace_folders stored on stored.id = (items.value ->> 'id')::uuid and stored.user_id = v_user_id;

  insert into public.workspace_folders (
    id, user_id, name, color, icon, text_color, deleted_at, instructions, pinned, sources, memory_scope
  )
  select
    (items.value ->> 'id')::uuid,
    v_user_id,
    items.value ->> 'name',
    coalesce(items.value ->> 'color', 'gray'),
    coalesce(items.value ->> 'icon', 'default'),
    coalesce(items.value ->> 'text_color', 'gray'),
    (items.value ->> 'deleted_at')::timestamptz,
    left(coalesce(items.value ->> 'instructions', ''), 8000),
    coalesce((items.value ->> 'pinned')::boolean, false),
    case when pg_catalog.jsonb_typeof(items.value -> 'sources') = 'array' then items.value -> 'sources' else '[]'::jsonb end,
    case when items.value ->> 'memory_scope' = 'project' then 'project' else 'default' end
  from pg_catalog.jsonb_array_elements(p_rows) items(value)
  on conflict (id) do update
  set name = excluded.name,
      color = excluded.color,
      icon = excluded.icon,
      text_color = excluded.text_color,
      deleted_at = excluded.deleted_at,
      -- A page that does not know the instructions (an older version) sends no `instructions`: what is kept stays.
      instructions = coalesce(
        (select left(items.value ->> 'instructions', 8000)
         from pg_catalog.jsonb_array_elements(p_rows) items(value)
         where (items.value ->> 'id')::uuid = excluded.id
           and items.value ? 'instructions'
         limit 1),
        workspace_folders.instructions
      ),
      -- The same for a pin: a page that does not know it (an older one) sends none, and what is kept stays.
      pinned = coalesce(
        (select (items.value ->> 'pinned')::boolean
         from pg_catalog.jsonb_array_elements(p_rows) items(value)
         where (items.value ->> 'id')::uuid = excluded.id
           and items.value ? 'pinned'
         limit 1),
        workspace_folders.pinned
      ),
      -- And the same for the sources. (memory_scope is not in this list on purpose: it is chosen when the project is made and never changed.)
      sources = coalesce(
        (select items.value -> 'sources'
         from pg_catalog.jsonb_array_elements(p_rows) items(value)
         where (items.value ->> 'id')::uuid = excluded.id
           and pg_catalog.jsonb_typeof(items.value -> 'sources') = 'array'
         limit 1),
        workspace_folders.sources
      )
  where workspace_folders.user_id = v_user_id;
end;
$$;
