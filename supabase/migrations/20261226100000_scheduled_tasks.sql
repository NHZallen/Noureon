-- Scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): something the assistant does by itself at a set time, with the page closed.
--
-- `template` is what the model is given when the task runs (the request of a reply without its conversation and without its keys). `key_envelope` holds the keys the task needs, sealed by the
-- server with the key of that person and bound to the person and the task (server/key-vault.js); it is there only while the task is active and never leaves the server. There is no policy for people on
-- purpose: nothing reaches these tables but the server, and what a page may see goes out through its routes.

create table if not exists public.scheduled_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The chat the results are written in. Not a foreign key: the chat may be deleted, and the next run opens another.
  conversation_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  emoji text not null default '' check (char_length(emoji) <= 16),
  prompt text not null check (char_length(prompt) between 1 and 20000),
  status text not null default 'active' check (status in ('active', 'paused', 'done')),
  schedule jsonb not null check (jsonb_typeof(schedule) = 'object'),
  time_zone text not null check (char_length(time_zone) between 1 and 80),
  template jsonb not null check (jsonb_typeof(template) = 'object'),
  key_envelope text check (char_length(key_envelope) <= 20000),
  key_version integer check (key_version between 1 and 32000),
  next_run_at timestamptz,
  -- While a server process is starting a run of it, no other takes it.
  claimed_until timestamptz,
  run_id uuid,
  last_run_at timestamptz,
  last_status text check (last_status in ('done', 'quiet', 'failed')),
  last_error text check (char_length(last_error) <= 200),
  failures integer not null default 0,
  -- For one that was added from a link: the task that was shared first (not a reference: that one may go). Nobody has the same one twice.
  origin_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scheduled_tasks_user_idx on public.scheduled_tasks (user_id, created_at desc);
create unique index if not exists scheduled_tasks_origin_idx on public.scheduled_tasks (user_id, origin_id) where origin_id is not null;
create index if not exists scheduled_tasks_due_idx on public.scheduled_tasks (next_run_at) where status = 'active';

alter table public.scheduled_tasks enable row level security;
revoke all on table public.scheduled_tasks from anon, authenticated;
grant select, insert, update, delete on table public.scheduled_tasks to service_role;
comment on table public.scheduled_tasks is 'Scheduled tasks (see server/schedules/). Service role only; the envelope never leaves the server.';

