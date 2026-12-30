// A Postgres in memory (PGlite) with the parts of Supabase the migrations lean on, and then every file of supabase/migrations/ applied in order.
// What is stood in for: the roles (anon, authenticated, service_role), auth.users and auth.uid() (which reads the person from the setting a request
// carries, as Supabase does), the storage tables and the default grants Supabase gives the tables and functions of the public schema.
// Everything else is the real SQL, so the policies, the grants and the functions are what the project has.

import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

export const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url);

export const SUPABASE_STAND_IN = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role authenticator noinherit login;
create schema auth;
create schema storage;
create schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, is_anonymous boolean not null default false, created_at timestamptz not null default now(), raw_user_meta_data jsonb not null default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
-- The claims of the token of a request (as Supabase has them: aal is aal1 after a sign-in and aal2 once the code of the authenticator app was confirmed), and the factors of the sign-in service (the role of a person cannot read them).
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
-- The devices that are signed in (one row for each), as the sign-in service keeps them: the browser's text and the address, and session_id in the claims of a token tells which one a request is.
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, created_at timestamptz not null default now(), updated_at timestamptz, not_after timestamptz, refreshed_at timestamp, user_agent text, ip inet);
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, factor_type text not null, status text not null default 'unverified');
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now(), updated_at timestamptz default now(), metadata jsonb);
alter table storage.objects enable row level security;
-- As Supabase's: the folders of a name, without its last part (the file).
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
create publication supabase_realtime;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant all on all tables in schema storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

// PGlite does not carry pgvector, so a migration that uses it is run with the vector column as plain text and the extension line taken out (the tables, the rules and the grants are
// what the tests look at). The distance function is not run here; Supabase has the real extension.
export function withoutPgvector(sql) {
  if (!/create extension if not exists vector|extensions\.vector/i.test(sql)) return sql;
  return `set check_function_bodies = off;\n${sql.replace(/create extension if not exists vector[^;]*;/i, '').replaceAll('extensions.vector(768)', 'text').replaceAll('extensions.vector', 'text')}`;
}

const SERVER_KEPT_OUT = ['project_live_marks', 'sync_profiles', 'user_vault_recovery', 'user_workspaces', 'workspace_assets', 'workspace_astras', 'workspace_conversations', 'workspace_folders', 'workspace_memories', 'workspace_messages', 'workspace_tombstones'];

const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

/** A database with all the migrations applied. `files` says which ones (all by default). `strict`: the server is kept out of the tables it is kept out of in the real projects (for a test that runs the server). */
export async function createDatabase({ upTo = null, strict = false } = {}) {
  const db = new PGlite();
  await db.exec(SUPABASE_STAND_IN);
  const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort().filter((name) => !upTo || name <= upTo);
  for (const file of files) {
    try {
      await db.exec(withoutPgvector(readFileSync(new URL(file, MIGRATIONS), 'utf8')));
    } catch (error) {
      throw new Error(`${file}: ${error.message}`);
    }
  }
  // As the real projects are (looked up on 2026-12-27): the server may not touch these tables itself, only through the functions of the database. Without this a direct read works here and fails there.
  if (strict) await db.exec(SERVER_KEPT_OUT.map((table) => `do $$ begin if to_regclass('public.${table}') is not null then execute 'revoke all on table public.${table} from service_role'; end if; end $$;`).join('\n'));

  /** The database as one role sees it: a request of that role (with that person for `authenticated`), one transaction for each call. */
  const as = (role, userId = null, headers = null, claims = null) => ({
    role,
    userId,
    async query(sql, params = []) {
      return db.transaction(async (tx) => {
        await tx.exec(`set local role ${role}`);
        await tx.exec(`select set_config('request.jwt.claim.sub', ${quote(userId || '')}, true), set_config('request.jwt.claim.role', ${quote(role)}, true)`);
        // The headers of the request (the gateway of the project puts the address of the caller in them).
        if (headers) await tx.exec(`select set_config('request.headers', ${quote(JSON.stringify(headers))}, true)`);
        // The claims of the token (`aal`...): a request carries them next to the person.
        if (claims) await tx.exec(`select set_config('request.jwt.claims', ${quote(JSON.stringify({ sub: userId || undefined, role, ...claims }))}, true)`);
        return (await tx.query(sql, params)).rows;
      });
    },
    // The same, for a call that must fail: the error is returned (null when it did not fail).
    async error(sql, params = []) {
      try { await this.query(sql, params); return null; } catch (error) { return error; }
    }
  });

  const database = {
    db,
    as,
    anon: as('anon'),
    /** A request that comes from one network address. */
    anonFrom: (address) => as('anon', null, { 'x-forwarded-for': address }),
    service: as('service_role'),
    asUser: (userId, claims = null) => as('authenticated', userId, null, claims),
    /** A person of the sign-in service. */
    async createUser(email = `${crypto.randomUUID()}@example.test`) {
      const { rows } = await db.query('insert into auth.users (email) values ($1) returning id', [email]);
      return rows[0].id;
    },
    close: () => db.close()
  };
  return database;
}

/** Calls an RPC the way the page does, with the rows as JSON. */
export const callWith = (client, name, rows) => client.query(`select public.${name}($1::jsonb)`, [JSON.stringify(rows)]);
