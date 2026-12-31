import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { createConversationShadowRepository } from '../../src/app/sync/cloud-sync-v2-repository.js';
import { realPostgres } from '../helpers/database/real-postgres.js';
import { callWith, createDatabase } from '../helpers/database/supabase-database.js';
import { isStoredAsHere } from '../../src/app/sync/cloud-sync-v2-delta.js';
import { clientOf, createDevice } from '../helpers/sync-devices.js';

// An upload that is told what it wrote, and is not told of it again (supabase/migrations/20261231100000_sync_receipts.sql, docs/superpowers/specs/2026-12-30-sync-plan.md §11).

let database;
let ada;
let A;
test.before(async () => { database = await createDatabase(); ada = await database.createUser(); A = database.asUser(ada); });
test.after(async () => { await database.close(); });

const at = '2026-12-31T00:00:00Z';
const chat = (more = {}) => ({ id: randomUUID(), title: 'Old', summary: '', model: 'm', provider: 'p', folder_id: null, metadata: { isRenamed: false }, archived: false, pinned: false, created_at: at, deleted_at: null, ...more });
const message = (chatId, sequence, text = `words ${sequence}`, more = {}) => ({ id: randomUUID(), conversation_id: chatId, role: 'user', parts: [{ text }], metadata: {}, status: 'complete', sequence, created_at: at, deleted_at: null, ...more });
const folder = (more = {}) => ({ id: randomUUID(), name: 'F', color: 'gray', icon: 'default', text_color: 'gray', instructions: '', pinned: false, sources: [], memory_scope: 'default', deleted_at: null, ...more });
const save = async (client, rows) => (await client.query('select public.save_workspace_rows($1::jsonb) as r', [JSON.stringify(rows)]))[0].r;
const changes = async (client, after, known) => (await client.query('select public.fetch_workspace_changes($1, 1000, $2) as c', [after, known]))[0].c;
const delta = async (client, after) => (await client.query('select public.fetch_workspace_delta($1, 1000) as c', [after]))[0].c;

test('a project, a chat and its messages are written in one go, and the answer is what is stored, with the numbers the changes have', async () => {
  const [project, one] = [folder(), chat()];
  one.folder_id = project.id;
  const start = (await delta(A, 0)).next_seq;
  const receipt = await save(A, { folders: [project], conversations: [one], messages: [message(one.id, 0), message(one.id, 1)] });
  assert.deepEqual([receipt.folders.length, receipt.conversations.length, receipt.messages.length], [1, 1, 2]);
  const told = new Map((await delta(A, start)).changes.map((change) => [change.row.id, change]));
  for (const row of [...receipt.folders, ...receipt.conversations]) assert.deepEqual(row, told.get(row.id).row);
  for (const { row, live } of receipt.messages) {
    const { parts, ...rest } = told.get(row.id).row;
    assert.deepEqual([row, live, 'parts' in row], [rest, false, false], 'its words are not sent back');
    assert.ok(parts[0].text);
  }
});

test('all of it or none: when a message is refused, the chat is as it was', async () => {
  const one = chat();
  await save(A, { conversations: [one], messages: [message(one.id, 0)] });
  await assert.rejects(save(A, { conversations: [{ ...one, title: 'New', changed: ['title'] }], messages: [message(one.id, 0, 'another at the same place')] }), (error) => error.code === '23505');
  assert.equal((await A.query(`select title from public.workspace_conversations where id = '${one.id}'`))[0].title, 'Old');
});

test('what another device has in the same row is in the answer; and a chat that only got a message is too', async () => {
  const one = chat();
  await save(A, { conversations: [one] });
  await callWith(A, 'upsert_workspace_conversations', [{ ...one, pinned: true, changed: ['pinned'] }]);
  const renamed = await save(A, { conversations: [{ ...one, title: 'New', changed: ['title'] }] });
  assert.deepEqual([renamed.conversations[0].title, renamed.conversations[0].pinned], ['New', true]);
  const written = await save(A, { messages: [message(one.id, 0)] });
  assert.equal(written.conversations[0].id, one.id);
  assert.ok(written.conversations[0].sync_seq > renamed.conversations[0].sync_seq);
});

test('a reply the server is still writing stays the server\'s, and the answer says so', async () => {
  const one = chat();
  const reply = message(one.id, 0, 'half of the', { role: 'model' });
  await save(A, { conversations: [one], messages: [reply] });
  await database.service.query('select public.server_start_run($1, $2, $3, $4::jsonb, $5, $6::smallint, $7, $8)', [ada, one.id, reply.id, '{}', 'sealed', 1, new Date(Date.now() + 3600_000).toISOString(), 10]);
  const { messages: [kept] } = await save(A, { messages: [{ ...reply, parts: [{ text: 'the page has less' }] }] });
  assert.deepEqual([kept.live, kept.row.parts], [true, [{ text: 'half of the' }]]);
});

