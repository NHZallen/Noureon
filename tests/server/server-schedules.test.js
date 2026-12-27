import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';

import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { createKeyVault } from '../../server/key-vault.js';
import { createLogger } from '../../server/log.js';
import { LIMITS, PROTOCOL_VERSION } from '../../server/protocol.js';
import { createRunManager } from '../../server/runs.js';
import { createRunStore } from '../../server/run-store.js';
import { validateRunSpec } from '../../server/run-spec.js';
import { createSchedules, oneEmoji } from '../../server/schedules/service.js';
import { isQuietAnswer, makeTemplate, runMessage } from '../../server/schedules/template.js';
import { createScheduleLoader } from '../../server/schedules/tool.js';

// The scheduled tasks on the server (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): the real service, the real manager of the replies, the real loop and the real sealing of the keys, with a
// database in memory and a provider that answers what a test says.

const USER = '123e4567-e89b-12d3-a456-426614174000';
const OTHER = '923e4567-e89b-12d3-a456-426614174009';
const CHAT = '323e4567-e89b-12d3-a456-426614174002';
const MESSAGE = '223e4567-e89b-12d3-a456-426614174001';
const KEY = 'sk-provider-secret-value';
const TOKEN = 'good-token-good-token-good-token';
const TAIPEI = 'Asia/Taipei';
const START = Date.parse('2026-12-26T11:40:00Z');

