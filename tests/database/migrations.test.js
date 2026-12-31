import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { callWith, createDatabase } from '../helpers/database/supabase-database.js';

// The SQL of supabase/migrations/ run for real (PGlite, with the roles and the auth and storage parts of Supabase stood in for): who can read what, who
// can write, what the functions refuse, and what the server's own functions do. A person reads their own rows; writes go through functions that
// check the person; the server's functions are for the service role only.

let database;
let ada;
let bob;
let A;
let B;
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const conversationRow = (overrides = {}) => ({ id: id(), title: 'A chat', model: 'm', provider: 'p', created_at: now(), ...overrides });
const messageRow = (conversationId, overrides = {}) => ({ id: id(), conversation_id: conversationId, role: 'user', parts: [{ text: 'hi' }], sequence: 0, created_at: now(), ...overrides });
const count = async (client, table) => Number((await client.query(`select count(*)::int as n from public.${table}`))[0].n);

before(async () => {
  database = await createDatabase();
  ada = await database.createUser('ada@example.test');
  bob = await database.createUser('bob@example.test');
  A = database.asUser(ada);
  B = database.asUser(bob);
}, { timeout: 120_000 });
after(() => database?.close());

// ---------- what the tables and functions are, as a whole

test('every table of the public schema has row level security on', async () => {
  const rows = (await database.db.query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity order by 1`)).rows;
  assert.deepEqual(rows.map((row) => row.relname), []);
});

test('no rule lets anyone in but the signed-in person, and every rule is tied to the person\'s own id', async () => {
  const policies = (await database.db.query(`select tablename, policyname, roles, cmd, qual, with_check from pg_policies where schemaname = 'public'`)).rows;
  assert.ok(policies.length > 10);
  for (const policy of policies) {
    assert.deepEqual([...policy.roles], ['authenticated'], `${policy.tablename}/${policy.policyname}`);
    assert.match(`${policy.qual || ''} ${policy.with_check || ''}`, /auth\.uid\(\)/, `${policy.tablename}/${policy.policyname} is tied to the person`);
  }
  const storage = (await database.db.query(`select policyname, roles, qual, with_check from pg_policies where schemaname = 'storage'`)).rows;
  for (const policy of storage) {
    assert.deepEqual([...policy.roles], ['authenticated'], policy.policyname);
    assert.match(`${policy.qual || ''} ${policy.with_check || ''}`, /auth\.uid\(\)/, policy.policyname);
  }
});

test('the table of the old memory summaries is gone, and the notes of the new memory are there', async () => {
  const tables = (await database.db.query(`select tablename from pg_tables where schemaname = 'public'`)).rows.map((row) => row.tablename);
  assert.equal(tables.includes('workspace_memory_summary_records'), false);
  assert.equal(tables.includes('workspace_memory_records'), true);
});

test('the functions the page may call are exactly the ones named here, and nothing that acts for the server can be called by a person', async () => {
  const rows = (await database.db.query(`select p.proname, p.prosecdef, p.proconfig, p.prorettype::regtype::text as returns, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authenticated, has_function_privilege('service_role', p.oid, 'execute') as service from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`)).rows;
  const securityDefiners = rows.filter((row) => row.prosecdef);
  // The two functions that anyone with a link may call (read a share, report it): they give or take only what a share that is active allows.
  // (And get_project_invite: the page of an invitation shows the name of the project and who invited before the person signs in.)
  const forAnyone = new Set(['get_shared_conversation', 'report_shared_conversation', 'get_project_invite']);
  for (const row of securityDefiners) {
    assert.ok((row.proconfig || []).some((entry) => /^search_path=/.test(entry)), `${row.proname} fixes its search_path`);
    assert.equal(row.anon, forAnyone.has(row.proname), `${row.proname} is ${forAnyone.has(row.proname) ? 'for anyone with a link' : 'not for anyone signed out'}`);
  }
  const forPeople = securityDefiners.filter((row) => row.authenticated).map((row) => row.proname).sort();
  assert.deepEqual(forPeople, ['accept_project_invite', 'account_has_password', 'admin_delete_share', 'admin_dismiss_share_reports', 'admin_get_shared_conversation', 'admin_list_share_reports', 'admin_remove_share', 'admin_restore_share', 'admin_set_share_status', 'can_hear_project', 'close_project_link', 'create_project_link', 'fetch_workspace_changes', 'fetch_workspace_delta', 'get_project_invite', 'get_project_links', 'get_shared_conversation', 'is_service_admin', 'leave_project', 'list_my_conversation_shares', 'list_my_project_exits', 'list_my_sessions', 'list_my_shared_projects', 'list_project_invites', 'list_project_members', 'list_shared_with_me', 'move_conversation_out_of_project', 'permanently_delete_workspace_conversations', 'permanently_delete_workspace_folder', 'project_share_preview', 'read_project_memory', 'refresh_project_link', 'remove_project_member', 'report_shared_conversation', 'revoke_conversation_share', 'revoke_my_session', 'revoke_project_invite', 'save_workspace_rows', 'set_project_member_role', 'share_project', 'shares_project_with', 'update_shared_project', 'upsert_workspace_conversations', 'upsert_workspace_folders', 'upsert_workspace_messages', 'user_has_verified_totp', 'workspace_sync_summary', 'write_project_memory']);
  // (The functions of triggers cannot be called by hand, and workspace_safe_timestamptz is the helper of the functions above.)
  const forTheServer = securityDefiners.filter((row) => row.service && !row.authenticated && row.returns !== 'trigger').map((row) => row.proname).sort();
  assert.deepEqual(forTheServer, ['orphan_shared_assets', 'orphan_skill_bundles', 'orphan_user_assets', 'orphan_user_avatars', 'orphan_user_derived', 'project_person_name', 'project_person_photo', 'project_role', 'server_claim_scheduled_tasks', 'server_claim_space_jobs', 'server_claim_stale_runs', 'server_close_schedule_conversation', 'server_collect_project_copy', 'server_conversation_title_state', 'server_create_conversation_share', 'server_create_project_email_invite', 'server_create_schedule_conversation', 'server_drop_conversation_share', 'server_drop_stale_building_shares', 'server_finish_conversation_share', 'server_get_conversation_share', 'server_project_asset_allowed', 'server_project_memory_access', 'server_read_conversation_for_share', 'server_read_history', 'server_read_project_for_member', 'server_read_project_history', 'server_requeue_removed_shares', 'server_requeue_restored_shares', 'server_requeue_share_reports', 'server_revoke_project_invite', 'server_schedule_conversation', 'server_set_conversation_title', 'server_space_account', 'server_space_answers', 'server_space_append', 'server_space_chat', 'server_space_chats', 'server_space_files', 'server_space_folders', 'server_space_nouras', 'server_space_projects', 'server_space_put', 'server_space_replies', 'server_space_settings', 'server_start_run', 'server_store_project_copy', 'server_take_removed_shares_to_mail', 'server_take_restored_shares_to_mail', 'server_take_share_reports_to_mail', 'server_upsert_workspace_message', 'user_asset_usage', 'workspace_safe_timestamptz']);
});

// ---------- one person never sees or changes another's

test('a person reads their own workspace and nobody else\'s; signed out reads nothing', async () => {
  const folder = id();
  await callWith(A, 'upsert_workspace_folders', [{ id: folder, name: 'Work', updated_at: now() }]);
  const conversation = conversationRow({ folder_id: folder });
  await callWith(A, 'upsert_workspace_conversations', [conversation]);
  await callWith(A, 'upsert_workspace_messages', [messageRow(conversation.id)]);

  for (const table of ['workspace_folders', 'workspace_conversations', 'workspace_messages']) {
    assert.equal(await count(A, table), 1, `Ada reads her ${table}`);
    assert.equal(await count(B, table), 0, `Bob reads none of Ada's ${table}`);
    assert.match((await database.anon.error(`select count(*) from public.${table}`))?.message || 'it worked', /permission denied/, `signed out reads no ${table}`);
  }
});

