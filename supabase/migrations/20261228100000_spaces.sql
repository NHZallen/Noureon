-- Spaces (docs/superpowers/specs/2026-12-27-spaces-design.md): a page of its own that the model writes for one person from a few words, with what it remembers, the files put into it and a program that keeps
-- it up to date while nobody looks.
--
-- What the person and the program put in (`space_data`, `space_files`) is apart from the page (`spaces.source`): sharing the page without what is private leaves those out. `key_envelope` holds the keys the
-- background program needs, sealed by the server for that person and that space (server/key-vault.js); it never leaves the server. There is no policy for people on purpose: nothing reaches these tables but
-- the server, and what a page may see goes out through its routes (server/spaces/).

create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The chat it was made in. Not a foreign key: the chat may be deleted, the space stays.
  conversation_id uuid,
  name text not null check (char_length(name) between 1 and 80),
  icon text not null default '' check (char_length(icon) <= 16),
  source text not null check (char_length(source) between 1 and 400000),
  -- The background program and when it runs: { "minutes": 60 } or { "schedule": { ... } } (src/shared/schedule/recurrence.js).
  job text check (char_length(job) between 1 and 60000),
  job_when jsonb check (jsonb_typeof(job_when) = 'object'),
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 80),
  -- What of the person's it uses, and the sites it reads.
  uses text[] not null default '{}' check (cardinality(uses) <= 20),
  sites text[] not null default '{}' check (cardinality(sites) <= 60),
  -- The model that made it answers what the space asks (without its keys).
  template jsonb not null default '{}'::jsonb check (jsonb_typeof(template) = 'object'),
  key_envelope text check (char_length(key_envelope) <= 20000),
  key_version integer check (key_version between 1 and 32000),
  -- The keys the background program still waits for (the page has them).
  needs text[] not null default '{}' check (cardinality(needs) <= 10),
  next_run_at timestamptz,
  claimed_until timestamptz,
  last_run_at timestamptz,
  last_status text check (last_status in ('done', 'failed')),
  last_error text check (char_length(last_error) <= 400),
  failures integer not null default 0,
  pinned boolean not null default false,
  -- One that came from somebody else: the space that was shared first; and whether the person has said that it may use what is theirs.
  origin_id uuid,
  granted boolean not null default true,
  -- It shows the files it was given with the share, not the ones of the person.
  own_files boolean not null default false,
  -- What a button of the space sent along with the message it wrote in the chat, for the next reply there.
  told jsonb,
  told_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists spaces_user_idx on public.spaces (user_id, created_at desc);
create index if not exists spaces_conversation_idx on public.spaces (user_id, conversation_id) where conversation_id is not null;
create unique index if not exists spaces_origin_idx on public.spaces (user_id, origin_id) where origin_id is not null;
create index if not exists spaces_due_idx on public.spaces (next_run_at) where next_run_at is not null;

create table if not exists public.space_data (
  space_id uuid not null references public.spaces (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 120),
  value jsonb not null,
  bytes integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (space_id, key)
);

create table if not exists public.space_files (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- `<person>/<hash>` in the bucket user-assets, as an attachment of a chat is kept.
  path text not null check (path ~ '^[0-9a-f-]{36}/[0-9a-f]{64}$'),
  name text not null default '' check (char_length(name) <= 300),
  mime text not null default '' check (char_length(mime) <= 200),
  size bigint not null default 0,
  note text not null default '' check (char_length(note) <= 1200),
  created_at timestamptz not null default now(),
  unique (space_id, path)
);
create index if not exists space_files_user_idx on public.space_files (user_id);

-- The page and its program as they were, for the model only ("make it as it was").
create table if not exists public.space_versions (
  id bigint generated always as identity primary key,
  space_id uuid not null references public.spaces (id) on delete cascade,
  name text not null,
  icon text not null default '',
  source text not null,
  job text,
  job_when jsonb,
  uses text[] not null default '{}',
  sites text[] not null default '{}',
  note text not null default '' check (char_length(note) <= 400),
  created_at timestamptz not null default now()
);
create index if not exists space_versions_space_idx on public.space_versions (space_id, id desc);

