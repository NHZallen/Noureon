-- The copies of files that go along with a shared space (bucket `shared-assets`, the folder `share_id` of `space_shares`) take room as the person's own files do, so they count in the 500 MB of whoever shared
-- them (Allen, 2027-01-01; docs/superpowers/specs/2026-12-27-spaces-design.md, §7). Taking the link back, or deleting the space, gives the room back.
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
      and (storage.foldername(o.name))[1] in (select s.share_id::text from public.space_shares s where s.user_id = p_user_id)
  )::bigint;
$$;
revoke all on function public.user_asset_usage(uuid) from public, anon, authenticated;
grant execute on function public.user_asset_usage(uuid) to service_role;
