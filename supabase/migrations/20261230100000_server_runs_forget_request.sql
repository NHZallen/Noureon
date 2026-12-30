-- A finished run keeps nothing of what was asked. `spec` holds the history, the system instructions and the attached data a reply needs, only while it may still have to be made
-- (or taken up again after a restart): the privacy policy says it is deleted when the reply ends. Until now only image runs cleared it.
--
-- In the database and not only in the server, so that it holds for every way a run ends (also server_claim_stale_runs, and a late write of the request after the end).

create or replace function public.server_runs_forget_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('done', 'failed', 'stopped') then
    new.spec = null;
  end if;
  return new;
end;
$$;

revoke all on function public.server_runs_forget_request() from public, anon, authenticated;

drop trigger if exists server_runs_forget_request on public.server_runs;
create trigger server_runs_forget_request before insert or update on public.server_runs
  for each row execute function public.server_runs_forget_request();

-- The requests of the runs that are over already.
update public.server_runs set spec = null where status in ('done', 'failed', 'stopped') and spec is not null;