test('nobody writes the workspace tables directly: only the functions do', async () => {
  const conversation = conversationRow();
  await callWith(A, 'upsert_workspace_conversations', [conversation]);
  const cases = [
    `insert into public.workspace_conversations (id, user_id, title, model, provider, created_at) values (gen_random_uuid(), '${ada}', 'x', 'm', 'p', now())`,
    `update public.workspace_conversations set title = 'changed' where id = '${conversation.id}'`,
    `delete from public.workspace_conversations where id = '${conversation.id}'`,
    `insert into public.workspace_messages (id, user_id, conversation_id, role, sequence, created_at) values (gen_random_uuid(), '${ada}', '${conversation.id}', 'user', 0, now())`,
    `delete from public.workspace_tombstones`
  ];
  for (const client of [A, B, database.anon]) {
    for (const sql of cases) assert.match((await client.error(sql))?.message || 'it worked', /permission denied/, `${client.role}: ${sql.slice(0, 60)}`);
  }
  assert.equal((await A.query(`select title from public.workspace_conversations where id = '${conversation.id}'`))[0].title, 'A chat');
});

test('the functions work for the signed-in person only, and a person cannot reach into another\'s conversation or message', async () => {
  const conversation = conversationRow();
  const message = messageRow(conversation.id);
  await callWith(A, 'upsert_workspace_conversations', [conversation]);
  await callWith(A, 'upsert_workspace_messages', [message]);

  assert.match((await database.anon.error('select public.upsert_workspace_conversations($1::jsonb)', ['[]']))?.message || '', /permission denied/);
  assert.match((await database.anon.error('select public.fetch_workspace_delta(0, 10)'))?.message || '', /permission denied/);

  assert.match((await callWith(B, 'upsert_workspace_messages', [messageRow(conversation.id)]).catch((error) => error)).message, /conversation not found/i, 'a message into the conversation of someone else');
  assert.match((await callWith(B, 'upsert_workspace_messages', [{ ...message, conversation_id: conversationRow().id }]).catch((error) => error)).message, /not found|another user/i, 'a message with the id of someone else\'s');
  assert.match((await callWith(B, 'upsert_workspace_conversations', [{ ...conversation, title: 'taken over' }]).catch((error) => error)).message, /another user|belongs/i, 'a conversation with the id of someone else\'s');
  assert.equal((await A.query(`select title from public.workspace_conversations where id = '${conversation.id}'`))[0].title, conversation.title);
});

