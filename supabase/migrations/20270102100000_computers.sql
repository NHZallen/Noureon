-- The computers a person connected with the browser extension (docs/superpowers/specs/2027-01-02-browser-extension-design.md §4; Linear NOU-299): what it is called, when it was last used, and whether it was cut off.
-- A computer works only after the person pressed "connect" on it; one that was cut off (on the computer itself, or from the settings on any device) needs that again. What is done on it is not written here, and
-- neither is any address or page. Nothing here is reached by a person directly: the page asks the server's routes.

create table if not exists public.computers (
  user_id uuid not null references auth.users (id) on delete cascade,
  device uuid not null,
  name text not null default '' check (char_length(name) <= 80),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  disconnected_at timestamptz,
  primary key (user_id, device)
);

alter table public.computers enable row level security;
revoke all on table public.computers from anon, authenticated;
grant select, insert, update, delete on table public.computers to service_role;

comment on table public.computers is 'The computers a person connected with the browser extension (server/computers/store.js). Service role only.';
