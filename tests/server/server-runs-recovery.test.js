import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';

import { createKeyVault } from '../../server/key-vault.js';
import { LIMITS } from '../../server/protocol.js';
import { createRunStore } from '../../server/run-store.js';
import { createRunManager } from '../../server/runs.js';
import { MODELS } from '../../src/app/runtime/shell/model-registry.js';

// What a reply on the server must survive: the database failing for a moment, the provider breaking off, a restart after the person added a message, and a database that was away for a minute.

const USER = '123e4567-e89b-12d3-a456-426614174000';
const MESSAGE = '223e4567-e89b-12d3-a456-426614174001';
const CONVERSATION = '323e4567-e89b-12d3-a456-426614174002';
const RUN = '423e4567-e89b-12d3-a456-426614174003';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check, what) => {
  for (let i = 0; i < 200; i += 1) {
    if (check()) return;
    await wait(10);
  }
  assert.fail(`waited for ${what}`);
};

// One run in a database that can fail, and that gives the run out as lost when `lost` is set.
function database() {
  const row = {};
  const messages = new Map();
  const db = {
    row,
    messages,
    failFinish: 0,
    lost: false,
    touched: 0,
    async rpc(name, args) {
      if (name === 'server_start_run') {
        Object.assign(row, { id: RUN, user_id: args.p_user_id, message_id: args.p_message_id, key_envelope: args.p_key_envelope, key_version: args.p_key_version, status: 'queued' });
        return RUN;
      }
      if (name === 'server_upsert_workspace_message') {
        messages.set(args.p_row.id, args.p_row);
        return null;
      }
      if (name === 'server_claim_stale_runs') {
        if (!db.lost) return [];
        db.lost = false;
        return [{ ...row, attempts: 1 }];
      }
      return null;
    },
    async select() { return row.spec ? [{ spec: row.spec }] : []; },
    async update(table, filters, values) {
      if (filters.key_expires_at) return [];
      if (String(filters.id).startsWith('in.')) db.touched += 1;
      if (values.finished_at && db.failFinish > 0) {
        db.failFinish -= 1;
        throw new Error('the database is away');
      }
      Object.assign(row, JSON.parse(JSON.stringify(values)));
      return [{ id: RUN, stop_requested: false }];
    }
  };
  return db;
}

const info = MODELS.find((model) => model.provider === 'openrouter' && !model.outputModality);
const spec = () => ({
  kind: 'chat', protocol: 4, conversationId: CONVERSATION, assistantMessageId: MESSAGE, sequence: 5,
  model: { provider: 'openrouter', id: info.apiId || info.id, info },
  request: { history: [], currentMessage: { parts: [{ text: 'the question' }] }, systemInstruction: '', language: 'en' },
  tools: { webSearch: 'off' }, secrets: { providerKey: 'the-key' }
});
const vault = createKeyVault([{ version: 1, key: randomBytes(32).toString('base64') }]);
const manager = (db, { logs = [], ...options } = {}) => createRunManager({ store: createRunStore({ db, limits: LIMITS }), db, vault, closeWait: async () => {}, log: (event, fields) => logs.push([event, fields]), ...options });
const done = (text) => ({ status: 'done', parts: [{ text }], toolCalls: 0 });

test('a reply that is written stays written when the database fails to record that the run is over', async () => {
  const db = database();
  db.failFinish = 2;
  await manager(db, { execute: async () => done('The whole answer.') }).start({ userId: USER, spec: spec() });
  await until(() => db.row.status === 'done', 'the record of the end');
  assert.equal(db.messages.get(MESSAGE).status, 'complete');
  assert.equal(db.messages.get(MESSAGE).parts[0].text, 'The whole answer.');
});

test('a run whose end could never be recorded is recorded at the next sweep, not made a second time', async () => {
  const db = database();
  db.failFinish = 4;
  let made = 0;
  const logs = [];
  const runs = manager(db, { logs, execute: async () => { made += 1; return done('Once.'); } });
  await runs.start({ userId: USER, spec: spec() });
  await until(() => logs.filter(([event]) => event === 'finish_failed').length === 4, 'the last try');
  await until(() => runs.activeCount === 0, 'the run to be over');
  assert.notEqual(db.row.status, 'done');
  db.lost = true;
  await runs.sweep();
  assert.equal(db.row.status, 'done');
  assert.equal(made, 1);
});

test('a reply the provider breaks off keeps what was written and says that it is not finished', async () => {
  const db = database();
  const line = (text) => new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
  let sent = 0;
  const fetchImpl = async () => new Response(new ReadableStream({
    async pull(controller) {
      sent += 1;
      if (sent <= 3) controller.enqueue(line(`part ${sent}. `));
      else controller.error(new Error('socket hang up'));
    }
  }), { status: 200 });
  await manager(db, { fetchImpl }).start({ userId: USER, spec: spec() });
  await until(() => db.row.status === 'done', 'the end');
  const message = db.messages.get(MESSAGE);
  assert.equal(message.status, 'complete');
  assert.match(message.parts[0].text, /part 1\. part 2\. part 3\./);
  assert.equal(message.metadata.replyNotice.kind, 'interrupted');
});

test('a reply that failed before a word was written is an error, with what the service said', async () => {
  const db = database();
  const fetchImpl = async () => new Response(JSON.stringify({ error: { message: 'No credits left.' } }), { status: 402 });
  await manager(db, { fetchImpl }).start({ userId: USER, spec: spec() });
  await until(() => db.row.status === 'failed', 'the end');
  const message = db.messages.get(MESSAGE);
  assert.equal(message.status, 'error');
  assert.equal(message.parts[0].text, 'Sorry, an error occurred: No credits left.');
  assert.deepEqual(message.metadata.replyNotice, { kind: 'failed', detail: 'No credits left.' });
});

