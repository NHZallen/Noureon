import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { startFullStack } from '../helpers/full-stack.js';

// The real server (server/main.js, a process of its own) with the real database (every migration, in memory) and a model that is made up: what the tests with a database in memory of their own cannot tell, that
// the two understand each other.

let stack;
let ada;
let wait = 0;
const answers = (body) => new Promise((resolve) => { setTimeout(() => resolve(`Done: ${/<task>\\n([^\\]*)/.exec(JSON.stringify(body.messages.at(-1)))?.[1]}`), wait); });
before(async () => { stack = await startFullStack({ appUrl: 'https://noureon.test', reply: answers }); ada = await stack.addPerson({ fullName: 'Ada' }); }, { timeout: 120_000 });
after(() => stack?.close());

const ask = async (method, path, body, person = ada) => {
  const response = await fetch(`${stack.apiUrl}${path}`, { method, headers: { authorization: `Bearer ${person.session.access_token}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json().catch(() => null) };
};
const rows = async (text, values) => (await stack.database.db.query(text, values)).rows;
const until = async (what, look, ms = 30_000) => { for (const end = Date.now() + ms; ;) { const found = await look(); if (found) return found; if (Date.now() > end) assert.fail(`waited for ${what}\n${stack.lines.slice(-6).join('\n')}`); await new Promise((resolve) => setTimeout(resolve, 50)); } };
const request = { clientVersion: '20.6.0', model: { provider: 'openrouter', id: 'test/model', info: { name: 'Test', provider: 'openrouter', id: 'openrouter-test', apiId: 'test/model' } }, request: { systemInstruction: 'Be brief.', language: 'en' }, tools: { webSearch: 'off', searchProvider: 'tavily', advanced: false }, secrets: { providerKey: 'sk-secret-of-ada' } };
const makeTask = async (prompt) => { const made = await ask('POST', '/v1/schedules', { title: prompt, prompt, schedule: { freq: 'daily', time: '08:00' }, timeZone: 'Asia/Taipei', request }); assert.equal(made.status, 201, JSON.stringify(made.data)); return made.data.task; };
const taskRow = async (id) => (await rows('select * from public.scheduled_tasks where id = $1', [id]))[0];
const texts = async (chat) => (await rows("select parts->0->>'text' as text from public.workspace_messages where conversation_id = $1 and deleted_at is null order by sequence", [chat])).map((row) => row.text.replace(/^[\s\S]*(?=Done|Mine)/, ''));

test('a scheduled task is kept sealed, runs, writes into a chat of its own, and is nobody else\'s', async () => {
  const task = await makeTask('Say hello');
  assert.doesNotMatch(JSON.stringify(await taskRow(task.id)), /sk-secret/);
  assert.equal((await ask('POST', `/v1/schedules/${task.id}/run`)).status, 202);
  const { conversation_id: chat } = await until('the end of the run', async () => { const row = await taskRow(task.id); return row.last_status && row; });
  assert.deepEqual(await texts(chat), ['Done: Say hello']);
  const bob = await stack.addPerson();
  assert.equal((await ask('GET', `/v1/schedules/${task.id}`, null, bob)).status, 404);
  assert.deepEqual((await ask('GET', '/v1/schedules', null, bob)).data.tasks, []);

  // The person writes in that chat at the place the next result would have had: both stay.
  await rows('update public.scheduled_tasks set last_status = null where id = $1', [task.id]);
  wait = 400;
  await ask('POST', `/v1/schedules/${task.id}/run`);
  await stack.database.asUser(ada.id).query('select public.upsert_workspace_messages($1::jsonb)', [JSON.stringify([{ id: randomUUID(), conversation_id: chat, role: 'user', parts: [{ text: 'Mine' }], sequence: 1, created_at: new Date().toISOString() }])]).catch((error) => { assert.equal(error.code, '23505'); });
  await until('the second run', async () => (await taskRow(task.id)).last_status);
  assert.equal((await texts(chat)).filter((text) => text.startsWith('Done')).length, 2);
  wait = 0;
  assert.deepEqual(stack.problems, []);
});

test('its time comes by itself; a server that is replaced in the middle of the run goes on with it, once', async () => {
  const task = await makeTask('Go on');
  wait = 1500;
  await rows('update public.scheduled_tasks set next_run_at = now() where id = $1', [task.id]);
  await until('the start', async () => (await rows("select 1 from public.server_runs where status = 'running'"))[0]);
  await stack.restartServer();
  const row = await until('the end', async () => { const now = await taskRow(task.id); return now.last_status && now; });
  wait = 0;
  assert.equal(row.last_status, 'done');
  assert.deepEqual(await texts(row.conversation_id), ['Done: Go on']);
  assert.ok(Date.parse(row.next_run_at) > Date.now(), 'the next time is set');
}, { timeout: 90_000 });