test('the changes since a mark are the person\'s own only, in order, and ask nothing of anyone signed out', async () => {
  const delta = await A.query('select public.fetch_workspace_delta(0, 1000) as delta');
  const text = JSON.stringify(delta[0].delta);
  assert.ok(text.includes('A chat'));
  const bobs = JSON.stringify((await B.query('select public.fetch_workspace_delta(0, 1000) as delta'))[0].delta);
  assert.equal(bobs.includes('A chat'), false);
  assert.equal(bobs.includes(ada), false);
});

test('deleting is the person\'s own: another person\'s id is ignored, a deleted conversation cannot be written to again, and a tombstone is left', async () => {
  const conversation = conversationRow();
  await callWith(A, 'upsert_workspace_conversations', [conversation]);
  assert.match((await B.error('select public.permanently_delete_workspace_conversations($1::uuid[])', [[conversation.id]]))?.message || 'it worked', /belongs to another user/);
  assert.equal(Number((await A.query(`select count(*)::int as n from public.workspace_conversations where id = '${conversation.id}'`))[0].n), 1, 'Bob could not delete it');
  assert.equal(await count(B, 'workspace_tombstones'), 0, 'and left no tombstone of his own either, for something that is not his');

  await A.query('select public.permanently_delete_workspace_conversations($1::uuid[])', [[conversation.id]]);
  assert.equal(Number((await A.query(`select count(*)::int as n from public.workspace_conversations where id = '${conversation.id}'`))[0].n), 0);
  assert.equal(Number((await A.query(`select count(*)::int as n from public.workspace_tombstones where entity_id = '${conversation.id}'`))[0].n), 1);
  assert.match((await callWith(A, 'upsert_workspace_messages', [messageRow(conversation.id)]).catch((error) => error)).message, /deleted/i);
  assert.match((await callWith(A, 'upsert_workspace_conversations', [conversation]).catch((error) => error)).message, /deleted/i, 'it cannot come back');
});

test('the tables only the server reads (credentials, connections, clients) answer nobody signed in, and a person cannot add to them', async () => {
  await database.db.exec(`insert into public.user_credentials (user_id, name, envelope, key_version) values ('${ada}', 'COOKIE', 'sealed', 1)`);
  for (const table of ['user_credentials', 'user_mcp_connections', 'mcp_oauth_clients']) {
    assert.equal(await count(A, table).catch(() => 0), 0, `${table} is not readable by a person`);
    assert.equal(await count(database.anon, table).catch(() => 0), 0);
  }
  assert.ok((await database.service.query('select count(*)::int as n from public.user_credentials'))[0].n >= 1, 'the server reads it');
  assert.match((await A.error(`insert into public.user_credentials (user_id, name, envelope, key_version) values ('${ada}', 'OTHER', 'y', 1)`))?.message || 'it worked', /permission denied|row-level security/);
});

