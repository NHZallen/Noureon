-- Scheduled tasks, round two (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §13): a task may open a chat of its own each time it runs.
--
-- `new_chat`: every run opens a chat. `run_conversation_id`: the chat that was opened for the run that is under way (or that could not start yet, so that the next try takes the same one). When the run is over
-- it becomes `conversation_id`, or goes when nothing was written into it.

alter table public.scheduled_tasks add column if not exists new_chat boolean not null default false;
alter table public.scheduled_tasks add column if not exists run_conversation_id uuid;

-- The end of a run that had a chat opened for it. Resolves whether that chat is there with something in it; one with nothing in it (there was nothing to tell, or the run never began) goes for good, as if the
-- person had deleted it, so that no empty chat stays in the list.
create or replace function public.server_close_schedule_conversation(p_user_id uuid, p_conversation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_conversation_id is null then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(public.workspace_entity_lock_key('conversation', p_conversation_id));
  if not exists (
    select 1 from public.workspace_conversations conversations
    where conversations.id = p_conversation_id and conversations.user_id = p_user_id
  ) then
    return false;
  end if;
  if exists (
    select 1 from public.workspace_messages messages
    where messages.conversation_id = p_conversation_id and messages.user_id = p_user_id and messages.deleted_at is null
  ) then
    return true;
  end if;
  insert into public.workspace_tombstones (user_id, entity_type, entity_id)
  values (p_user_id, 'conversation', p_conversation_id)
  on conflict (user_id, entity_type, entity_id) do nothing;
  delete from public.workspace_conversations where id = p_conversation_id and user_id = p_user_id;
  return false;
end;
$$;
revoke all on function public.server_close_schedule_conversation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.server_close_schedule_conversation(uuid, uuid) to service_role;
