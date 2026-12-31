-- The sync password's record, the encrypted API keys and the passkeys' slots are replaced together (NOU-285).
--
-- 1. replace_sync_vault: one call that puts a new record, new keys and new slots in place, or changes nothing. The caller says what it saw; when any of the three is not that any more (another device was
--    first), nothing is written.
-- 2. A record that has an `id` is only replaced by one that names it (`after`), or taken away. A device that was closed for a while and still holds an older record cannot put it back, and keys sealed for
--    another record (`vault` in the encrypted keys against `keyId` of the record) are not taken. Records made before this have no `id` and are treated as before.

create or replace function public.guard_sync_vault()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  kept constant text := old.vault_record ->> 'id';
begin
  if kept is not null and new.vault_record is not null and new.vault_record is distinct from old.vault_record then
    if new.vault_record ->> 'id' is not distinct from kept then
      if (new.vault_record - 'after') is distinct from (old.vault_record - 'after') then
        raise exception 'sync_vault_changed' using errcode = 'PT409', hint = 'A record keeps its content under its id.';
      end if;
    elsif new.vault_record ->> 'after' is distinct from kept then
      raise exception 'sync_vault_changed' using errcode = 'PT409', hint = 'Another device changed the sync password.';
    end if;
  end if;
  if new.vault_record ->> 'keyId' is not null
    and new.sensitive_config is not null
    and new.sensitive_config is distinct from old.sensitive_config
    and new.sensitive_config ->> 'vault' is distinct from new.vault_record ->> 'keyId' then
    raise exception 'sync_vault_changed' using errcode = 'PT409', hint = 'The keys are sealed for another record.';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_sync_vault() from public, anon, authenticated;

drop trigger if exists guard_sync_vault on public.user_workspaces;
create trigger guard_sync_vault
before update of vault_record, sensitive_config on public.user_workspaces
for each row execute function public.guard_sync_vault();

-- 3. The slots name the data key that is in them (`vault`), and with a record that has a `keyId` only slots of that one are taken: a page that had read the list before the password was changed cannot put it back.
create or replace function public.guard_vault_slots()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  kept constant text := (select vault_record ->> 'keyId' from public.user_workspaces where user_id = new.user_id);
begin
  if kept is not null and new.slots is not null and jsonb_typeof(new.slots) = 'array'
    and exists (select 1 from jsonb_array_elements(new.slots) as slot where slot ->> 'vault' is distinct from kept) then
    raise exception 'sync_vault_changed' using errcode = 'PT409', hint = 'A passkey is of another record of the sync password.';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_vault_slots() from public, anon, authenticated;

drop trigger if exists guard_vault_slots on public.user_vault_recovery;
create trigger guard_vault_slots
before insert or update of slots on public.user_vault_recovery
for each row execute function public.guard_vault_slots();

-- The rules of the two tables stay in force (security invoker): a person reaches their own rows only, and with an authenticator app set up the slots ask for its code (aal2).
create or replace function public.replace_sync_vault(
  p_from_vault jsonb,
  p_from_sensitive jsonb,
  p_from_slots jsonb,
  p_vault jsonb,
  p_sensitive jsonb,
  p_slots jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  person constant uuid := (select auth.uid());
  held public.user_workspaces%rowtype;
  held_slots jsonb;
begin
  if person is null then
    raise exception 'session_required' using errcode = 'PT401';
  end if;
  if coalesce(p_vault ->> 'id', '') = '' or coalesce(p_vault ->> 'keyId', '') = '' or jsonb_typeof(p_slots) is distinct from 'array' then
    raise exception 'invalid_sync_vault' using errcode = 'PT400';
  end if;

  select * into held from public.user_workspaces where user_id = person for update;
  if not found or held.vault_record is distinct from p_from_vault or held.sensitive_config is distinct from p_from_sensitive then
    raise exception 'sync_vault_changed' using errcode = 'PT409';
  end if;

  select slots into held_slots from public.user_vault_recovery where user_id = person;
  if coalesce(held_slots, '[]'::jsonb) is distinct from p_from_slots then
    raise exception 'sync_vault_changed' using errcode = 'PT409';
  end if;
  update public.user_workspaces
  set vault_record = p_vault, sensitive_config = p_sensitive
  where user_id = person
  returning * into held;

  -- (After the record: the slots are looked at against it.)
  if p_slots is distinct from p_from_slots then
    update public.user_vault_recovery set slots = p_slots, updated_at = now() where user_id = person and slots = p_from_slots;
    if not found then
      raise exception 'recovery_not_saved' using errcode = 'PT403';
    end if;
  end if;

  return jsonb_build_object(
    'vault_record_updated_at', held.vault_record_updated_at,
    'sensitive_config_updated_at', held.sensitive_config_updated_at,
    'updated_at', held.updated_at
  );
end;
$$;

revoke all on function public.replace_sync_vault(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.replace_sync_vault(jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;
