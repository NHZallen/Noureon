-- The interactive panels of a shared conversation begin as the person left them (NOU-257): what was set in them is kept with each message (`metadata.uiState`), and the server reads it
-- with the messages when it makes the snapshot of a share. Nothing else of the metadata goes along. The rest of the function is as in 20261031040000_add_conversation_shares.sql;
-- replacing it keeps who may call it (the server only).

create or replace function public.server_read_conversation_for_share(p_user_id uuid, p_conversation_id uuid, p_max_messages integer default 2000)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when c.id is null then null
    else jsonb_build_object(
      'conversation', jsonb_build_object('id', c.id, 'title', c.title, 'model', c.model, 'provider', c.provider, 'created_at', c.created_at, 'updated_at', c.updated_at),
      'messages', coalesce((
        select jsonb_agg(
          jsonb_build_object('role', m.role, 'parts', m.parts, 'sequence', m.sequence, 'created_at', m.created_at)
            || case when jsonb_typeof(m.metadata -> 'uiState') = 'object' then jsonb_build_object('ui_state', m.metadata -> 'uiState') else '{}'::jsonb end
          order by m.sequence
        )
        from (
          select * from public.workspace_messages
          where conversation_id = c.id and user_id = p_user_id and deleted_at is null and status = 'complete' and role in ('user', 'model')
          order by sequence
          limit least(greatest(p_max_messages, 1), 5000)
        ) m
      ), '[]'::jsonb),
      'active_shares', (select count(*) from public.conversation_shares s where s.owner_id = p_user_id and s.status in ('active', 'building'))
    )
  end
  from (select 1) as one
  left join public.workspace_conversations c on c.id = p_conversation_id and c.user_id = p_user_id and c.deleted_at is null;
$$;