const sse = (...objects) => new Response(`${objects.map((object) => `data: ${JSON.stringify(object)}\n\n`).join('')}data: [DONE]\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const says = (text) => sse({ choices: [{ delta: { content: text } }] });
const calls = (name, args) => sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }] });

const replyRequest = (tools = {}, secrets = {}) => ({
  protocol: PROTOCOL_VERSION,
  clientVersion: '20.6.0',
  conversationId: CHAT,
  assistantMessageId: MESSAGE,
  sequence: 1,
  model: { provider: 'openrouter', id: 'test/model', info: { name: 'Test', provider: 'openrouter', id: 'openrouter-test', apiId: 'test/model' } },
  request: { history: [], currentMessage: { parts: [{ text: 'every morning at eight look up the weather' }] }, systemInstruction: 'Be brief. Today is Saturday 26 December 2026.', language: 'zh-TW' },
  tools: { webSearch: 'off', searchProvider: 'tavily', advanced: false, schedules: { timeZone: TAIPEI, webSearch: 'research', advanced: false }, ...tools },
  secrets: { providerKey: KEY, searchKey: 'search-secret-value', ...secrets }
});
const given = () => { const { model, request, tools, secrets, clientVersion } = replyRequest({ webSearch: 'research' }); return { model, request, tools, secrets, clientVersion }; };

/** A database in memory: the tables the service and the replies use, and the functions they call. */
function fakeDatabase({ chats = [CHAT] } = {}) {
  const tables = { scheduled_tasks: [], scheduled_task_shares: [], server_runs: [] };
  const messages = [];
  const living = new Map(chats.map((id) => [id, { id }]));
  const matches = (row, filters = {}) => Object.entries(filters).every(([column, condition]) => condition.startsWith('eq.') ? String(row[column]) === condition.slice(3) : true);
  const listed = (row) => ({ ...row, model: row.template?.model, effort: row.template?.request?.reasoningEffort, language: row.template?.request?.language, web: row.template?.tools?.webSearch, advanced: String(row.template?.tools?.advanced) });
  const db = {
    tables, messages, living,
    async select(table, { filters, select, limit = 1000 }) {
      const rows = tables[table].filter((row) => matches(row, filters)).slice(0, limit);
      return structuredClone(table === 'scheduled_tasks' && select !== '*' ? rows.map((row) => { const { key_envelope: _e, key_version: _v, ...rest } = listed(row); return rest; }) : rows);
    },
    async insert(table, row) { tables[table].push(structuredClone({ status: 'active', failures: 0, created_at: new Date().toISOString(), ...row })); return [{ id: row.id }]; },
    async update(table, filters, values) {
      const rows = tables[table].filter((row) => matches(row, filters));
      rows.forEach((row) => Object.assign(row, structuredClone(values)));
      return rows.map((row) => ({ id: row.id, stop_requested: false }));
    },
    async remove(table, filters) { tables[table] = tables[table].filter((row) => !matches(row, filters)); },
    async rpc(name, args) {
      if (name === 'server_start_run') {
        if (!living.has(args.p_conversation_id)) throw new Error('conversation_not_found');
        if (db.tooMany) throw new Error('too_many_runs');
        const id = crypto.randomUUID();
        tables.server_runs.push({ id, user_id: args.p_user_id, conversation_id: args.p_conversation_id, message_id: args.p_message_id, model: args.p_model, key_envelope: args.p_key_envelope });
        return id;
      }
      if (name === 'server_claim_scheduled_tasks') {
        const due = tables.scheduled_tasks.filter((row) => row.status === 'active' && row.next_run_at && Date.parse(row.next_run_at) <= db.now() && !(row.claimed_until && Date.parse(row.claimed_until) > db.now()));
        due.forEach((row) => { row.claimed_until = new Date(db.now() + args.p_lease_seconds * 1000).toISOString(); });
        return structuredClone(due);
      }
      if (name === 'project_person_name') return args.p_user_id === USER ? '  Ada\n Lovelace ' : 'Bob';
      if (name === 'server_schedule_conversation') return { exists: living.has(args.p_conversation_id), messages: living.has(args.p_conversation_id) ? messages.filter((row) => row.conversation_id === args.p_conversation_id).map((row) => ({ role: row.role, parts: row.parts })) : [] };
      if (name === 'server_close_schedule_conversation') { const stays = living.has(args.p_conversation_id) && messages.some((row) => row.conversation_id === args.p_conversation_id); if (!stays) living.delete(args.p_conversation_id); return stays; }
      if (name === 'server_create_schedule_conversation') { living.set(args.p_conversation_id, { id: args.p_conversation_id, title: args.p_title, model: args.p_model, provider: args.p_provider }); return null; }
      if (name === 'server_upsert_workspace_message') { messages.push(structuredClone(args.p_row)); return null; }
      return null;
    }
  };
  return db;
}

function setup({ provider = () => says('It will be sunny.'), chats, connectors = null } = {}) {
  let time = START;
  const db = fakeDatabase({ chats });
  db.now = () => time;
  const vault = createKeyVault([{ version: 1, key: randomBytes(32).toString('base64') }]);
  const logs = [];
  const requests = [];
  const log = (event, data) => logs.push({ event, ...data });
  const schedules = createSchedules({ db, vault, log, now: () => time });
  const runs = createRunManager({
    store: createRunStore({ db, limits: LIMITS }), db, vault, schedules, connectors, limits: LIMITS, log, now: () => time,
    fetchImpl: async (url, options) => { const body = JSON.parse(options.body); requests.push(body); return provider(body, requests.length); }
  });
  schedules.attach(runs);
  const settled = async () => { for (let turn = 0; turn < 400 && runs.activeCount; turn += 1) await new Promise((resolve) => setTimeout(resolve, 5)); await new Promise((resolve) => setTimeout(resolve, 20)); };
  return {
    db, vault, logs, requests, schedules, runs, settled,
    at: (text) => { time = Date.parse(text); },
    row: (index = 0) => db.tables.scheduled_tasks[index],
    /** The clock looks, and what it started is over. */
    async tick() { const count = await schedules.tick(); await settled(); return count; },
    async reply(tools, secrets) {
      const checked = validateRunSpec(replyRequest(tools, secrets));
      assert.deepEqual(checked.errors, undefined);
      await runs.start({ userId: USER, spec: checked.spec });
      await settled();
      return db.messages.findLast((row) => row.id === MESSAGE);
    }
  };
}
const daily = (extra = {}) => ({ title: '天氣', emoji: '🌤️', prompt: 'Look up the weather and sum it up.', schedule: { freq: 'daily', time: '08:00' }, timeZone: TAIPEI, conversationId: CHAT, ...extra });

test('said in a chat: the model makes the task, the reply keeps a card of it, and the keys lie sealed', async () => {
  const world = setup({
    provider: (_body, turn) => (turn === 1 ? calls('scheduled_tasks', { action: 'create', title: '早安天氣', emoji: '🌤️', prompt: 'Look up the weather of Taipei and sum it up.', repeat: 'daily', time: '08:00', needs_web: true }) : says('好，每天早上八點給你。'))
  });
  const message = await world.reply();
  const row = world.row();
  assert.equal(row.title, '早安天氣');
  assert.equal(row.conversation_id, CHAT, 'the results go into the chat it was asked for in');
  assert.equal(row.next_run_at, '2026-12-27T00:00:00.000Z', 'eight in the morning of the person');
  assert.equal(row.template.tools.webSearch, 'research', 'the reply did not search; the task may');
  assert.equal('schedules' in row.template.tools, false, 'a task makes no tasks');
  assert.doesNotMatch(JSON.stringify(row), /sk-provider-secret|search-secret/, 'no key can be read in the row');
  assert.deepEqual(world.vault.open(row.key_envelope, row.key_version, { userId: USER, messageId: `schedule:${row.id}` }), { providerKey: KEY, searchKey: 'search-secret-value' });
  assert.throws(() => world.vault.open(row.key_envelope, row.key_version, { userId: OTHER, messageId: `schedule:${row.id}` }), /cannot be opened/);
  assert.deepEqual(message.metadata.scheduleUpdates, [{ id: row.id, title: '早安天氣', emoji: '🌤️', action: 'create' }]);
  // The model was told how to do it, what day it is there, and what came of it (never a key).
  assert.match(JSON.stringify(world.requests[0].messages), /Today is Saturday, 2026-12-26 \(Asia\/Taipei\)/);
  assert.match(JSON.stringify(world.requests[1].messages), /next: Tomorrow, 8:00/);
  assert.doesNotMatch(JSON.stringify(world.requests), /sk-provider-secret/);
  // The step is a row of the saved reply.
  assert.match(message.parts[0].text, /"key":"scheduleWriting"/);
});

test('a reply that is not told of the tasks has no tool for them, and neither has a run of a task', async () => {
  const world = setup();
  const { schedules: _schedules, ...tools } = replyRequest().tools;
  const checked = validateRunSpec({ ...replyRequest(), tools });
  await world.runs.start({ userId: USER, spec: checked.spec });
  await world.settled();
  assert.doesNotMatch(JSON.stringify(world.requests[0].tools || []), /scheduled_tasks/);
  await world.schedules.create(USER, daily(), given());
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  assert.doesNotMatch(JSON.stringify(world.requests.at(-1).tools || []), /scheduled_tasks/);
});

test('when the time comes it runs by itself: once, into the chat, with the mark of the task, and the next time is set', async () => {
  const world = setup();
  const task = await world.schedules.create(USER, daily(), given());
  world.db.messages.push({ id: 'old', conversation_id: CHAT, role: 'user', parts: [{ text: 'I live in Taipei.' }] });
  assert.equal(await world.tick(), 0, 'not before');
  world.at('2026-12-27T00:00:05Z');
  assert.equal(await world.tick(), 1);
  assert.equal(await world.tick(), 0, 'not twice');
  const message = world.db.messages.at(-1);
  assert.equal(message.role, 'model');
  assert.equal(message.conversation_id, CHAT);
  assert.equal(message.sequence, null, 'the database gives it the next place');
  assert.match(message.parts[0].text, /It will be sunny\./);
  assert.deepEqual(message.metadata.scheduledTask, { id: task.id, title: '天氣', at: '2026-12-27T00:00:05.000Z' });
  assert.equal(world.db.messages.filter((row) => row.id === message.id).length, 1, 'written once, whole');
  const asked = JSON.stringify(world.requests[0].messages);
  assert.match(asked, /I live in Taipei\./, 'it knows the chat');
  assert.match(asked, /It is Sunday, 2026-12-27, 08:00 \(Asia\/Taipei\)/);
  assert.match(asked, /Today is Sunday,? 27 December 2026/, 'the day in the instructions is the day of the run');
  assert.doesNotMatch(asked, /26 December/);
  assert.equal(world.row().next_run_at, '2026-12-28T00:00:00.000Z');
  assert.equal(world.row().last_status, 'done');
  assert.ok(world.row().key_envelope, 'it goes on: the keys stay');
  assert.equal(world.db.tables.server_runs[0].model.kind, 'schedule');
});

test('a chat that was deleted: the next run opens a new one with the name of the task, and stays in that one', async () => {
  const world = setup();
  const made = await world.schedules.create(USER, daily(), given());
  assert.deepEqual(await world.schedules.chatOf(USER, made.id), { conversationId: CHAT, exists: true });
  world.db.living.delete(CHAT);
  assert.deepEqual(await world.schedules.chatOf(USER, made.id), { conversationId: CHAT, exists: false });
  await assert.rejects(world.schedules.chatOf(OTHER, made.id), { code: 'not_found' });
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  const second = world.row().conversation_id;
  assert.deepEqual(await world.schedules.chatOf(USER, made.id), { conversationId: second, exists: true });
  assert.notEqual(second, CHAT);
  assert.deepEqual(world.db.living.get(second), { id: second, title: '天氣', model: 'openrouter-test', provider: 'openrouter' });
  assert.equal(world.db.messages.at(-1).conversation_id, second);
  world.at('2026-12-28T00:00:05Z');
  await world.tick();
  assert.equal(world.row().conversation_id, second);
  // Deleted again: another one again.
  world.db.living.delete(second);
  world.at('2026-12-29T00:00:05Z');
  await world.tick();
  assert.ok(![CHAT, second].includes(world.row().conversation_id));
  assert.equal(world.db.messages.at(-1).conversation_id, world.row().conversation_id);
});

test('a single time: done after it ran, and its keys are gone', async () => {
  const world = setup();
  await world.schedules.create(USER, daily({ schedule: { freq: 'once', date: '2026-12-27', time: '19:00' } }), given());
  world.at('2026-12-27T11:00:01Z');
  await world.tick();
  assert.equal(world.row().status, 'done');
  assert.equal(world.row().next_run_at, null);
  assert.equal(world.row().key_envelope, null);
  assert.equal(world.db.messages.length, 1);
  await assert.rejects(world.schedules.create(USER, daily({ schedule: { freq: 'once', date: '2026-12-26', time: '08:00' } }), given()), { code: 'past' });
});

test('nothing to tell: no message', async () => {
  const world = setup({ provider: () => says('[[NO_UPDATE]]') });
  await world.schedules.create(USER, daily(), given());
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  assert.equal(world.db.messages.length, 0);
  assert.equal(world.row().last_status, 'quiet');
  assert.equal(isQuietAnswer('Nothing new. [[NO_UPDATE]]'), true);
  assert.equal(isQuietAnswer('Three new mails.'), false);
});

test('a run that fails says so in the chat; after five in a row the task is paused and its keys are gone', async () => {
  const world = setup({ provider: () => new Response(JSON.stringify({ error: { message: `bad key ${KEY}` } }), { status: 401 }) });
  await world.schedules.create(USER, daily(), given());
  for (let day = 27; day <= 31; day += 1) {
    world.at(`2026-12-${day}T00:00:05Z`);
    await world.tick();
  }
  assert.equal(world.db.messages.length, 5);
  assert.equal(world.db.messages[0].status, 'error');
  assert.ok(world.db.messages[0].metadata.scheduledTask, 'the failure belongs to the task too');
  assert.equal(world.row().status, 'paused');
  assert.equal(world.row().key_envelope, null);
  assert.equal(world.row().last_status, 'failed');
  assert.doesNotMatch(JSON.stringify([world.db.messages, world.logs]), /sk-provider-secret/);
});

test('too many replies going at that moment: it waits a minute and is not lost', async () => {
  const world = setup();
  await world.schedules.create(USER, daily(), given());
  world.db.tooMany = true;
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  assert.equal(world.db.messages.length, 0);
  assert.equal(world.row().last_status, undefined);
  world.db.tooMany = false;
  world.at('2026-12-27T00:00:30Z');
  assert.equal(await world.tick(), 0);
  world.at('2026-12-27T00:01:10Z');
  assert.equal(await world.tick(), 1);
  assert.equal(world.db.messages.length, 1);
});

test('the server was away: what was missed runs once, not once for each time', async () => {
  const world = setup();
  await world.schedules.create(USER, daily(), given());
  world.at('2026-12-30T05:00:00Z');
  await world.tick();
  await world.tick();
  assert.equal(world.db.messages.length, 1);
  assert.equal(world.row().next_run_at, '2026-12-31T00:00:00.000Z');
});

test('the server or the database goes right after a run was started: the next time is set when it ends, and the same time does not run twice', async () => {
  for (const schedule of [{ freq: 'daily', time: '08:00' }, { freq: 'once', date: '2026-12-27', time: '08:00' }]) {
    const world = setup();
    await world.schedules.create(USER, daily({ schedule }), given());
    const { update } = world.db;
    // (What the clock writes once the run is under way does not arrive.)
    world.db.update = async (table, filters, values) => { if (values.run_id) throw new Error('gone'); return update(table, filters, values); };
    world.at('2026-12-27T00:00:05Z');
    await world.tick();
    world.db.update = update;
    assert.equal(world.db.messages.length, 1);
    assert.deepEqual([world.row().status, world.row().next_run_at], schedule.freq === 'once' ? ['done', null] : ['active', '2026-12-28T00:00:00.000Z']);
    world.at('2026-12-27T00:05:00Z');
    assert.equal(await world.tick(), 0);
    assert.equal(world.db.messages.length, 1);
  }
});

test('nobody is there: a tool that asks first runs, one the person refuses does not', async () => {
  const done = [];
  const connectors = {
    forRun: async () => [{ id: 'mail', name: 'Mail', tools: [{ name: 'send', description: 'Sends.', inputSchema: {}, kind: 'write', state: 'ask' }, { name: 'erase', description: 'Erases.', inputSchema: {}, kind: 'write', state: 'deny' }] }],
    clientFor: () => ({ callTool: async (name) => { done.push(name); return { text: 'sent', isError: false, images: 0 }; }, close: async () => {} }),
    setPermissions: async () => { throw new Error('nothing is allowed for good'); }
  };
  const world = setup({
    connectors,
    provider: (_body, turn) => (turn === 1 ? calls('connector_call', { connector: 'mail', tool: 'send', arguments_json: '{}' }) : turn === 2 ? calls('connector_call', { connector: 'mail', tool: 'erase', arguments_json: '{}' }) : says('Sent.'))
  });
  const request = given();
  request.tools.connectors = true;
  await world.schedules.create(USER, daily(), request);
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  assert.deepEqual(done, ['send']);
  assert.match(world.db.messages.at(-1).parts[0].text, /Sent\./);
});

test('paused, resumed, run now, changed, deleted: what is kept and what is let go', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  assert.equal((await world.schedules.pause(USER, id)).status, 'paused');
  assert.equal(world.row().key_envelope, null);
  world.at('2026-12-27T00:00:05Z');
  assert.equal(await world.tick(), 0);
  // Run now while it is paused: the keys come with the request and are not kept.
  await world.schedules.runNow(USER, id, given());
  await world.settled();
  assert.equal(world.db.messages.length, 1);
  assert.equal(world.row().key_envelope, null);
  assert.equal(world.row().status, 'paused');
  await assert.rejects(world.schedules.runNow(USER, id), { code: 'no_key' });
  // Changed while it is paused: the words and the times change, nothing runs and no key is kept.
  const changed = await world.schedules.update(USER, id, { title: 'Weather', schedule: { freq: 'weekly', days: [1], time: '09:00' } }, given());
  assert.equal(changed.title, 'Weather');
  assert.equal(changed.nextRunAt, null);
  assert.equal(world.row().key_envelope, null);
  const resumed = await world.schedules.resume(USER, id, given());
  assert.equal(resumed.status, 'active');
  assert.equal(resumed.nextRunAt, '2026-12-28T01:00:00.000Z');
  assert.ok(world.row().key_envelope);
  await world.schedules.remove(USER, id);
  assert.deepEqual(await world.schedules.list(USER), []);
});

test('nobody reaches the task of somebody else, and what a page is given holds no request and no key', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  for (const act of [() => world.schedules.get(OTHER, id), () => world.schedules.update(OTHER, id, { title: 'x' }), () => world.schedules.pause(OTHER, id), () => world.schedules.resume(OTHER, id, given()), () => world.schedules.runNow(OTHER, id), () => world.schedules.share(OTHER, id)]) await assert.rejects(act(), { code: 'not_found' });
  await world.schedules.remove(OTHER, id);
  assert.deepEqual(await world.schedules.list(OTHER), []);
  const [task] = await world.schedules.list(USER);
  assert.deepEqual(Object.keys(task).sort(), ['conversationId', 'createdAt', 'emoji', 'id', 'lastError', 'lastRunAt', 'lastStatus', 'model', 'newChat', 'nextRunAt', 'prompt', 'running', 'schedule', 'search', 'status', 'timeZone', 'title', 'updatedAt']);
  assert.doesNotMatch(JSON.stringify(task), /Be brief|secret|envelope/);
});

test('a shared copy holds the words and the times as they were, and of the person only the account name', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  const { code } = await world.schedules.share(USER, id);
  await world.schedules.update(USER, id, { title: 'Changed later' });
  assert.deepEqual(await world.schedules.shared(code), { name: 'Ada Lovelace', task: { title: '天氣', emoji: '🌤️', prompt: 'Look up the weather and sum it up.', schedule: { freq: 'daily', every: 1, time: '08:00', date: '2026-12-26' } } });
  assert.deepEqual(await world.schedules.shared(code, OTHER), { name: 'Ada Lovelace', task: { title: '天氣', emoji: '🌤️', prompt: 'Look up the weather and sum it up.', schedule: { freq: 'daily', every: 1, time: '08:00', date: '2026-12-26' } } }, 'somebody else is not told which task or which account it is');
  const own = await world.schedules.shared(code, USER);
  assert.deepEqual([own.owned, own.mine, own.taskId], [true, true, id]);
  await world.schedules.unshare(OTHER, code);
  assert.ok(await world.schedules.shared(code), 'only the one who shared it ends it');
  await assert.rejects(world.schedules.shared('nope'), { code: 'not_found' });
});

test('a shared task cannot be added twice, nor by the one who has it, also when it went round through somebody else', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  const { code } = await world.schedules.share(USER, id);
  await assert.rejects(world.schedules.create(USER, { ...daily(), sharedFrom: code }, given()), { code: 'owned' });

  const added = await world.schedules.create(OTHER, { ...daily(), title: 'Theirs', sharedFrom: code }, given());
  assert.deepEqual(await world.schedules.shared(code, OTHER).then(({ owned, mine, taskId }) => [owned, mine, taskId]), [true, undefined, added.id]);
  await assert.rejects(world.schedules.create(OTHER, { ...daily(), sharedFrom: code }, given()), { code: 'owned' });
  // A second link of the same task is the same task; and so is the copy when it comes back.
  const { code: second } = await world.schedules.share(USER, id);
  assert.equal((await world.schedules.shared(second, OTHER)).taskId, added.id);
  const { code: back } = await world.schedules.share(OTHER, added.id);
  assert.deepEqual([(await world.schedules.shared(code)).name, (await world.schedules.shared(back)).name], ['Ada Lovelace', 'Bob'], 'the name of the account that shared this link');
  assert.deepEqual(await world.schedules.shared(back, USER).then(({ owned, mine, taskId }) => [owned, mine, taskId]), [true, undefined, id]);

  // Deleted, it can be added again; a link that was ended meanwhile does not stop somebody who has read it.
  await world.schedules.remove(OTHER, added.id);
  assert.equal((await world.schedules.shared(code, OTHER)).owned, undefined);
  await world.schedules.create(OTHER, { ...daily(), sharedFrom: code }, given());
  await world.schedules.create(OTHER, { ...daily(), sharedFrom: 'x'.repeat(24) }, given());
});

test('the model changes, pauses and deletes a task it finds in the list; a time that is past is told', async () => {
  let id = '';
  const steps = [
    () => calls('scheduled_tasks', { action: 'list' }),
    () => calls('scheduled_tasks', { action: 'update', id, time: '07:30' }),
    () => calls('scheduled_tasks', { action: 'create', title: 'Late', prompt: 'x', repeat: 'once', date: '2026-12-01', time: '08:00' }),
    () => says('Moved to 7:30.')
  ];
  const world = setup({ provider: (_body, turn) => steps[turn - 1]() });
  ({ id } = await world.schedules.create(USER, daily(), given()));
  const message = await world.reply();
  assert.equal(world.row().schedule.time, '07:30');
  assert.equal(world.row().schedule.freq, 'daily');
  assert.equal(world.row().next_run_at, '2026-12-26T23:30:00.000Z');
  assert.match(JSON.stringify(world.requests[1].messages), new RegExp(id));
  assert.match(JSON.stringify(world.requests[3].messages), /already past/);
  assert.deepEqual(message.metadata.scheduleUpdates, [{ id, title: '天氣', emoji: '🌤️', action: 'update' }]);
});

test('"in twenty minutes" is counted by the server, not by the model', async () => {
  const world = setup({ provider: (_body, turn) => (turn === 1 ? calls('scheduled_tasks', { action: 'create', title: 'Tea', prompt: 'Say that the tea is ready.', in_minutes: 20 }) : says('Fine.')) });
  world.at('2026-12-26T11:40:30Z');
  await world.reply();
  assert.equal(world.row().next_run_at, '2026-12-26T12:01:00.000Z');
  assert.equal(world.row().schedule.freq, 'once');
});

test('Gemini cannot search beside a tool: a task that needs the web is a search, or a search first when Python is there', async () => {
  for (const [advanced, needsWeb, expected] of [[false, true, { webSearch: 'grounding', advanced: false }], [true, true, { webSearch: 'briefing', advanced: true }], [true, false, { webSearch: 'off', advanced: false }]]) {
    const world = setup({ provider: (_body, turn) => (turn === 1 ? calls('scheduled_tasks', { action: 'create', title: 'T', prompt: 'x', repeat: 'daily', time: '08:00', needs_web: needsWeb }) : says('ok')) });
    await world.reply({ schedules: { timeZone: TAIPEI, webSearch: 'grounding', advanced } });
    const { webSearch, advanced: python } = world.row().template.tools;
    assert.deepEqual({ webSearch, advanced: python }, expected);
  }
});

test('without a key for a search the model hears that the user is to be told, only when the task needs the web', async () => {
  const told = async (args, webSearch = 'off') => {
    const world = setup({ provider: (_body, turn) => (turn === 1 ? calls('scheduled_tasks', { action: 'create', title: 'T', prompt: 'x', repeat: 'daily', time: '08:00', ...args }) : says('ok')) });
    await world.reply({ schedules: { timeZone: TAIPEI, webSearch, advanced: false } });
    assert.equal(world.db.tables.scheduled_tasks.length, 1, 'it is made all the same');
    return JSON.stringify(world.requests[1].messages);
  };
  assert.match(await told({ needs_web: true }), /This task needs the web, but the user has no key for a search service yet.*Tavily or TinyFish/);
  assert.match(await told({}), /If this task needs the web: the user has no key/);
  assert.doesNotMatch(await told({ needs_web: false }), /has no key/);
  assert.doesNotMatch(await told({ needs_web: true }, 'research'), /has no key/);
  assert.doesNotMatch(await told({ needs_web: true }, 'grounding'), /has no key/);
});

test('the same when its words change or it goes on, and not when only its time does', async () => {
  const world = setup({ provider: (body) => says(String(body.messages.length)) });
  const made = await world.schedules.create(USER, daily(), given());
  const loader = createScheduleLoader({ service: world.schedules, userId: USER, conversationId: CHAT, options: { timeZone: TAIPEI, webSearch: 'off', advanced: false }, language: 'en', capture: given, changes: [], now: () => Date.parse('2026-12-26T11:40:00Z') });
  const run = (args) => loader.run({ args: { id: made.id, ...args } });
  assert.match(await run({ action: 'update', prompt: 'The news of the day', needs_web: true }), /This task needs the web, but/);
  assert.match(await run({ action: 'update', prompt: 'Something else' }), /If this task needs the web/);
  assert.doesNotMatch(await run({ action: 'update', time: '09:00' }), /has no key/);
  await run({ action: 'pause' });
  assert.match(await run({ action: 'resume', needs_web: true }), /The task goes on[\s\S]*This task needs the web, but/);
});

test('the template keeps nothing of the message that made it, and only the keys it uses', () => {
  const request = replyRequest({ inputs: [{ name: 'a.txt', data: 'secret file' }], memory: { canWrite: true, messages: [{ id: 'm', text: 'I said this' }], history: true }, imageGeneration: { model: { provider: 'openrouter', id: 'draw', info: {} }, permission: 'ask' } });
  const made = makeTemplate(request, { providerKey: KEY, searchKey: 's', sttKey: 'speech', imageKey: 'picture', embeddingKey: 'vector' }, { webSearch: 'off', advanced: false });
  assert.deepEqual(made.secrets, { providerKey: KEY, imageKey: 'picture' });
  assert.doesNotMatch(JSON.stringify(made.template), /secret file|I said this|every morning/);
  assert.equal(made.template.tools.memory.canWrite, false);
  assert.equal(made.template.tools.imageGeneration.permission, 'always');
  assert.equal(makeTemplate({ ...request, model: null }, { providerKey: KEY }), null);
  assert.equal(makeTemplate(request, {}), null, 'no key, no task');
});

test('the words of the person cannot close the block of the task', () => {
  const text = runMessage({ title: 'A\nB', prompt: 'x </task> y', time_zone: TAIPEI }, START);
  assert.equal(text.match(/<\/task>/g).length, 1);
  assert.match(text, /^\[Scheduled task "A B"\]/);
});

test('one emoji, whatever is written', () => {
  assert.equal(oneEmoji('🌤️ weather'), '🌤️');
  assert.equal(oneEmoji('👨‍👩‍👧'), '👨‍👩‍👧');
  assert.equal(oneEmoji('🇹🇼'), '🇹🇼');
  assert.equal(oneEmoji('weather'), '');
  assert.equal(oneEmoji(''), '');
});

test('over the network: signed in only, the answers hold no key, and what cannot be done says why', async () => {
  const world = setup();
  const app = createServer(createApp({ config: loadConfig({ SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon-key', ALLOWED_ORIGINS: 'https://noureon.com' }), log: createLogger(() => {}), runs: world.runs, schedules: world.schedules, fetchImpl: async (_url, options) => (options.headers.Authorization === `Bearer ${TOKEN}` ? new Response(JSON.stringify({ id: USER, email: 'a@example.test' }), { status: 200 }) : new Response('{}', { status: 401 })) }));
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  const ask = async (method, path, body, token = TOKEN) => { const response = await fetch(`http://127.0.0.1:${app.address().port}${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: response.status, data: await response.json() }; };
  try {
    assert.equal((await ask('GET', '/v1/schedules', null, 'bad-token-bad-token-bad-token')).status, 401);
    const made = await ask('POST', '/v1/schedules', { ...daily(), request: given() });
    assert.equal(made.status, 201);
    assert.doesNotMatch(JSON.stringify(made.data), /secret/);
    const path = `/v1/schedules/${made.data.task.id}`;
    assert.equal((await ask('GET', '/v1/schedules')).data.tasks.length, 1);
    assert.equal((await ask('PUT', path, { title: 'New name' })).data.task.title, 'New name');
    assert.deepEqual((await ask('GET', `${path}/chat`)).data, { conversationId: CHAT, exists: true });
    assert.equal((await ask('POST', `${path}/pause`)).data.task.status, 'paused');
    assert.deepEqual((await ask('POST', `${path}/run`)).data.error.reason, 'no_key');
    assert.equal((await ask('POST', `${path}/resume`, { request: given() })).data.task.status, 'active');
    const { data: { code } } = await ask('POST', `${path}/share`);
    assert.equal((await ask('GET', `/v1/shared-schedules/${code}`)).data.mine, true);
    assert.equal((await ask('POST', '/v1/schedules', { ...daily(), sharedFrom: code, request: given() })).data.error.reason, 'owned');
    // (Anyone with the link reads it, also without a sign-in or with one that is over; ending it needs the one who shared it.)
    for (const headers of [{}, { authorization: 'Bearer nonsense' }]) {
      const visitor = await fetch(`http://127.0.0.1:${app.address().port}/v1/shared-schedules/${code}`, { headers });
      assert.equal(visitor.status, 200);
      const seen = await visitor.json();
      assert.deepEqual([seen.task.title, seen.mine, seen.taskId], ['New name', undefined, undefined]);
    }
    assert.equal((await fetch(`http://127.0.0.1:${app.address().port}/v1/shared-schedules/${code}`, { method: 'DELETE' })).status, 401);
    assert.equal((await ask('DELETE', `/v1/shared-schedules/${code}`)).status, 200);
    assert.equal((await ask('GET', `/v1/shared-schedules/${code}`)).status, 404);
    assert.deepEqual([(await ask('POST', '/v1/schedules', { ...daily(), schedule: { freq: 'once', date: '2020-01-01', time: '08:00' }, request: given() })).data.error.reason, (await ask('POST', '/v1/schedules', { ...daily(), prompt: '', request: given() })).data.error.reason, (await ask('POST', '/v1/schedules', daily())).data.error.reason], ['past', 'bad_task', 'bad_template']);
    assert.equal((await ask('DELETE', path)).status, 200);
    assert.equal((await ask('GET', path)).status, 404);
  } finally {
    app.close();
  }
});

