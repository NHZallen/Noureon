-- The copies of files that go along with a shared conversation count in the 500 MB of whoever shared it too, as those of a shared space do (Allen, 2027-01-01;
-- docs/superpowers/specs/2026-10-31-conversation-share-design.md, §3.3). A share whose conversation is gone, or that was taken back, gives the room back at once: its files wait for the clean-up
-- (`orphan_shared_assets`, whose states these are) and count for nobody.
create or replace function public.user_asset_usage(p_user_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public, storage, pg_temp
as $$
  select (
    select coalesce(sum((o.metadata->>'size')::bigint), 0)
    from storage.objects o
    where o.bucket_id = 'user-assets'
      and (storage.foldername(o.name))[1] = p_user_id::text
  )::bigint + (
    select coalesce(sum((o.metadata->>'size')::bigint), 0)
    from storage.objects o
    where o.bucket_id = 'shared-assets'
      and (storage.foldername(o.name))[1] in (
        select s.share_id::text from public.space_shares s where s.user_id = p_user_id
        union all
        select c.id::text from public.conversation_shares c where c.owner_id = p_user_id and c.status in ('active', 'building', 'suspended', 'removed')
      )
  )::bigint;
$$;
revoke all on function public.user_asset_usage(uuid) from public, anon, authenticated;
grant execute on function public.user_asset_usage(uuid) to service_role;
