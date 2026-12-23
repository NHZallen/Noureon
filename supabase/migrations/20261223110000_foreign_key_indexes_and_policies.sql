-- What the performance advisor of Supabase lists (docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, P6): an index for each foreign key that had none (deleting a chat, a project or an account
-- looked through whole tables), and the three policies of the vault recovery that asked who the person is once for every row.

create index if not exists project_conversation_exits_conversation_idx on public.project_conversation_exits (conversation_id);
create index if not exists project_invites_created_by_idx on public.project_invites (created_by);
create index if not exists project_invites_project_owner_idx on public.project_invites (project_id, owner_id);
create index if not exists project_members_invited_by_idx on public.project_members (invited_by);
create index if not exists project_members_owner_idx on public.project_members (owner_id);
create index if not exists project_members_project_owner_idx on public.project_members (project_id, owner_id);
create index if not exists project_removed_members_member_idx on public.project_removed_members (member_id);
create index if not exists project_removed_members_project_owner_idx on public.project_removed_members (project_id, owner_id);
create index if not exists server_runs_conversation_owner_idx on public.server_runs (conversation_id, user_id);
create index if not exists workspace_conversations_folder_owner_idx on public.workspace_conversations (folder_id, user_id);
create index if not exists workspace_conversations_shared_project_owner_idx on public.workspace_conversations (shared_project_id, shared_project_owner);
create index if not exists workspace_messages_conversation_owner_idx on public.workspace_messages (conversation_id, user_id);
-- The same columns as the unique constraint `workspace_messages_conversation_id_sequence_key`: it only made every write of a message slower.
drop index if exists public.workspace_messages_conversation_sequence_idx;

alter policy "Vault recovery insert needs the authenticator app" on public.user_vault_recovery
  with check ((select auth.uid()) = user_id and (not (select public.user_has_verified_totp()) or ((select auth.jwt()) ->> 'aal') = 'aal2'));
alter policy "Vault recovery update needs the authenticator app" on public.user_vault_recovery
  using ((select auth.uid()) = user_id and (not (select public.user_has_verified_totp()) or ((select auth.jwt()) ->> 'aal') = 'aal2'))
  with check ((select auth.uid()) = user_id and (not (select public.user_has_verified_totp()) or ((select auth.jwt()) ->> 'aal') = 'aal2'));
alter policy "Vault recovery delete needs the authenticator app" on public.user_vault_recovery
  using ((select auth.uid()) = user_id and (not (select public.user_has_verified_totp()) or ((select auth.jwt()) ->> 'aal') = 'aal2'));