test('nobody writes in another account, and nobody without one', async () => {
  const bob = database.asUser(await database.createUser());
  const one = chat();
  await save(A, { conversations: [one] });
  await assert.rejects(save(bob, { conversations: [{ ...one, title: 'Bob\'s' }] }), /belongs to another user/);
  await assert.rejects(save(bob, { messages: [message(one.id, 0)] }), /not found/);
  for (const call of ["select public.save_workspace_rows('{}'::jsonb)", "select public.fetch_workspace_changes(0, 10, '{}'::bigint[])"]) assert.match((await database.anon.error(call))?.message || '', /permission denied/);
  // To name the numbers of somebody else tells nothing: only the own changes are given, with or without their words.
  const bobs = await changes(bob, 0, (await delta(A, 0)).changes.map((change) => change.sync_seq));
  assert.deepEqual(bobs.changes, []);
});

test('of the numbers a page names it is told the number alone, in the order of all; the function of before says all of it as ever', async () => {
  const start = (await delta(A, 0)).next_seq;
  const one = chat();
  const receipt = await save(A, { conversations: [one], messages: [message(one.id, 0)] });
  await callWith(A, 'upsert_workspace_messages', [message(one.id, 1, 'from another device')]);
  const known = [receipt.conversations[0].sync_seq, receipt.messages[0].row.sync_seq];
  const page = await changes(A, start, known);
  assert.deepEqual(page.changes.map(({ collection, row }) => [collection, row && (row.parts?.[0].text ?? row.title)]), [['messages', null], ['messages', 'from another device'], ['conversations', 'Old']], 'the chat was touched again since: that is told');
  const whole = await delta(A, start);
  assert.deepEqual(whole.changes.map(({ sync_seq: sequence }) => sequence), page.changes.map(({ sync_seq: sequence }) => sequence));
  assert.ok(whole.changes.every(({ row }) => row));
  assert.equal(page.next_seq, whole.next_seq);
});

