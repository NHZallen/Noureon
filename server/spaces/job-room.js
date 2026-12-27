// Runs the background program of a space (job-worker.js: a closed JavaScript engine in a thread of its own) and does for it what it asks. The time, the number of things it may ask for and the thread's memory
// are limited here. Nothing it does can break the server: a program that fails, hangs or fills its memory gives back what went wrong.

import { Worker } from 'node:worker_threads';

export const JOB_LIMITS = Object.freeze({ runMs: 90_000, calls: 200, workers: 4 });

const WORKER = new URL('./job-worker.js', import.meta.url);

/** `limits` as JOB_LIMITS. Returns `run({ program, boot, call, signal })` → { ok, error, lines, calls }; `call(name, args)` answers what the program asks for (plain values). Never throws. */
export function createJobRoom({ limits = JOB_LIMITS, makeWorker = (options) => new Worker(WORKER, options) } = {}) {
  let running = 0;
  const line = [];
  const enter = () => (running < limits.workers ? (running += 1, Promise.resolve()) : new Promise((resolve) => line.push(resolve)));
  const leave = () => { const next = line.shift(); if (next) next(); else running -= 1; };

  return async function run({ program, boot, call, signal = null }) {
    await enter();
    try {
      return await new Promise((resolve) => {
        let calls = 0;
        let over = false;
        const worker = makeWorker({ workerData: { program, boot }, resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16 }, stdout: true, stderr: true, env: {} });
        const end = (result) => {
          if (over) return;
          over = true;
          clearTimeout(timer);
          signal?.removeEventListener?.('abort', stop);
          void worker.terminate();
          resolve({ ok: !result.error, error: '', lines: [], ...result, calls });
        };
        const stop = () => end({ error: 'It was stopped.' });
        const timer = setTimeout(() => end({ error: `It took longer than ${Math.round(limits.runMs / 1000)} seconds.` }), limits.runMs);
        if (signal?.aborted) { stop(); return; }
        signal?.addEventListener?.('abort', stop, { once: true });
        worker.on('message', async (message) => {
          if (message.done) { end({ error: message.error || '', lines: message.lines || [] }); return; }
          calls += 1;
          const reply = (answer) => { if (!over) worker.postMessage({ id: message.id, ...answer }); };
          if (calls > limits.calls) { reply({ error: `A run may ask for ${limits.calls} things at most.` }); return; }
          try {
            reply({ value: await call(message.name, message.args) });
          } catch (error) {
            reply({ error: String(error?.message || 'It could not be done.').slice(0, 300) });
          }
        });
        worker.on('error', (/** @type {any} */ error) => end({ error: String(error?.message || 'The program broke off.').slice(0, 300) }));
        worker.on('exit', () => end({ error: 'The program broke off.' }));
      });
    } finally {
      leave();
    }
  };
}
