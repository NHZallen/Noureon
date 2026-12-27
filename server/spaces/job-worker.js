// The room of one background program of a space (docs/superpowers/specs/2026-12-27-spaces-design.md, §6), in a thread of its own: QuickJS (a JavaScript engine made into WebAssembly) with the program of a
// model in it. The program has no files, no network, no process and no timers: what it can do is the object `space` (src/shared/spaces/space-client.js), whose calls go out to job-room.js. The thread is ended
// from outside when the time is over, and a program that turns in circles is stopped by the engine.

import { parentPort, workerData } from 'node:worker_threads';
import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';

import { SPACE_CLIENT } from '../../src/shared/spaces/space-client.js';

const ROOM_BYTES = 64 * 1024 * 1024;
const STACK_BYTES = 512 * 1024;
/** How long it may compute without waiting for anything. */
const TURN_MS = 5000;
const MOST_LINES = 40;

const { program, boot } = workerData;
const quick = await newQuickJSWASMModuleFromVariant(variant);
const runtime = quick.newRuntime();
runtime.setMemoryLimit(ROOM_BYTES);
runtime.setMaxStackSize(STACK_BYTES);
let turnEnds = 0;
const begin = () => { turnEnds = Date.now() + TURN_MS; };
runtime.setInterruptHandler(() => Date.now() > turnEnds);
const vm = runtime.newContext();
const lines = [];
let isOver = false;

const wordsOf = (error) => {
  const what = error && typeof error === 'object' ? `${error.name || 'Error'}: ${error.message ?? ''}` : String(error);
  // (The lines the program is wrapped in are not the model's.)
  const at = /<program>:(\d+)/.exec(String(error?.stack || ''));
  return `${what}${at ? ` (line ${Math.max(1, Number(at[1]) - 1)})` : ''}`.slice(0, 380);
};
const finish = (result) => { if (!isOver) parentPort.postMessage({ done: true, lines, ...result }); isOver = true; };

const waiting = new Map();
/** What is waiting in the program goes on, after something it waited for has come. */
const goOn = () => {
  begin();
  const step = runtime.executePendingJobs();
  if (step.error) { const error = vm.dump(step.error); step.error.dispose(); finish({ error: wordsOf(error) }); } else step.dispose?.();
  // (Nothing it asked for is still to come, and it is not at its end: it waits for something that never happens.)
  if (!waiting.size) finish({ error: 'It waits for something that never comes.' });
};

let calls = 0;
const callOut = vm.newFunction('$call', (name, args) => {
  const promise = vm.newPromise();
  calls += 1;
  waiting.set(calls, promise);
  parentPort.postMessage({ id: calls, name: vm.getString(name), args: JSON.parse(vm.getString(args)) });
  return promise.handle;
});
vm.setProp(vm.global, '$call', callOut);
callOut.dispose();
const log = vm.newFunction('$log', (line) => { if (lines.length < MOST_LINES) lines.push(vm.getString(line).slice(0, 500)); });
vm.setProp(vm.global, '$log', log);
log.dispose();
const over = vm.newFunction('$over', (error) => { finish(vm.typeof(error) === 'undefined' ? {} : { error: wordsOf(vm.dump(error)) }); });
vm.setProp(vm.global, '$over', over);
over.dispose();

parentPort.on('message', ({ id, value, error }) => {
  const promise = waiting.get(id);
  if (!promise) return;
  waiting.delete(id);
  if (error !== undefined) {
    const handle = vm.newError(String(error));
    promise.reject(handle);
    handle.dispose();
  } else {
    const handle = vm.newString(JSON.stringify(value ?? null));
    promise.resolve(handle);
    handle.dispose();
  }
  promise.dispose();
  goOn();
});

const run = (code, name) => {
  begin();
  const result = /** @type {any} */ (vm.evalCode(code, name));
  if (result.error) { const error = vm.dump(result.error); result.error.dispose(); finish({ error: wordsOf(error) }); return false; }
  result.value.dispose();
  return true;
};
const ready = run(`${SPACE_CLIENT}
const space = makeSpace(${JSON.stringify(boot)}, (name, args) => $call(name, JSON.stringify(args === undefined ? {} : args)).then(JSON.parse));
const console = Object.fromEntries(['log', 'info', 'warn', 'error', 'debug'].map((kind) => [kind, (...all) => $log(all.map((one) => (typeof one === 'string' ? one : JSON.stringify(one))).join(' '))]));
0`, '<room>');
if (ready && run(`(async () => {\n${program}\n})().then(() => $over(undefined), (error) => $over(error instanceof Error ? error : new Error(String(error))));0`, '<program>')) goOn();