test('a person reads their own server runs and not another\'s', async () => {
  const conversation = conversationRow();
  await callWith(A, 'upsert_workspace_conversations', [conversation]);
  const run = (await database.service.query('select public.server_start_run($1, $2, $3, $4::jsonb, $5, $6::smallint, $7, $8) as id', [ada, conversation.id, id(), '{}', 'sealed', 1, new Date(Date.now() + 3600_000).toISOString(), 5]))[0].id;
  assert.ok(run);
  assert.equal(await count(A, 'server_runs'), 1);
  assert.equal(await count(B, 'server_runs'), 0);
  assert.match((await A.error('select public.server_start_run($1, $2, $3, $4::jsonb, $5, $6::smallint, $7, $8)', [ada, conversation.id, id(), '{}', 'x', 1, now(), 5]))?.message || '', /permission denied/, 'starting a run is for the server');
});

test('the tables a person writes directly are theirs alone: they add and change their own rows and cannot see, change, remove or add for another person', async () => {
  const seeds = {
    user_workspaces: (user) => `insert into public.user_workspaces (user_id) values ('${user}')`,
    user_vault_recovery: (user) => `insert into public.user_vault_recovery (user_id, slots) values ('${user}', '[]')`,
    sync_profiles: (user) => `insert into public.sync_profiles (user_id) values ('${user}')`,
    workspace_memories: (user) => `insert into public.workspace_memories (id, user_id, content) values (gen_random_uuid(), '${user}', 'likes tea')`,
    user_skills: (user) => `insert into public.user_skills (user_id, name, description, body) values ('${user}', 'skill', 'd', 'b')`
  };
  for (const [table, seed] of Object.entries(seeds)) {
    assert.equal(await A.error(seed(ada)), null, `${table}: a person adds their own`);
    assert.match((await A.error(seed(bob)))?.message || 'it worked', /row-level security/, `${table}: not for another person`);
    assert.equal(await count(B, table), 0, `${table}: another person sees none of it`);
    const changed = await B.query(`with u as (update public.${table} set user_id = user_id where user_id = '${ada}' returning 1) select count(*)::int as n from u`);
    assert.equal(changed[0].n, 0, `${table}: another person changes none of it`);
    const removed = await B.query(`with d as (delete from public.${table} where user_id = '${ada}' returning 1) select count(*)::int as n from d`);
    assert.equal(removed[0].n, 0, `${table}: another person removes none of it`);
    assert.equal(await count(A, table), 1, `${table}: and it is all still there`);
    assert.match((await database.anon.error(`select count(*) from public.${table}`))?.message || 'it worked', /permission denied/, `${table}: signed out reads nothing`);
  }
  // A person cannot give a row they own to someone else.
  assert.match((await A.error(`update public.workspace_memories set user_id = '${bob}' where user_id = '${ada}'`))?.message || 'it worked', /row-level security/);
});

// ---------- the server's functions

test('starting a run: the conversation must be the person\'s and alive, and the number of runs a person has at once is held', async () => {
  const carol = await database.createUser();
  const C = database.asUser(carol);
  const conversation = conversationRow();
  await callWith(C, 'upsert_workspace_conversations', [conversation]);
  const start = (user, conversationId, max = 2) => database.service.query('select public.server_start_run($1, $2, $3, $4::jsonb, $5, $6::smallint, $7, $8) as id', [user, conversationId, id(), '{}', 'sealed', 1, new Date(Date.now() + 3600_000).toISOString(), max]);
  await assert.rejects(start(bob, conversation.id), /conversation_not_found/, 'not his conversation');
  await start(carol, conversation.id);
  await start(carol, conversation.id);
  await assert.rejects(start(carol, conversation.id), /too_many_runs/);
  await C.query('select public.permanently_delete_workspace_conversations($1::uuid[])', [[conversation.id]]);
  await assert.rejects(start(carol, conversation.id, 10), /conversation_not_found/, 'a deleted conversation');
});

