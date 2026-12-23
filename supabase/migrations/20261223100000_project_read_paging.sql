-- The pages of a shared project are told apart by the time AND the id of the last conversation (docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, item 19). With the time alone, conversations changed
-- in the same moment (an import, a move of several at once) that fell on both sides of the end of a page were left out for good. Without `p_after_id` it reads as before, so older servers and pages go on.

drop function if exists public.server_read_project_for_member(uuid, uuid, timestamptz, integer, uuid);
create or replace function public.server_read_project_for_member(p_user_id uuid, p_project_id uuid, p_since timestamptz default null, p_limit integer default 50, p_conversation_id uuid default null, p_after_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := public.project_role(p_project_id, p_user_id);
  v_folder public.workspace_folders;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_ids uuid[];
  v_more boolean;
begin
  if v_role is null then return null; end if;
  select * into v_folder from public.workspace_folders where id = p_project_id;
  if v_folder.shared_at is null then return null; end if;
  -- A conversation is "active" when it or one of its messages changed: the person who writes it syncs the messages, and the conversation row follows, but the read does not lean on that.
  select coalesce(array_agg(page.id order by page.activity, page.id), '{}'), coalesce(bool_or(page.rn > v_limit), false)
  into v_ids, v_more
  from (
    select act.id, act.activity, row_number() over (order by act.activity, act.id) as rn
    from (
      select c.id, greatest(c.updated_at, coalesce((select max(m.updated_at) from public.workspace_messages m where m.conversation_id = c.id), c.updated_at)) as activity
      from public.workspace_conversations c
      where (
          (c.user_id = v_folder.user_id and c.folder_id = p_project_id) or (c.shared_project_id = p_project_id and c.shared_project_owner = v_folder.user_id)
          -- a conversation that was taken out of the project since the reader last looked comes once more, as gone, so that the reader forgets it
          or (p_since is not null and exists (select 1 from public.project_conversation_exits x where x.project_id = p_project_id and x.conversation_id = c.id))
        )
        and (p_conversation_id is null or c.id = p_conversation_id)
    ) act
    where p_since is null or act.activity > p_since or (p_after_id is not null and act.activity = p_since and act.id > p_after_id)
    order by act.activity, act.id
    limit v_limit + 1
  ) page;
  -- one more than the limit was looked for only to know if there is more
  if v_more then v_ids := v_ids[1:v_limit]; end if;
  return jsonb_build_object(
    'role', v_role,
    'shared_at', v_folder.shared_at,
    'has_more', v_more,
    'project', jsonb_build_object('id', v_folder.id, 'name', v_folder.name, 'icon', v_folder.icon, 'color', v_folder.color, 'text_color', v_folder.text_color, 'instructions', v_folder.instructions, 'memory_scope', v_folder.memory_scope, 'updated_at', v_folder.updated_at, 'sources', v_folder.sources),
    'owner_id', v_folder.user_id,
    'owner_name', public.project_person_name(v_folder.user_id),
    'conversations', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'author_id', c.user_id, 'author_name', public.project_person_name(c.user_id), 'title', c.title, 'model', c.model, 'provider', c.provider, 'metadata', c.metadata,
        'created_at', c.created_at, 'updated_at', greatest(c.updated_at, coalesce((select max(m.updated_at) from public.workspace_messages m where m.conversation_id = c.id), c.updated_at)), 'deleted_at', coalesce(c.deleted_at, (select x.created_at from public.project_conversation_exits x where x.project_id = p_project_id and x.conversation_id = c.id and c.shared_project_id is distinct from p_project_id and not (c.user_id = v_folder.user_id and c.folder_id = p_project_id))))
        order by greatest(c.updated_at, coalesce((select max(m.updated_at) from public.workspace_messages m where m.conversation_id = c.id), c.updated_at)), c.id)
      from public.workspace_conversations c where c.id = any (v_ids)
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'conversation_id', m.conversation_id, 'role', m.role, 'parts', m.parts, 'metadata', m.metadata, 'sequence', m.sequence, 'created_at', m.created_at) order by m.conversation_id, m.sequence)
      from public.workspace_messages m where m.conversation_id = any (v_ids) and m.deleted_at is null
        and exists (select 1 from public.workspace_conversations k where k.id = m.conversation_id and ((k.user_id = v_folder.user_id and k.folder_id = p_project_id) or k.shared_project_id = p_project_id))
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.server_read_project_for_member(uuid, uuid, timestamptz, integer, uuid, uuid) from public, anon, authenticated;
grant execute on function public.server_read_project_for_member(uuid, uuid, timestamptz, integer, uuid, uuid) to service_role;
