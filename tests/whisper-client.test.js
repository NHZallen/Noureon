import assert from 'node:assert/strict';
import test from 'node:test';

import { createWorkerWhisper } from '../src/app/runtime/transcription/whisper-client.js';

// Whisper in a worker, seen from the page: the words and the progress come back; a stop ends the worker.

const fakeWorkers = () => {
  const made = [];
  const makeWorker = () => {
    const worker = { sent: [], ended: false, postMessage(message) { this.sent.push(message); }, terminate() { this.ended = true; } };
    made.push(worker);
    return worker;
  };
  return { made, makeWorker };
};
const audio = { mimeType: 'audio/wav', data: new Uint8Array(2) };

test('a call is answered by the worker, with the progress of the model', async () => {
  const { made, makeWorker } = fakeWorkers();
  const seen = [];
  const run = createWorkerWhisper({ size: 'base', onProgress: (event) => seen.push(event.progress), makeWorker });
  const words = run(audio, { language: 'zh' });
  assert.deepEqual({ ...made[0].sent[0], audio: undefined }, { id: 1, size: 'base', audio: undefined, language: 'zh' });
  made[0].onmessage({ data: { type: 'progress', event: { progress: 40 } } });
  made[0].onmessage({ data: { type: 'result', id: 1, text: '你好' } });
  assert.equal(await words, '你好');
  assert.deepEqual(seen, [40]);
  const failing = run(audio);
  made[0].onmessage({ data: { type: 'error', id: 2, message: 'no memory' } });
  await assert.rejects(failing, /no memory/);
  assert.equal(made.length, 1, 'the same worker, with its model, is asked again');
});

test('a stop ends the worker, unless another recording still waits for it; a worker that dies fails what waits', async () => {
  const { made, makeWorker } = fakeWorkers();
  const run = createWorkerWhisper({ size: 'base', makeWorker });
  const first = new AbortController();
  const stoppedCall = run(audio, { signal: first.signal });
  const other = run(audio);
  first.abort();
  await assert.rejects(stoppedCall, { name: 'AbortError' });
  assert.equal(made[0].ended, false);
  made[0].onerror({ message: 'out of memory' });
  await assert.rejects(other, /out of memory/);
  assert.equal(made[0].ended, true);
  const second = new AbortController();
  const alone = run(audio, { signal: second.signal });
  second.abort();
  await assert.rejects(alone, { name: 'AbortError' });
  assert.equal(made[1].ended, true, 'the model stops with its worker');
});

test('letting go of the model ends the worker once nothing waits for it', async () => {
  const { made, makeWorker } = fakeWorkers();
  const run = createWorkerWhisper({ size: 'base', makeWorker });
  const words = run(audio);
  run.dispose();
  assert.equal(made[0].ended, false, 'a recording still waits');
  made[0].onmessage({ data: { type: 'result', id: 1, text: 'a' } });
  await words;
  run.dispose();
  assert.equal(made[0].ended, true);
});