test('the server writes a message: the next place counts only the messages that are still there, a message that was cut away is moved out of the way, and an answer that is done is not turned back into a draft', async () => {
  const dave = await database.createUser();
  const D = database.asUser(dave);
  const conversation = conversationRow();
  await callWith(D, 'upsert_workspace_conversations', [conversation]);
  const first = messageRow(conversation.id, { sequence: 0 });
  const second = messageRow(conversation.id, { sequence: 1, role: 'model' });
  await callWith(D, 'upsert_workspace_messages', [first, second]);
  // The person cuts the second away: it stays as a deleted row at its place.
  await callWith(D, 'upsert_workspace_messages', [{ ...second, deleted_at: now() }]);

  const serverMessage = id();
  await database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [dave, JSON.stringify({ id: serverMessage, conversation_id: conversation.id, role: 'model', parts: [{ text: 'check' }], status: 'streaming', created_at: now() })]);
  const placed = (await database.service.query('select sequence, status from public.workspace_messages where id = $1', [serverMessage]))[0];
  assert.equal(Number(placed.sequence), 1, 'the place of the first message that is still there + 1, not after the cut-away one');
  const places = (await database.service.query('select id, sequence, deleted_at is not null as deleted from public.workspace_messages where conversation_id = $1 order by deleted desc', [conversation.id]));
  const movedAway = places.find((row) => row.id === second.id);
  assert.ok(Number(movedAway.sequence) < 0, 'the cut-away message was moved out of the place');
  assert.equal(movedAway.deleted, true);

  await database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [dave, JSON.stringify({ id: serverMessage, conversation_id: conversation.id, role: 'model', parts: [{ text: 'done' }], status: 'complete' })]);
  await database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [dave, JSON.stringify({ id: serverMessage, conversation_id: conversation.id, role: 'model', parts: [{ text: 'late draft' }], status: 'streaming' })]);
  const final = (await database.service.query('select parts, status from public.workspace_messages where id = $1', [serverMessage]))[0];
  assert.equal(final.status, 'complete', 'a late draft does not undo the finished answer');
  assert.equal(final.parts[0].text, 'done');
});

test('the server names a conversation only where the title is still the placeholder, and not for people to call', async () => {
  const erin = await database.createUser();
  const frank = await database.createUser();
  const E = database.asUser(erin);
  const conversation = conversationRow({ title: 'New chat' });
  await callWith(E, 'upsert_workspace_conversations', [conversation]);
  const state = async (user, conversationId) => (await database.service.query('select public.server_conversation_title_state($1, $2) as state', [user, conversationId]))[0].state;
  const setTitle = async (user, conversationId, placeholder, title) => (await database.service.query('select public.server_set_conversation_title($1, $2, $3, $4) as written', [user, conversationId, placeholder, title]))[0].written;

  assert.deepEqual(await state(erin, conversation.id), { title: 'New chat', renamed: false, deleted: false });
  assert.equal(await state(frank, conversation.id), null, 'another person\'s conversation is not seen');
  assert.equal(await setTitle(frank, conversation.id, 'New chat', 'Stolen'), false, 'another person cannot name it');
  assert.equal(await setTitle(erin, conversation.id, 'Some other name', 'Wrong'), false, 'a title that is not the placeholder is left alone');
  assert.equal(await setTitle(erin, conversation.id, 'New chat', 'Cats and where they sleep'), true);
  assert.equal((await state(erin, conversation.id)).title, 'Cats and where they sleep');
  assert.equal(await setTitle(erin, conversation.id, 'New chat', 'Again'), false, 'it is named once');
  await assert.rejects(() => setTitle(erin, conversation.id, 'Cats and where they sleep', '   '), /title/i);

  // A conversation the person renamed, or deleted, is never named.
  const renamed = conversationRow({ title: 'New chat', metadata: { isRenamed: true } });
  const removed = conversationRow({ title: 'New chat' });
  await callWith(E, 'upsert_workspace_conversations', [renamed, removed]);
  await callWith(E, 'upsert_workspace_conversations', [{ ...removed, deleted_at: now() }]);
  assert.equal(await setTitle(erin, renamed.id, 'New chat', 'No'), false);
  assert.equal(await setTitle(erin, removed.id, 'New chat', 'No'), false);

  // The change reaches the other pages like any change of the row.
  const fresh = conversationRow({ title: 'New chat' });
  await callWith(E, 'upsert_workspace_conversations', [fresh]);
  const seqBefore = (await database.service.query('select sync_seq from public.workspace_conversations where id = $1', [fresh.id]))[0].sync_seq;
  await setTitle(erin, fresh.id, 'New chat', 'Named');
  const seqAfter = (await database.service.query('select sync_seq from public.workspace_conversations where id = $1', [fresh.id]))[0].sync_seq;
  assert.ok(Number(seqAfter) > Number(seqBefore), 'the row moved on in the sync sequence');

  // Not for people.
  await assert.rejects(() => E.query('select public.server_set_conversation_title($1, $2, $3, $4)', [erin, conversation.id, 'x', 'y']), /permission denied/i);
  await assert.rejects(() => E.query('select public.server_conversation_title_state($1, $2)', [erin, conversation.id]), /permission denied/i);
});

