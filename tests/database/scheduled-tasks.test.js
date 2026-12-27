import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { callWith, createDatabase } from '../helpers/database/supabase-database.js';

// The scheduled tasks (supabase/migrations/20261226100000_scheduled_tasks.sql) with the real SQL: only the server touches the tables and the functions, a due task is taken by one process at a time,
// the state of a chat says whether it is still there, and a chat the server opens for a task is one the person's pages can read and write in.

let database;
let ada;
let bob;
let A;
let B;
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();

before(async () => {
  database = await createDatabase();
  ada = await database.createUser('ada@example.test');
  bob = await database.createUser('bob@example.test');
  A = database.asUser(ada);
  B = database.asUser(bob);
}, { timeout: 120_000 });
after(() => database?.close());

const addTask = async (userId, { status = 'active', due = "now() - interval '1 minute'", title = 'Weather' } = {}) => (await database.service.query(
  `insert into public.scheduled_tasks (user_id, title, prompt, status, schedule, time_zone, template, next_run_at) values ($1, $2, 'Look up the weather', $3, '{"freq":"daily"}', 'Asia/Taipei', '{}', ${due}) returning id`,
  [userId, title, status]
))[0].id;
const claim = async (limit = 10, lease = 60) => (await database.service.query('select id from public.server_claim_scheduled_tasks($1, $2)', [limit, lease])).map((row) => row.id);
const chatOf = async (userId, conversationId, limit = 12) => (await database.service.query('select public.server_schedule_conversation($1, $2, $3) as r', [userId, conversationId, limit]))[0].r;

test('nobody but the server reads the tasks, the shared copies or calls the functions', async () => {
  await addTask(ada, { status: 'paused' });
  for (const table of ['scheduled_tasks', 'scheduled_task_shares']) {
    assert.match((await A.error(`select count(*) from public.${table}`))?.message || 'it worked', /permission denied/, table);
    assert.match((await database.anon.error(`select count(*) from public.${table}`))?.message || 'it worked', /permission denied/, table);
  }
  for (const call of ['server_claim_scheduled_tasks(1, 60)', `server_schedule_conversation('${ada}', '${id()}', 5)`, `server_create_schedule_conversation('${ada}', '${id()}', 'x', 'm', 'p')`, `server_close_schedule_conversation('${ada}', '${id()}')`]) {
    assert.match((await A.error(`select * from public.${call}`))?.message || 'it worked', /permission denied/, call);
  }
});

test('a task whose time has come is taken once, and again only when the lease is over', async () => {
  await database.service.query('delete from public.scheduled_tasks');
  const due = await addTask(ada);
  await addTask(ada, { due: "now() + interval '1 hour'" });
  await addTask(ada, { status: 'paused' });
  await addTask(ada, { status: 'done' });
  assert.deepEqual(await claim(), [due]);
  assert.deepEqual(await claim(), []);
  await database.service.query("update public.scheduled_tasks set claimed_until = now() - interval '1 second' where id = $1", [due]);
  assert.deepEqual(await claim(), [due]);
});

test('the earliest are taken first, as many as asked for', async () => {
  await database.service.query('delete from public.scheduled_tasks');
  const late = await addTask(ada, { due: "now() - interval '1 minute'" });
  const early = await addTask(bob, { due: "now() - interval '1 hour'" });
  assert.deepEqual(await claim(1), [early]);
  assert.deepEqual(await claim(1), [late]);
});

test('a chat that is there gives the text of its last messages; one in the bin, one deleted for good and one of somebody else is not there', async () => {
  const chat = id();
  await callWith(A, 'upsert_workspace_conversations', [{ id: chat, title: 'Weather', model: 'm', provider: 'p', created_at: now() }]);
  await callWith(A, 'upsert_workspace_messages', ['one', 'two', 'three'].map((text, index) => ({ id: id(), conversation_id: chat, role: index % 2 ? 'model' : 'user', parts: [{ text }, { inlineData: { mimeType: 'image/png', data: 'x' } }], sequence: index, created_at: now() })));
  assert.deepEqual(await chatOf(ada, chat, 2), { exists: true, messages: [{ role: 'model', parts: [{ text: 'two' }] }, { role: 'user', parts: [{ text: 'three' }] }] });
  assert.deepEqual(await chatOf(bob, chat), { exists: false, messages: [] });
  await database.service.query('select 1');
  await callWith(A, 'upsert_workspace_conversations', [{ id: chat, title: 'Weather', model: 'm', provider: 'p', created_at: now(), deleted_at: now() }]);
  assert.deepEqual(await chatOf(ada, chat), { exists: false, messages: [] });
  assert.deepEqual(await chatOf(ada, id()), { exists: false, messages: [] });
});