-- A copy of a space as it was when it was shared, for whoever has its code. `data` and `files` are there only when the person agreed to share what is private; the files are in the folder `share_id` of the
-- bucket shared-assets (server/share-store.js).
create table if not exists public.space_shares (
  code text primary key check (code ~ '^[A-Za-z0-9_-]{16,40}$'),
  share_id uuid not null default gen_random_uuid() unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  space_id uuid not null references public.spaces (id) on delete cascade,
  origin_id uuid not null,
  owner_name text not null default '' check (char_length(owner_name) <= 80),
  name text not null,
  icon text not null default '',
  source text not null,
  job text,
  job_when jsonb,
  uses text[] not null default '{}',
  sites text[] not null default '{}',
  with_private boolean not null default false,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  files jsonb not null default '[]'::jsonb check (jsonb_typeof(files) = 'array'),
  created_at timestamptz not null default now()
);
create index if not exists space_shares_space_idx on public.space_shares (space_id);
create index if not exists space_shares_user_idx on public.space_shares (user_id, created_at desc);

do $$
declare
  one text;
begin
  foreach one in array array['spaces', 'space_data', 'space_files', 'space_versions', 'space_shares'] loop
    execute format('alter table public.%I enable row level security', one);
    execute format('revoke all on table public.%I from anon, authenticated', one);
    execute format('grant select, insert, update, delete on table public.%I to service_role', one);
    execute format('comment on table public.%I is %L', one, 'Spaces (see server/spaces/). Service role only.');
  end loop;
end;
$$;

-- What a space remembers: one key set or taken away. What it holds in all may not pass `p_most` bytes (error 'space_full').
create or replace function public.server_space_put(p_user_id uuid, p_space_id uuid, p_key text, p_value jsonb, p_most bigint default 4000000)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total bigint;
begin
  perform 1 from public.spaces where id = p_space_id and user_id = p_user_id for update;
  if not found then raise exception 'space_missing'; end if;
  if p_value is null then
    delete from public.space_data where space_id = p_space_id and key = p_key;
  else
    insert into public.space_data (space_id, key, value, bytes, updated_at)
    values (p_space_id, p_key, p_value, pg_catalog.octet_length(p_value::text), pg_catalog.now())
    on conflict (space_id, key) do update set value = excluded.value, bytes = excluded.bytes, updated_at = excluded.updated_at;
  end if;
  select coalesce(sum(bytes), 0) into v_total from public.space_data where space_id = p_space_id;
  if v_total > p_most then raise exception 'space_full'; end if;
  return v_total;
end;
$$;

-- A list that grows (a record of every hour): the new ones at its end, the oldest gone past `p_max`.
create or replace function public.server_space_append(p_user_id uuid, p_space_id uuid, p_key text, p_items jsonb, p_max integer default 2000, p_most bigint default 4000000)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list jsonb;
  v_count integer;
begin
  perform 1 from public.spaces where id = p_space_id and user_id = p_user_id for update;
  if not found then raise exception 'space_missing'; end if;
  select case when pg_catalog.jsonb_typeof(value) = 'array' then value else '[]'::jsonb end into v_list from public.space_data where space_id = p_space_id and key = p_key;
  v_list := coalesce(v_list, '[]'::jsonb) || p_items;
  v_count := pg_catalog.jsonb_array_length(v_list);
  if v_count > greatest(p_max, 1) then
    select coalesce(pg_catalog.jsonb_agg(item order by place), '[]'::jsonb) into v_list
    from pg_catalog.jsonb_array_elements(v_list) with ordinality as entries(item, place)
    where place > v_count - greatest(p_max, 1);
    v_count := pg_catalog.jsonb_array_length(v_list);
  end if;
  perform public.server_space_put(p_user_id, p_space_id, p_key, v_list, p_most);
  return v_count;
end;
$$;

