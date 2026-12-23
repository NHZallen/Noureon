-- How long the browser agent keeps a login nobody uses (docs/superpowers/specs/2026-11-16-browser-agent-design.md, §8.1; Linear NOU-242).
--
-- Allen, 2026-12-23: a login is kept until the person logs out or deletes it; whoever wants an end date chooses one (a month, three months, six months, a year). The choice is kept here, not only in
-- the settings of the page, because the server has to act on it when the person does not come back. No row, or an empty value, is "keep it".
-- Nothing here is reached by a person directly: the page asks the server's routes.

create table if not exists public.browser_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  login_keep_days smallint check (login_keep_days in (30, 90, 180, 365)),
  updated_at timestamptz not null default now()
);

alter table public.browser_settings enable row level security;
revoke all on table public.browser_settings from anon, authenticated;
grant select, insert, update, delete on table public.browser_settings to service_role;

comment on table public.browser_settings is 'Choices of a person for the browser agent the server acts on (server/browser-profile-store.js). Service role only.';