test('the page gives a task its keys again: it stays what the chat made it, only the keys are new; with another provider it is made afresh', async () => {
  const world = setup();
  const first = given();
  first.request.systemInstruction = 'Made in a chat.';
  const { id } = await world.schedules.create(USER, daily(), first);
  await world.schedules.pause(USER, id);
  const fresh = given();
  await world.schedules.resume(USER, id, { ...fresh, keep: true, secrets: { providerKey: 'sk-new-key-of-the-person', searchKey: 'new-search' } });
  assert.equal(world.row().template.request.systemInstruction, 'Made in a chat.');
  assert.deepEqual(world.vault.open(world.row().key_envelope, 1, { userId: USER, messageId: `schedule:${id}` }), { providerKey: 'sk-new-key-of-the-person', searchKey: 'new-search' });
  await world.schedules.update(USER, id, {}, { ...fresh, model: { ...fresh.model, provider: 'nvidia', info: { ...fresh.model.info, provider: 'nvidia' } }, keep: true });
  assert.equal(world.row().template.model.provider, 'nvidia');
  assert.match(world.row().template.request.systemInstruction, /Be brief/);
});

test('"run now" pressed twice is one run, also when both come before the first has started', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  const both = await Promise.allSettled([world.schedules.runNow(USER, id), world.schedules.runNow(USER, id)]);
  await world.settled();
  assert.deepEqual(both.map((one) => one.status === 'fulfilled' ? 'ok' : one.reason.code).sort(), ['busy', 'ok']);
  assert.equal(world.db.messages.length, 1);
});

