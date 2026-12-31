-- The record of the sync password may be made again with the same data key (NOU-285, third part): the passkeys then keep what they have. A slot from before the slots named their data key (no `vault`) is
-- left alone as long as it stays just as it is; a new one, or one that is changed, has to name the data key of the record as before.

create or replace function public.guard_vault_slots()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  kept constant text := (select vault_record ->> 'keyId' from public.user_workspaces where user_id = new.user_id);
  -- (Read from the table and not from `old`: an upsert comes by as an insert first.)
  known constant jsonb := (select slots from public.user_vault_recovery where user_id = new.user_id);
begin
  if kept is not null and new.slots is not null and jsonb_typeof(new.slots) = 'array'
    and exists (
      select 1 from jsonb_array_elements(new.slots) as slot
      where slot ->> 'vault' is distinct from kept
        and not (slot ->> 'vault' is null and exists (select 1 from jsonb_array_elements(case jsonb_typeof(known) when 'array' then known else '[]'::jsonb end) as was where was = slot))
    ) then
    raise exception 'sync_vault_changed' using errcode = 'PT409', hint = 'A passkey is of another record of the sync password.';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_vault_slots() from public, anon, authenticated;