test('the page gets its own change back as the cloud has it, without its words having come twice; a database without the functions is used as before', async () => {
  const calls = [];
  const client = (without = []) => {
    const real = clientOf(database, ada, () => false);
    return { ...real, rpc: async (name, args) => { calls.push(name); return without.includes(name) ? { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${name}` } } : real.rpc(name, args); } };
  };
  const repository = createConversationShadowRepository({ supabase: client(), userId: ada });
  const start = (await repository.fetchWorkspaceDelta(0)).nextSeq;
  const one = chat({ user_id: ada });
  const said = message(one.id, 0, 'long words', { user_id: ada });
  const receipt = await repository.save({ conversations: [one], messages: [said] });
  assert.deepEqual(receipt.messages[0].row.parts, said.parts);
  repository.rememberWritten([{ collection: 'conversations', row: receipt.conversations[0] }, { collection: 'messages', row: receipt.messages[0].row }]);
  const { pages: [mine] } = await repository.fetchWorkspaceDelta(start);
  assert.deepEqual(mine.changes.map((change) => [change.collection, change.own, change.row]), (await delta(A, start)).changes.map((change) => [change.collection, true, change.row]), 'the very rows');
  assert.equal(calls.at(-1), 'fetch_workspace_changes');
  // Once it has read past them they are forgotten: read from before, they come whole.
  await repository.fetchWorkspaceDelta(mine.next_seq);
  assert.equal(calls.at(-1), 'fetch_workspace_delta');
  assert.ok((await repository.fetchWorkspaceDelta(start)).pages[0].changes.every((change) => !change.own && change.row));

  const old = createConversationShadowRepository({ supabase: client(['save_workspace_rows', 'fetch_workspace_changes']), userId: ada });
  assert.equal(await old.save({ conversations: [one] }), null);
  assert.equal(await old.save({ conversations: [one] }), null);
  assert.equal(calls.filter((name) => name === 'save_workspace_rows').length, 2, 'it is asked once');
});

test('more than one call can take goes in several, the chats before their messages', async () => {
  const repository = createConversationShadowRepository({ supabase: clientOf(database, ada, () => false), userId: ada });
  const chats = Array.from({ length: 130 }, () => chat());
  const messages = chats.flatMap((one) => [message(one.id, 0), message(one.id, 1)]);
  const receipt = await repository.save({ conversations: chats, messages });
  assert.deepEqual([receipt.conversations.length, receipt.messages.length], [130, 260]);
  const latest = new Map((await A.query(`select id, sync_seq from public.workspace_conversations`)).map((row) => [row.id, String(row.sync_seq)]));
  for (const row of receipt.conversations) assert.equal(String(row.sync_seq), latest.get(row.id), 'the last number of each');
});

/** A device of a new account, whose requests and the tables it reads are counted. */
async function oneDevice() {
  const userId = await database.createUser();
  let time = Date.parse(at);
  const device = createDevice({ name: 'phone', database, userId, random: () => 0.5, luck: { network: 0, close: 0 }, now: () => (time += 1000) });
  await device.open();
  const say = (id, entry) => device.page.data.replaceConversations(device.page.data.getConversations().map((one) => (one.id === id ? { ...one, messages: [...one.messages, entry] } : one)));
  const id = randomUUID();
  device.page.data.replaceConversations([{ id, title: 'A chat', model: 'm', provider: 'p', createdAt: at, lastUpdatedAt: at, messages: [{ id: randomUUID(), role: 'user', parts: [{ text: 'first' }], createdAt: at }] }, ...device.page.data.getConversations()]);
  await device.page.save();
  await device.page.flush();
  await device.page.retry();
  const asked = async (work) => { device.count.requests = []; await work(); return device.count.requests; };
  return { device, id, say, asked, userId };
}

test('a message is sent in one request and asked for in one, and nothing of it is read back or put together again', async () => {
  const { device, id, say, asked, userId } = await oneDevice();
  say(id, { id: randomUUID(), role: 'user', parts: [{ text: 'more' }], createdAt: at });
  await device.page.save();
  assert.deepEqual(await asked(() => device.page.flush()), ['save_workspace_rows']);
  const { store } = device.page;
  let reads = 0;
  const { load } = store;
  store.load = async () => { reads += 1; return load(); };
  assert.deepEqual(await asked(() => device.page.retry()), ['fetch_workspace_changes']);
  assert.equal(reads, 0, 'the workspace is not even read');
  // The other device's message in the same chat comes, though this one's is not told.
  await callWith(database.asUser(userId), 'upsert_workspace_messages', [message(id, 2, 'from another')]);
  await device.page.retry();
  assert.deepEqual((await device.page.whole(id)).messages.map((entry) => entry.parts[0].text), ['first', 'more', 'from another']);
});

test('what this device does not know as it is stored comes back all the same: the id a message was given, and what another device has in the row', async () => {
  const { device, id, say, userId } = await oneDevice();
  say(id, { role: 'user', parts: [{ text: 'from an older version, without an id' }], createdAt: at });
  await device.page.save();
  await device.page.flush();
  await callWith(database.asUser(userId), 'upsert_workspace_conversations', [{ ...chat({ id }), pinned: true, changed: ['pinned'] }]);
  device.page.find(id).title = 'Renamed here';
  device.page.find(id).isRenamed = true;
  await device.page.save();
  await device.page.flush();
  await device.page.retry();
  const now = await device.page.whole(id);
  assert.match(now.messages[1].id, /^[0-9a-f-]{36}$/);
  assert.deepEqual([now.title, now.pinned], ['Renamed here', true]);
});

test('a message with a file is told of: where the file is in the cloud is learned from there', () => {
  const plain = message(randomUUID(), 0, 'words', { user_id: ada });
  assert.equal(isStoredAsHere('messages', plain, { ...plain, sync_seq: 5, updated_at: at }), true);
  assert.equal(isStoredAsHere('messages', plain, { ...plain, parts: [{ text: 'else' }] }), false);
  const file = { ...plain, parts: [{ inlineData: { mimeType: 'image/png', data: { __astraCloudAsset: { path: 'x' } } } }] };
  assert.equal(isStoredAsHere('messages', file, file), false);
});

const real = await realPostgres();
test.after(() => real?.close());
test('many devices that save at the same time do not wait for each other crosswise', { skip: real ? false : 'no Postgres is installed here' }, async () => {
  const user = randomUUID();
  real.run(`insert into auth.users (id, email) values ('${user}', '${user}@example.org')`);
  const json = (value) => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
  const chats = Array.from({ length: 6 }, () => chat());
  // (Who the session is of is set by its first words.)
  const open = async () => { const session = real.session(user); await session.ask('select 1'); return session; };
  const first = await open();
  await first.ask(`select public.save_workspace_rows(${json({ conversations: chats })})`);
  first.end();
  const next = new Map(chats.map(({ id }) => [id, 0]));
  await Promise.all(Array.from({ length: 6 }, async (_, device) => {
    const session = await open();
    for (let round = 0; round < 20; round += 1) {
      const mixed = [...chats].sort(() => Math.random() - 0.5);
      const messages = mixed.slice(3, 5).map(({ id }) => { const sequence = next.get(id); next.set(id, sequence + 1); return message(id, sequence); });
      // (A chat and the message of another one: the order the old three calls would have taken the locks in.)
      if (device % 3) await session.ask(`select public.save_workspace_rows(${json({ conversations: mixed.slice(0, 2).map((one) => ({ ...one, title: `${device}/${round}`, changed: ['title'] })), messages })})`);
      else await session.ask(`select public.upsert_workspace_messages(${json(messages)})`);
    }
    session.end();
  }));
  assert.equal(Number(real.run(`select count(*) from public.workspace_messages where user_id = '${user}'`)), 6 * 20 * 2);
});
