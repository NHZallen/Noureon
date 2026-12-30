import assert from 'node:assert/strict';
import test from 'node:test';

import { createMessageWriter } from '../../server/message-writer.js';

// A database whose writes are answered when the test says so, and a clock the test moves.
function harness() {
  const rows = [];
  const answers = [];
  const timers = [];
  let time = 1_000_000;
  const writer = createMessageWriter({
    store: { rpc: (_name, args) => new Promise((resolve, reject) => { rows.push({ status: args.p_row.status, text: args.p_row.parts[0].text }); answers.push({ resolve, reject }); }) },
    userId: 'u', conversationId: 'c', messageId: 'm', sequence: 1,
    now: () => time,
    setTimer: (callback, ms) => { timers.push({ callback, at: time + ms }); return timers.length; },
    clearTimer: () => { timers.length = 0; }
  });
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  return {
    writer, rows, settle,
    say: (text) => writer.update([{ text }]),
    async answer(index = rows.length - 1, ok = true) { answers[index][ok ? 'resolve' : 'reject'](new Error('no')); await settle(); },
    async pass(ms) { time += ms; for (const due of timers.filter((entry) => entry.at <= time)) { timers.splice(timers.indexOf(due), 1); due.callback(); } await settle(); }
  };
}

test('while a write is on its way nothing is queued behind it; what waits is the newest text, written once it is answered', async () => {
  const { say, rows, settle, answer, pass } = harness();
  say('a');
  await settle();
  for (const text of ['ab', 'abc', 'abcd']) { say(text); await pass(200); }
  assert.deepEqual(rows.map((row) => row.text), ['a']);
  await answer();
  assert.deepEqual(rows.map((row) => row.text), ['a', 'abcd']);
});

test('a write answered at once still waits for the pace', async () => {
  const { say, rows, settle, answer, pass } = harness();
  say('a');
  await settle();
  await answer();
  say('ab');
  await pass(100);
  assert.equal(rows.length, 1);
  await pass(200);
  assert.deepEqual(rows.map((row) => row.text), ['a', 'ab']);
});

test('a database that refuses a streaming write is not asked again at once', async () => {
  const { say, rows, settle, answer, pass } = harness();
  say('a');
  await settle();
  say('ab');
  await answer(0, false);
  assert.equal(rows.length, 1);
  await pass(300);
  assert.equal(rows.length, 2);
});

test('the end waits for the one write on its way and is written after it, and nothing streams afterwards', async () => {
  const { writer, say, rows, settle, answer, pass } = harness();
  say('a');
  await settle();
  say('ab');
  const done = writer.finish([{ text: 'all' }]);
  await settle();
  assert.equal(rows.length, 1);
  await answer();
  assert.deepEqual(rows.map((row) => [row.status, row.text]), [['streaming', 'a'], ['complete', 'all']]);
  await answer();
  await done;
  say('late');
  await pass(1000);
  assert.equal(rows.length, 2);
});