test('the chat the server opens can be written in by the server and read by its person', async () => {
  const chat = id();
  await database.service.query('select public.server_create_schedule_conversation($1, $2, $3, $4, $5)', [ada, chat, 'Morning weather', 'gemini-x', 'gemini']);
  await database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [ada, JSON.stringify({ id: id(), conversation_id: chat, role: 'model', parts: [{ text: 'Sunny' }], status: 'complete', metadata: { scheduledTask: { id: id(), title: 'Morning weather' } } })]);
  const [row] = await A.query('select title, model, provider, metadata from public.workspace_conversations where id = $1', [chat]);
  assert.equal(row.title, 'Morning weather');
  assert.equal(row.metadata.isRenamed, true);
  assert.match(row.metadata.clientUpdatedAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const messages = await A.query('select sequence::int as sequence, parts from public.workspace_messages where conversation_id = $1', [chat]);
  assert.deepEqual(messages, [{ sequence: 0, parts: [{ text: 'Sunny' }] }]);
  assert.equal((await B.query('select id from public.workspace_conversations where id = $1', [chat])).length, 0);
});

test('a copy that was shared goes with its task, and with the person', async () => {
  const task = await addTask(ada, { status: 'paused' });
  const share = (code) => database.service.query("insert into public.scheduled_task_shares (code, user_id, task_id, origin_id, title, prompt, schedule) values ($1, $2, $3, $3, 'T', 'x', '{}'::jsonb)", [code, ada, task]);
  const count = async () => Number((await database.service.query('select count(*)::int as n from public.scheduled_task_shares'))[0].n);
  await share('a'.repeat(24));
  await share('b'.repeat(24));
  assert.equal(await count(), 2);
  await database.service.query('delete from public.scheduled_tasks where id = $1', [task]);
  assert.equal(await count(), 0);
});

test('nobody has the same shared task twice, whatever happens at once; after it is deleted it can be added again', async () => {
  const origin = id();
  const add = (userId) => database.service.query("insert into public.scheduled_tasks (user_id, title, prompt, schedule, time_zone, template, origin_id) values ($1, 'T', 'x', '{}'::jsonb, 'UTC', '{}'::jsonb, $2) returning id", [userId, origin]);
  const [{ id: first }] = await add(ada);
  await assert.rejects(add(ada), /scheduled_tasks_origin_idx/);
  await add(bob);
  await database.service.query('delete from public.scheduled_tasks where id = $1', [first]);
  await add(ada);
});

test('the chat opened for a run stays when something is in it, and goes for good when nothing is', async () => {
  const open = async () => { const chat = id(); await database.service.query('select public.server_create_schedule_conversation($1, $2, $3, $4, $5)', [ada, chat, 'News · Dec 27', 'm', 'p']); return chat; };
  const close = async (userId, chat) => (await database.service.query('select public.server_close_schedule_conversation($1, $2) as r', [userId, chat]))[0].r;
  const left = async (chat) => (await A.query('select id from public.workspace_conversations where id = $1', [chat])).length;
  const full = await open();
  await database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [ada, JSON.stringify({ id: id(), conversation_id: full, role: 'model', parts: [{ text: 'News' }], status: 'complete' })]);
  const empty = await open();
  assert.equal(await close(bob, empty), false, 'not somebody else\'s');
  assert.equal(await left(empty), 1);
  assert.deepEqual([await close(ada, full), await close(ada, empty), await close(ada, id())], [true, false, false]);
  assert.deepEqual([await left(full), await left(empty)], [1, 0]);
  // (The pages of the person hear that it is gone, as of any chat that was deleted.)
  assert.equal((await A.query("select 1 from public.workspace_tombstones where entity_type = 'conversation' and entity_id = $1", [empty])).length, 1);
  await assert.rejects(database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [ada, JSON.stringify({ id: id(), conversation_id: empty, role: 'model', parts: [], status: 'complete' })]), /deleted/);
});