test('an answer the model ended at its length limit says so', async () => {
  const db = database();
  const body = [{ choices: [{ delta: { content: 'as far as it goes' } }] }, { choices: [{ delta: {}, finish_reason: 'length' }] }].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  await manager(db, { fetchImpl: async () => new Response(body, { status: 200 }) }).start({ userId: USER, spec: spec() });
  await until(() => db.row.status === 'done', 'the end');
  assert.deepEqual(db.messages.get(MESSAGE).metadata.replyNotice, { kind: 'length' });
});

test('a restart after the person added a message goes on in the message the reply went on in, knowing what was written and what was added', async () => {
  const db = database();
  const first = manager(db, {
    execute: async ({ steer, onSegment, onCheckpoint, signal }) => {
      steer.support();
      steer.setBatchHandler((items) => onSegment({ items, finishing: Promise.resolve([{ text: 'the first half' }]) }));
      await onCheckpoint({ text: 'the first half' });
      await wait(60);
      steer.take();
      await onCheckpoint({ text: 'the first half and some more' });
      await new Promise((resolve) => signal.addEventListener('abort', resolve));
      throw new Error('put down');
    }
  });
  await first.start({ userId: USER, spec: spec() });
  await wait(20);
  assert.equal(first.control({ userId: USER, runId: RUN, action: 'steer', payload: { instruction: 'also the weather' } }).ok, true);
  await until(() => db.row.message_id !== MESSAGE, 'the cut');
  const next = db.row.message_id;
  await first.shutdown();

  let taken = null;
  const second = manager(db, { execute: async (args) => { taken = args; return done('the second half'); } });
  db.lost = true;
  await second.sweep();
  await until(() => db.row.status === 'done', 'the reply to be made to the end');
  assert.equal(taken.secrets.providerKey, 'the-key', 'the keys open');
  assert.equal(taken.resume, null, 'the note of the reply before the cut is not taken up');
  assert.ok(taken.since > Date.now() - 60_000 && taken.since <= Date.now(), 'the clock of the new message goes on from when it began');
  assert.equal(taken.spec.since, taken.since);
  assert.deepEqual(taken.spec.request.history.map((message) => [message.role, message.parts[0].text]), [['user', 'the question'], ['model', 'the first half']]);
  assert.equal(taken.spec.request.currentMessage.parts[0].text, 'also the weather');
  assert.equal(db.messages.get(MESSAGE).parts[0].text, 'the first half', 'what was written before is not touched');
  assert.equal(db.messages.get(next).parts[0].text, 'the second half');
  assert.equal(db.messages.get(next).sequence, 7);
});

test('a run of this process is never made twice, even when the database gives it out as lost', async () => {
  const db = database();
  let made = 0;
  const runs = manager(db, { execute: async () => { made += 1; await wait(80); return done('Once.'); } });
  await runs.start({ userId: USER, spec: spec() });
  await until(() => made === 1, 'the run to begin');
  db.lost = true;
  await runs.sweep();
  assert.equal(db.touched, 1, 'it says that it is alive before anyone looks');
  await until(() => db.row.status === 'done', 'the end');
  assert.equal(made, 1);
});

test('a message the reply had not taken yet is not lost by a restart: it waits again in the process that takes the run up', async () => {
  const db = database();
  const first = manager(db, {
    execute: async ({ steer, signal }) => {
      steer.support();
      await new Promise((resolve) => signal.addEventListener('abort', resolve));
      throw new Error('put down');
    }
  });
  await first.start({ userId: USER, spec: spec() });
  await wait(20);
  assert.equal(first.control({ userId: USER, runId: RUN, action: 'steer', payload: { instruction: 'and a dark mode' } }).ok, true);
  await first.shutdown();

  let had = null;
  const second = manager(db, { execute: async ({ steer }) => { steer.support(); had = steer.take(); return done('both'); } });
  db.lost = true;
  await second.sweep();
  await until(() => db.row.status === 'done', 'the reply to be made to the end');
  assert.deepEqual(had, ['and a dark mode']);
});

test('the steps the pages were shown are there again after a restart, as they were (Allen, 2026-12-28)', async () => {
  const db = database();
  const first = manager(db, {
    execute: async ({ onLive, onCheckpoint, signal }) => {
      // (Listened from the start: the server may be put down as soon as the note is written.)
      const putDown = new Promise((resolve) => signal.addEventListener('abort', resolve));
      onLive({ r: { answer: '', thought: { kind: 'model', ms: 0, ended: false }, sources: [], elapsedMs: 0 } });
      onLive({ th: 'Look it up', k: 'model' });
      onLive({ ev: { type: 'thought-end', ms: 2000, t: 2000 } });
      onLive({ ev: { type: 'searching', label: 'Searching', t: 2000 } });
      await onCheckpoint({ version: 1, text: '', toolTurns: [] });
      // (What comes after the note is made again, and is not there twice.)
      onLive({ th: 'half a thought', k: 'model' });
      await putDown;
      throw new Error('put down');
    }
  });
  await first.start({ userId: USER, spec: spec() });
  await until(() => db.row.checkpoint, 'the note');
  await first.shutdown();

  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let taken = null;
  const second = manager(db, { execute: async (args) => { taken = args; await gate; return done('done'); } });
  db.lost = true;
  await second.sweep();
  await until(() => taken, 'the run taken up');
  const seen = [];
  second.watch({ userId: USER, runId: RUN, send: (event) => seen.push(event), close() {} });
  assert.deepEqual(seen[0].r.events.map((event) => [event.type, event.text ?? event.ms ?? event.label]), [['stretch', 'Look it up'], ['thought-end', 2000], ['searching', 'Searching']]);
  release();
  await until(() => db.row.status === 'done', 'the reply to be made to the end');
});