test('the server never writes into another person\'s conversation, a deleted conversation, or a message of someone else\'s; and it is not for people to call', async () => {
  const erin = await database.createUser();
  const E = database.asUser(erin);
  const conversation = conversationRow();
  await callWith(E, 'upsert_workspace_conversations', [conversation]);
  const write = (user, row) => database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [user, JSON.stringify(row)]);
  const mine = { id: id(), conversation_id: conversation.id, role: 'model', parts: [], status: 'complete' };
  await assert.rejects(write(bob, mine), /conversation not found/i);
  await write(erin, mine);
  await assert.rejects(write(bob, { ...mine, conversation_id: id() }), /not found|another user/i);
  await assert.rejects(write(bob, { ...mine }), /conversation not found|another user/i);
  assert.match((await E.error('select public.server_upsert_workspace_message($1, $2::jsonb)', [erin, JSON.stringify(mine)]))?.message || '', /permission denied/);
  assert.match((await database.anon.error('select public.server_upsert_workspace_message($1, $2::jsonb)', [erin, JSON.stringify(mine)]))?.message || '', /permission denied/);
});

// ---------- the files of a person

test('a person\'s files are in a folder named by their id: they read, add and remove their own and nothing of another person\'s', async () => {
  await database.db.exec(`insert into storage.objects (bucket_id, name, owner) values ('user-assets', '${ada}/a.png', '${ada}'), ('user-assets', '${bob}/b.png', '${bob}'), ('user-skill-bundles', '${ada}/skill/bundle.zip', '${ada}')`);
  const names = async (client) => (await client.query(`select name from storage.objects order by name`)).map((row) => row.name);
  assert.deepEqual(await names(A), [`${ada}/a.png`, `${ada}/skill/bundle.zip`].sort());
  assert.deepEqual(await names(B), [`${bob}/b.png`]);
  assert.deepEqual(await names(database.anon), []);

  const insert = (client, bucket, name) => client.error(`insert into storage.objects (bucket_id, name, owner) values ('${bucket}', '${name}', null)`);
  assert.equal(await insert(A, 'user-assets', `${ada}/new.png`), null, 'her own folder');
  assert.match((await insert(A, 'user-assets', `${bob}/planted.png`))?.message || 'it worked', /row-level security/, 'not in his folder');
  assert.match((await insert(A, 'user-assets', `${ada}/../${bob}/planted.png`))?.message || 'it worked', /row-level security/, 'not by climbing out of hers');
  assert.match((await insert(A, 'user-assets', `${ada}//x.png`))?.message || 'it worked', /row-level security/, 'an empty part of a name');
  assert.match((await insert(A, 'some-other-bucket', `${ada}/x.png`))?.message || 'it worked', /row-level security/, 'only the buckets that are hers to use');
  const removed = await A.query(`with d as (delete from storage.objects where name = '${bob}/b.png' returning 1) select count(*)::int as n from d`);
  assert.equal(removed[0].n, 0, 'she cannot remove his');
});

// ---------- two at once in one chat (20261226200000_messages_written_at_once.sql)