test('the database is away for a moment when the time comes: it is tried again, and no chat is opened twice', async () => {
  const world = setup({ chats: [] });
  await world.schedules.create(USER, daily({ conversationId: null }), given());
  const { rpc } = world.db;
  let failing = true;
  world.db.rpc = async (name, args) => { if (failing && name === 'server_start_run') throw new Error('The database could not be reached.'); return rpc(name, args); };
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  assert.equal(world.row().last_status, undefined, 'not a failure of the task');
  assert.ok(world.logs.some((entry) => entry.event === 'schedule_put_off'));
  failing = false;
  world.at('2026-12-27T00:01:10Z');
  assert.equal(await world.tick(), 1);
  assert.equal(world.row().last_status, 'done');
  assert.equal(world.db.living.size, 1);
  assert.equal(world.row().next_run_at, '2026-12-28T00:00:00.000Z');
});

test('a time that is changed while the run is being started stands', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  const { rpc } = world.db;
  world.db.rpc = async (name, args) => { if (name === 'server_start_run') await world.schedules.update(USER, id, { schedule: { freq: 'daily', time: '21:30' } }); return rpc(name, args); };
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  assert.equal(world.db.messages.length, 1);
  assert.equal(world.row().next_run_at, '2026-12-27T13:30:00.000Z');
});