-- The spaces whose background program is due, taken by one process at a time (as the scheduled tasks are).
create or replace function public.server_claim_space_jobs(p_limit integer, p_lease_seconds integer)
returns setof public.spaces
language sql
security definer
set search_path = ''
as $$
  with due as (
    select one.id
    from public.spaces one
    where one.next_run_at is not null
      and one.next_run_at <= pg_catalog.now()
      and one.job is not null
      and (one.claimed_until is null or one.claimed_until < pg_catalog.now())
    order by one.next_run_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  update public.spaces one
  set claimed_until = pg_catalog.now() + pg_catalog.make_interval(secs => greatest(p_lease_seconds, 5))
  from due
  where one.id = due.id
  returning one.*;
$$;

-- The files in the chats of a person, newest first: the ones they sent ('sent'), the ones a reply made ('made') and the pictures drawn for them ('drawn'). One file that was sent more than once is listed once.
-- `note`: the words it was sent with, and the beginning of the answer to them (often the only description a picture has), so that it can be looked for in words.
create or replace function public.server_space_files(p_user_id uuid, p_limit integer default 1000)
returns table (path text, name text, mime text, size bigint, source text, at timestamptz, conversation_id uuid, chat text, note text)
language sql
stable
security definer
set search_path = ''
as $$
  with parts as (
    select messages.conversation_id, messages.sequence, messages.created_at, messages.role, messages.parts as whole, part,
      case when part ? 'inlineData' then 'sent' when part ? 'sandboxFile' then 'made' else 'drawn' end as source,
      coalesce(part #>> '{inlineData,data,__astraCloudAsset,path}', part #>> '{sandboxFile,data,__astraCloudAsset,path}', part #>> '{generatedImage,cloudAsset,__astraCloudAsset,path}', part #>> '{generatedImage,cloudAsset,path}') as path,
      coalesce(part -> 'inlineData', part -> 'sandboxFile', part -> 'generatedImage') as about
    from public.workspace_messages messages
    cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(messages.parts) = 'array' then messages.parts else '[]'::jsonb end) as part
    where messages.user_id = p_user_id and messages.deleted_at is null and (part ? 'inlineData' or part ? 'sandboxFile' or part ? 'generatedImage')
  ),
  latest as (
    select distinct on (parts.path) parts.*
    from parts
    join public.workspace_conversations conversations on conversations.id = parts.conversation_id and conversations.user_id = p_user_id and conversations.deleted_at is null
    where parts.path like p_user_id::text || '/%'
    order by parts.path, parts.created_at desc
  ),
  shown as (select * from latest order by created_at desc limit least(greatest(p_limit, 1), 3000))
  select shown.path,
    pg_catalog.left(coalesce(shown.about ->> 'name', shown.about ->> 'title', ''), 300),
    pg_catalog.left(coalesce(shown.about ->> 'mimeType', shown.about ->> 'mediaType', ''), 200),
    case when shown.about ->> 'size' ~ '^[0-9]{1,15}$' then (shown.about ->> 'size')::bigint else 0 end,
    shown.source, shown.created_at, shown.conversation_id,
    pg_catalog.left(coalesce(conversations.title, ''), 200),
    pg_catalog.left(pg_catalog.btrim(coalesce(shown.about ->> 'prompt', '') || ' ' || coalesce(own.words, '') || ' ' || coalesce(answer.words, '')), 900)
  from shown
  join public.workspace_conversations conversations on conversations.id = shown.conversation_id
  left join lateral (
    select pg_catalog.left(pg_catalog.string_agg(piece ->> 'text', ' '), 300) as words
    from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(shown.whole) = 'array' then shown.whole else '[]'::jsonb end) as piece
    where pg_catalog.jsonb_typeof(piece -> 'text') = 'string'
  ) own on true
  left join lateral (
    select pg_catalog.left(pg_catalog.string_agg(piece ->> 'text', ' '), 500) as words
    from (
      select messages.parts from public.workspace_messages messages
      where messages.user_id = p_user_id and messages.conversation_id = shown.conversation_id and messages.role = 'model' and messages.deleted_at is null and messages.sequence > shown.sequence and shown.role = 'user'
      order by messages.sequence limit 1
    ) next
    cross join lateral pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(next.parts) = 'array' then next.parts else '[]'::jsonb end) as piece
    where pg_catalog.jsonb_typeof(piece -> 'text') = 'string'
  ) answer on true
  order by shown.created_at desc;
$$;

