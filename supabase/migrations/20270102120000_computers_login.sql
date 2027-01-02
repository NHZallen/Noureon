-- The browser extension has a sign-in of its own (Linear NOU-299; server/computers/store.js): a computer works for the person from a sign-in made for it, and only as long as the browser stays signed in to the website the
-- way it was then. `login_session` is the session of the website at that moment: signed out and in again there, it is another one, and the extension is signed in again too.

alter table public.computers add column if not exists login_session uuid;

comment on column public.computers.login_session is 'The session of the website (auth.sessions) in which the person signed in to the extension on this computer.';