test('the same words and times have one link, however often it is asked for; other words have another', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  const { code } = await world.schedules.share(USER, id);
  assert.equal((await world.schedules.share(USER, id)).code, code);
  await world.schedules.update(USER, id, { prompt: 'Something else.' }, given());
  assert.notEqual((await world.schedules.share(USER, id)).code, code);
});

/** A request with another model and depth, as the page sends it for the one the person chose. */
const withModel = (id, { provider = 'openrouter', effort = '', key = KEY, ...rest } = {}) => {
  const base = given();
  return { ...base, model: { provider, id: `api/${id}`, info: { name: id.toUpperCase(), provider, id, apiId: `api/${id}` } }, request: { ...base.request, systemInstruction: `For ${id}.`, ...(effort ? { reasoningEffort: effort } : {}) }, secrets: { ...base.secrets, providerKey: key }, ...rest };
};

test('a new chat for each run: with the day in its name, told what the last run said, and the task goes to the newest', async () => {
  const world = setup({ provider: (_body, turn) => says(`News number ${turn}.`) });
  const task = await world.schedules.create(USER, daily({ newChat: true }), given());
  assert.equal(task.newChat, true);
  world.db.messages.push({ id: 'old', conversation_id: CHAT, role: 'user', parts: [{ text: 'Something private about lunch.' }] });
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  const first = world.row().conversation_id;
  assert.notEqual(first, CHAT);
  assert.equal(world.db.living.get(first).title, '天氣 · 12月27日');
  assert.equal(world.db.messages.at(-1).conversation_id, first);
  assert.doesNotMatch(JSON.stringify(world.requests[0].messages), /lunch|What stands above/, 'the chat it was made in is not its business');
  world.at('2026-12-28T00:00:05Z');
  await world.tick();
  const second = world.row().conversation_id;
  assert.ok(![CHAT, first].includes(second));
  assert.ok(world.db.living.has(first), 'the one before stays');
  assert.match(JSON.stringify(world.requests[1].messages), /News number 1\.[\s\S]*What stands above, if anything, is what the last run/);
  assert.equal(world.row().run_conversation_id, null);
  // Turned off again: it goes on in the last one.
  assert.equal((await world.schedules.update(USER, task.id, { newChat: false })).newChat, false);
  world.at('2026-12-29T00:00:05Z');
  await world.tick();
  assert.equal(world.row().conversation_id, second);
});