-- A task someone shared: its words and its times as they were at that moment (no keys, no instructions, no memory, no chat). Read by its code.
create table if not exists public.scheduled_task_shares (
  code text primary key check (code ~ '^[A-Za-z0-9_-]{16,40}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The task it was made from: the copy goes when the task is deleted.
  task_id uuid not null references public.scheduled_tasks (id) on delete cascade,
  -- The task that was shared first, when this one had come from a link itself (else the same as task_id).
  origin_id uuid not null,
  -- The account name of the one who shared it, as it was then: the server asks the account for it, the page cannot choose it.
  owner_name text not null default '' check (char_length(owner_name) <= 80),
  title text not null check (char_length(title) between 1 and 200),
  emoji text not null default '' check (char_length(emoji) <= 16),
  prompt text not null check (char_length(prompt) between 1 and 20000),
  schedule jsonb not null check (jsonb_typeof(schedule) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists scheduled_task_shares_task_idx on public.scheduled_task_shares (task_id);
create index if not exists scheduled_task_shares_user_idx on public.scheduled_task_shares (user_id, created_at desc);
alter table public.scheduled_task_shares enable row level security;
revoke all on table public.scheduled_task_shares from anon, authenticated;
grant select, insert, update, delete on table public.scheduled_task_shares to service_role;
comment on table public.scheduled_task_shares is 'A copy of a scheduled task made to be shared (see server/schedules/). Service role only.';

-- The tasks whose time has come, taken by one process at a time: a task taken is left alone by the others until the lease is over (a process that dies while starting one lets it go that way).
create or replace function public.server_claim_scheduled_tasks(p_limit integer, p_lease_seconds integer)
returns setof public.scheduled_tasks
language sql
security definer
set search_path = ''
as $$
  with due as (
    select tasks.id
    from public.scheduled_tasks tasks
    where tasks.status = 'active'
      and tasks.next_run_at is not null
      and tasks.next_run_at <= pg_catalog.now()
      and (tasks.claimed_until is null or tasks.claimed_until < pg_catalog.now())
    order by tasks.next_run_at
    limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  update public.scheduled_tasks tasks
  set claimed_until = pg_catalog.now() + pg_catalog.make_interval(secs => greatest(p_lease_seconds, 5))
  from due
  where tasks.id = due.id
  returning tasks.*;
$$;
revoke all on function public.server_claim_scheduled_tasks(integer, integer) from public, anon, authenticated;
grant execute on function public.server_claim_scheduled_tasks(integer, integer) to service_role;

-- Whether a chat of the person is still there (not in the bin, not gone for good), and the TEXT of its last finished messages, so that a run knows what the ones before it said.
create or replace function public.server_schedule_conversation(p_user_id uuid, p_conversation_id uuid, p_max_messages integer default 12)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with chat as (
    select conversations.id
    from public.workspace_conversations conversations
    where conversations.id = p_conversation_id
      and conversations.user_id = p_user_id
      and conversations.deleted_at is null
      and not exists (
        select 1 from public.workspace_tombstones tombstones
        where tombstones.user_id = p_user_id and tombstones.entity_type = 'conversation' and tombstones.entity_id = p_conversation_id
      )
  ),
  latest as (
    select messages.role, messages.sequence,
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('text', pg_catalog.left(part ->> 'text', 8000))), '[]'::jsonb)
         from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(messages.parts) = 'array' then messages.parts else '[]'::jsonb end) as part
         where pg_catalog.jsonb_typeof(part -> 'text') = 'string') as parts
    from public.workspace_messages messages
    join chat on chat.id = messages.conversation_id
    where messages.user_id = p_user_id and messages.deleted_at is null and messages.status = 'complete' and messages.role in ('user', 'model')
    order by messages.sequence desc
    limit least(greatest(p_max_messages, 1), 40)
  )
  select pg_catalog.jsonb_build_object(
    'exists', exists (select 1 from chat),
    'messages', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('role', latest.role, 'parts', latest.parts) order by latest.sequence) from latest), '[]'::jsonb)
  );
$$;
revoke all on function public.server_schedule_conversation(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.server_schedule_conversation(uuid, uuid, integer) to service_role;

-- A new chat for the results of a task that has none (or whose chat was deleted). It is made as the page makes one, with the name of the task (kept as a name the person gave: nothing renames it).
create or replace function public.server_create_schedule_conversation(p_user_id uuid, p_conversation_id uuid, p_title text, p_model text, p_provider text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.date_trunc('milliseconds', pg_catalog.clock_timestamp());
  v_stamp text := pg_catalog.to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if p_user_id is null or p_conversation_id is null or p_title is null or pg_catalog.length(pg_catalog.btrim(p_title)) = 0 then
    raise exception 'User id, conversation id and title are required';
  end if;
  insert into public.workspace_conversations (id, user_id, title, model, provider, metadata, created_at)
  values (
    p_conversation_id, p_user_id, pg_catalog.left(p_title, 200), coalesce(nullif(p_model, ''), 'unknown'), coalesce(nullif(p_provider, ''), 'unknown'),
    pg_catalog.jsonb_build_object('genConfig', null, 'imageConfig', null, 'council', null, 'isRenamed', true, 'astrasId', null, 'isWebSearchEnabled', false, 'isTemporary', false, 'isNaming', false,
      'clientUpdatedAt', v_stamp, 'stateUpdatedAt', v_stamp),
    v_now
  );
end;
$$;
revoke all on function public.server_create_schedule_conversation(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.server_create_schedule_conversation(uuid, uuid, text, text, text) to service_role;