test('messages that moved in their chat are sent in one go; a place that somebody else holds is refused; and the conversation is told of them', async () => {
  const conversation = conversationRow();
  await callWith(A, 'upsert_workspace_conversations', [conversation]);
  const [one, two, three] = [0, 1, 2].map((sequence) => messageRow(conversation.id, { sequence, parts: [{ text: String(sequence) }] }));
  await callWith(A, 'upsert_workspace_messages', [one, two]);
  const before = (await A.query('select sync_seq from public.workspace_conversations where id = $1', [conversation.id]))[0].sync_seq;
  await callWith(A, 'upsert_workspace_messages', [{ ...three, sequence: 1 }, { ...two, sequence: 2 }]);
  const placed = await A.query('select id, sequence::int as sequence from public.workspace_messages where conversation_id = $1 order by sequence', [conversation.id]);
  assert.deepEqual(placed.map((row) => [row.id, row.sequence]), [[one.id, 0], [three.id, 1], [two.id, 2]]);
  assert.ok(Number((await A.query('select sync_seq from public.workspace_conversations where id = $1', [conversation.id]))[0].sync_seq) > Number(before), 'the other devices hear of it');
  const refused = await callWith(A, 'upsert_workspace_messages', [messageRow(conversation.id, { sequence: 2 })]).catch((error) => error);
  assert.equal(refused.code, '23505');
  assert.match(refused.message, /sequence/);
});

test('a reply of the server goes behind a message somebody else wrote at its place, and takes the place of one that an edit cut away', async () => {
  const conversation = conversationRow();
  await callWith(A, 'upsert_workspace_conversations', [conversation]);
  const question = messageRow(conversation.id, { sequence: 0 });
  const task = messageRow(conversation.id, { sequence: 1, role: 'model', parts: [{ text: 'the news' }] });
  await callWith(A, 'upsert_workspace_messages', [question, task]);
  const write = (row) => database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [ada, JSON.stringify({ conversation_id: conversation.id, role: 'model', status: 'complete', created_at: now(), ...row })]);
  const places = async () => (await A.query('select id, sequence::int as sequence from public.workspace_messages where conversation_id = $1 and deleted_at is null order by sequence', [conversation.id])).map((row) => [row.id, row.sequence]);
  await callWith(A, 'upsert_workspace_messages', [messageRow(conversation.id, { sequence: 2, deleted_at: now() })]);
  const reply = id();
  await write({ id: reply, sequence: 1, parts: [{ text: 'an answer' }] });
  assert.deepEqual(await places(), [[question.id, 0], [task.id, 1], [reply, 2]]);
  // The question was edited: the page says when, and what stood there before is out of the way.
  await callWith(A, 'upsert_workspace_conversations', [{ ...conversation, metadata: { messagesCutAt: new Date(Date.now() + 1000).toISOString() } }]);
  const again = id();
  await write({ id: again, sequence: 1, parts: [{ text: 'another answer' }] });
  assert.deepEqual(await places(), [[question.id, 0], [again, 1], [reply, 2]]);
});

test('a run that is over keeps nothing of what was asked, however it ended; one that is running keeps it', async () => {
  const erin = await database.createUser();
  const conversation = conversationRow();
  await callWith(database.asUser(erin), 'upsert_workspace_conversations', [conversation]);
  const start = async () => (await database.service.query('select public.server_start_run($1, $2, $3, $4::jsonb, $5, $6::smallint, $7, $8) as id', [erin, conversation.id, id(), '{}', 'sealed', 1, new Date(Date.now() + 3600_000).toISOString(), 10]))[0].id;
  const write = (run) => database.service.query('update public.server_runs set spec = $2::jsonb where id = $1', [run, '{"request":{"history":[]}}']);
  const kept = async (run) => (await database.service.query('select spec is not null as kept from public.server_runs where id = $1', [run]))[0].kept;
  for (const status of ['done', 'failed', 'stopped']) {
    const run = await start();
    await write(run);
    assert.equal(await kept(run), true, 'kept while it may still be made');
    await database.service.query('update public.server_runs set status = $2 where id = $1', [run, status]);
    assert.equal(await kept(run), false, status);
    // (The request is written while the model is already asked: it may arrive after the end.)
    await write(run);
    assert.equal(await kept(run), false, `${status}, written late`);
  }
  const lost = await start();
  await write(lost);
  await database.service.query("update public.server_runs set heartbeat_at = now() - interval '1 hour', attempts = 99 where id = $1", [lost]);
  await database.service.query('select * from public.server_claim_stale_runs(60, 3, 10)');
  assert.equal(await kept(lost), false, 'given up by the database itself');
});