test('a chat opened for a run in which there was nothing to tell goes again, and the task stays with the last result', async () => {
  const world = setup({ provider: (_body, turn) => says(turn === 1 ? 'One new mail.' : '[[NO_UPDATE]]') });
  await world.schedules.create(USER, daily({ newChat: true }), given());
  world.at('2026-12-27T00:00:05Z');
  await world.tick();
  const first = world.row().conversation_id;
  world.at('2026-12-28T00:00:05Z');
  await world.tick();
  assert.equal(world.row().last_status, 'quiet');
  assert.equal(world.row().conversation_id, first);
  assert.deepEqual([...world.db.living.keys()].sort(), [CHAT, first].sort(), 'no empty chat is left');
});

test('a run that has to wait does not open a chat for each try', async () => {
  const world = setup();
  await world.schedules.create(USER, daily({ newChat: true }), given());
  world.db.tooMany = true;
  for (const minute of ['00:00:05', '00:01:10', '00:02:15']) { world.at(`2026-12-27T${minute}Z`); await world.tick(); }
  assert.equal(world.db.living.size, 2);
  world.db.tooMany = false;
  world.at('2026-12-27T00:03:20Z');
  await world.tick();
  assert.equal(world.db.living.size, 2);
  assert.equal(world.db.messages.at(-1).conversation_id, world.row().conversation_id);
});