-- The chats of a person, newest first (not the ones in the bin, not the temporary ones), with how many messages each has and the project it is in.
create or replace function public.server_space_chats(p_user_id uuid, p_limit integer default 100)
returns table (id uuid, title text, project text, messages bigint, created_at timestamptz, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select conversations.id, pg_catalog.left(coalesce(conversations.title, ''), 200), coalesce(folders.name, ''),
    (select pg_catalog.count(*) from public.workspace_messages messages where messages.user_id = p_user_id and messages.conversation_id = conversations.id and messages.deleted_at is null),
    conversations.created_at, conversations.updated_at
  from public.workspace_conversations conversations
  left join public.workspace_folders folders on folders.id = conversations.folder_id and folders.user_id = p_user_id and folders.deleted_at is null
  where conversations.user_id = p_user_id and conversations.deleted_at is null and coalesce(conversations.metadata ->> 'isTemporary', 'false') <> 'true'
  order by conversations.updated_at desc
  limit least(greatest(p_limit, 1), 500);
$$;

-- The TEXT of the last messages of one chat of a person, oldest first: null when there is no such chat.
create or replace function public.server_space_chat(p_user_id uuid, p_conversation_id uuid, p_max_messages integer default 200)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object('id', conversations.id, 'title', coalesce(conversations.title, ''), 'at', conversations.updated_at, 'messages', coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('role', latest.role, 'at', latest.created_at, 'text', latest.words) order by latest.sequence)
    from (
      select messages.role, messages.created_at, messages.sequence,
        (select pg_catalog.left(pg_catalog.string_agg(part ->> 'text', E'\n'), 12000)
           from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(messages.parts) = 'array' then messages.parts else '[]'::jsonb end) as part
           where pg_catalog.jsonb_typeof(part -> 'text') = 'string') as words
      from public.workspace_messages messages
      where messages.user_id = p_user_id and messages.conversation_id = p_conversation_id and messages.deleted_at is null and messages.role in ('user', 'model')
      order by messages.sequence desc
      limit least(greatest(p_max_messages, 1), 500)
    ) latest where latest.words is not null
  ), '[]'::jsonb))
  from public.workspace_conversations conversations
  where conversations.id = p_conversation_id and conversations.user_id = p_user_id and conversations.deleted_at is null;
$$;

create or replace function public.server_space_projects(p_user_id uuid)
returns table (id uuid, name text, instructions text, chats bigint, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select folders.id, folders.name, pg_catalog.left(coalesce(folders.instructions, ''), 4000),
    (select pg_catalog.count(*) from public.workspace_conversations conversations where conversations.user_id = p_user_id and conversations.folder_id = folders.id and conversations.deleted_at is null),
    folders.updated_at
  from public.workspace_folders folders
  where folders.user_id = p_user_id and folders.deleted_at is null
  order by folders.updated_at desc
  limit 100;
$$;

-- The files of the public bucket that nothing points to (as in 20261031080000_share_takedown_can_be_undone.sql): the folder of a shared space is in use as long as its link is there.
create or replace function public.orphan_shared_assets(p_limit integer default 500)
returns table (name text, size bigint)
language sql
stable
security definer
set search_path = public, storage, pg_temp
as $$
  select o.name::text, (o.metadata->>'size')::bigint
  from storage.objects o
  where o.bucket_id = 'shared-assets'
    and not exists (
      select 1 from public.conversation_shares s
      where s.id::text = (storage.foldername(o.name))[1] and s.status in ('active', 'building', 'suspended', 'removed')
    )
    and not exists (select 1 from public.space_shares s where s.share_id::text = (storage.foldername(o.name))[1])
  limit greatest(1, least(p_limit, 5000));
$$;

-- How many answers each model gave on each day (the days of a time zone), for the last `p_days` days.
create or replace function public.server_space_replies(p_user_id uuid, p_days integer default 30, p_time_zone text default 'UTC')
returns table (day date, provider text, model text, replies bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select (messages.created_at at time zone p_time_zone)::date, coalesce(conversations.provider, ''), coalesce(conversations.model, ''), pg_catalog.count(*)
  from public.workspace_messages messages
  join public.workspace_conversations conversations on conversations.id = messages.conversation_id and conversations.user_id = p_user_id
  where messages.user_id = p_user_id and messages.role = 'model' and messages.deleted_at is null
    and messages.created_at > pg_catalog.now() - pg_catalog.make_interval(days => least(greatest(p_days, 1), 366))
  group by 1, 2, 3
  order by 1 desc, 4 desc
  limit 3000;
$$;

do $$
declare
  one text;
begin
  foreach one in array array[
    'public.server_space_put(uuid, uuid, text, jsonb, bigint)',
    'public.server_space_append(uuid, uuid, text, jsonb, integer, bigint)',
    'public.server_claim_space_jobs(integer, integer)',
    'public.server_space_files(uuid, integer)',
    'public.server_space_chats(uuid, integer)',
    'public.server_space_chat(uuid, uuid, integer)',
    'public.server_space_projects(uuid)',
    'public.server_space_replies(uuid, integer, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', one);
    execute format('grant execute on function %s to service_role', one);
  end loop;
end;
$$;