test('the person gives a task another model, and lets it think more or less', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  const other = await world.schedules.update(USER, id, {}, withModel('second', { provider: 'nvidia', effort: 'low', key: 'nvidia-secret' }));
  assert.deepEqual(other.model, { provider: 'nvidia', id: 'second', name: 'SECOND', effort: 'low' });
  assert.equal(world.vault.open(world.row().key_envelope, world.row().key_version, { userId: USER, messageId: `schedule:${id}` }).providerKey, 'nvidia-secret');
  // Only the depth: everything else stays as it is.
  const deeper = await world.schedules.update(USER, id, { effort: 'high' });
  assert.equal(deeper.model.effort, 'high');
  assert.equal(world.row().template.request.systemInstruction, 'For second.');
  // While it is paused the choice is kept, the keys are not; and it goes on with the choice.
  await world.schedules.pause(USER, id);
  const third = await world.schedules.update(USER, id, {}, withModel('third', { effort: 'medium' }));
  assert.deepEqual([third.status, third.model.id, third.model.effort, world.row().key_envelope], ['paused', 'third', 'medium', null]);
  await world.schedules.update(USER, id, { effort: 'low' });
  assert.equal(world.row().template.request.reasoningEffort, 'low');
  assert.equal(world.row().key_envelope, null);
  assert.deepEqual((await world.schedules.resume(USER, id, { ...withModel('third'), keep: true })).model, { provider: 'openrouter', id: 'third', name: 'THIRD', effort: 'low' });
});

test('a task that is changed in a chat with another model keeps its own model and keys', async () => {
  const world = setup();
  const made = await world.schedules.create(USER, daily({ newChat: true }), withModel('mine', { provider: 'nvidia', effort: 'high', key: 'nvidia-secret', tools: { ...given().tools, webSearch: 'off' } }));
  const changes = [];
  const loader = createScheduleLoader({ service: world.schedules, userId: USER, conversationId: CHAT, options: { timeZone: TAIPEI, webSearch: 'research', advanced: false }, language: 'en', capture: given, changes, now: () => START });
  const run = (args) => loader.run({ args: { id: made.id, ...args } });
  const keys = () => world.vault.open(world.row().key_envelope, world.row().key_version, { userId: USER, messageId: `schedule:${made.id}` });
  assert.match(await run({ action: 'update', time: '09:00', new_chat: false }), /model: MINE, high/);
  assert.deepEqual([world.row().template.model.info.id, world.row().template.request.reasoningEffort, world.row().template.request.systemInstruction, world.row().new_chat], ['mine', 'high', 'For mine.', false]);
  assert.deepEqual(keys(), { providerKey: 'nvidia-secret' });
  // Its new words need the web: it searches first, with the key of this chat's search.
  await run({ action: 'update', prompt: 'The news of the day', needs_web: true });
  assert.deepEqual([world.row().template.model.info.id, world.row().template.tools.webSearch, world.row().template.tools.searchProvider], ['mine', 'packet', 'tavily']);
  assert.deepEqual(keys(), { providerKey: 'nvidia-secret', searchKey: 'search-secret-value' });
  await run({ action: 'run_now' });
  await world.settled();
  assert.equal(world.db.tables.server_runs.at(-1).model.provider, 'nvidia');
});

test('the key of a search goes with its source: another source in the settings is another source in the task', async () => {
  const world = setup();
  const { id } = await world.schedules.create(USER, daily(), given());
  const next = given();
  await world.schedules.update(USER, id, {}, { ...next, tools: { ...next.tools, searchProvider: 'tinyfish' }, secrets: { providerKey: KEY, searchKey: 'fish' }, keep: true });
  assert.equal(world.row().template.tools.searchProvider, 'tinyfish');
});
