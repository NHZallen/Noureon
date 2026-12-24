// The closed room itself: QuickJS (a JavaScript engine made into WebAssembly) with the program of a model in it. The program has no page, no network, no store and no account
// to reach: what it can do is in room-prelude.js, and the only things given in from outside are two functions that put numbers and time zones into words.
//
// Every run may take RUN_MS, a room may hold ROOM_BYTES; what goes over is stopped by the engine, and the page goes on.

import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { roomFunction } from './app-compiler.js';
import { ROOM_PRELUDE } from './room-prelude.js';

export const RUN_MS = 2000;
const PAUSE_MS = 500;
const ROOM_BYTES = 32 * 1024 * 1024;
const STACK_BYTES = 256 * 1024;
/** A picture larger than this is no answer to anyone. */
const TREE_CHARS = 2_000_000;

const OF_KIND = {
  date: { dateStyle: 'medium' },
  time: { timeStyle: 'short' },
  moment: { dateStyle: 'medium', timeStyle: 'short' }
};

// Making a formatter costs more than using it, and a program that draws thirty times a second asks for the same few again and again.
const formatters = new Map();
function formatterFor(kind, locale, options) {
  const key = `${kind}|${locale}|${JSON.stringify(options)}`;
  if (!formatters.has(key)) {
    if (formatters.size > 200) formatters.clear();
    const shape = kind === 'number' || Object.keys(options).some((name) => name !== 'timeZone' && name !== 'hour12') ? options : { ...OF_KIND[kind], ...options };
    formatters.set(key, kind === 'number' ? new Intl.NumberFormat(locale, shape) : new Intl.DateTimeFormat(locale, shape));
  }
  return formatters.get(key);
}

/** A number or a moment in words of a language, as the program asked for it; never an error (a wrong option is what models write too). */
export function inWords(kind, value, language, options, pageLanguage) {
  for (const [locale, asked] of [[language || pageLanguage, options], [pageLanguage, options], [pageLanguage, {}]]) {
    try { return formatterFor(kind, locale, asked).format(value); } catch { /* the next one is plainer */ }
  }
  return String(value);
}

/** How many hours a time zone is ahead of UTC at a moment. */
export function zoneHours(zone, now = new Date()) {
  const minute = Math.floor(now.getTime() / 60000) * 60000;
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(minute).map((one) => [one.type, Number(one.value)]));
    return (Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - minute) / 3_600_000;
  } catch { return 0; }
}

/** The engine: `variant` is the compiled QuickJS. */
export async function createAppEngine({ variant, now = () => performance.now() }) {
  const quick = await newQuickJSWASMModuleFromVariant(variant);

  /** A room with a compiled program (app-compiler.js) in it. Every call gives plain values back, or throws what the program threw. */
  return function openRoom({ program, keepWords = false }, { language = 'en', kept = null } = {}) {
    const runtime = quick.newRuntime();
    runtime.setMemoryLimit(ROOM_BYTES);
    runtime.setMaxStackSize(STACK_BYTES);
    // The time a run has taken. A long gap between two looks at the clock is a phone that was put away, not the program: it does not count.
    let spent = 0;
    let last = 0;
    const begin = () => { spent = 0; last = now(); };
    runtime.setInterruptHandler(() => {
      const at = now();
      if (at - last < PAUSE_MS) spent += at - last;
      last = at;
      return spent > RUN_MS;
    });
    const vm = runtime.newContext();

    const fail = (handle) => {
      const error = vm.dump(handle);
      handle.dispose();
      throw new Error(`${error?.name || 'Error'}: ${error?.message ?? error}`);
    };
    const run = (code) => {
      begin();
      const result = vm.evalCode(code);
      if (result.error) fail(result.error);
      const value = vm.dump(result.value);
      result.value.dispose();
      return value;
    };
    const ask = (code) => {
      const text = run(`JSON.stringify(${code} ?? null)`);
      if (text.length > TREE_CHARS) throw new Error('RangeError: the app draws too much');
      return JSON.parse(text);
    };
    // Promises of the program settle after the run that made them, and may change what is shown.
    const settle = (tree) => {
      if (!runtime.hasPendingJob()) return tree;
      begin();
      const done = runtime.executePendingJobs(200);
      if (done.error) fail(done.error); else done.dispose?.();
      return ask('room.changed()') || tree;
    };
    const give = (name, fn) => { const handle = vm.newFunction(name, fn); vm.setProp(vm.global, name, handle); handle.dispose(); };
    give('$zoneHours', (zone) => vm.newNumber(zoneHours(vm.getString(zone))));
    give('$words', (kind, value, locale, options) => vm.newString(inWords(vm.getString(kind), vm.getNumber(value), vm.getString(locale), JSON.parse(vm.getString(options)), language)));

    let open = true;
    const end = () => { if (!open) return; open = false; vm.dispose(); runtime.dispose(); };
    try {
      run(`const $language = ${JSON.stringify(language)};\n${ROOM_PRELUDE}\nconst room = createRoom(${roomFunction(program)}, { keepWords: ${Boolean(keepWords)}, kept: ${JSON.stringify(kept)} }); 0`);
    } catch (error) { end(); throw error; }
    return {
      draw: () => settle(ask('room.draw()')),
      /** Presses callback `id` of the picture `from`. The new picture, or null when nothing changed. */
      call: (id, from, args) => settle(ask(`room.call(${Number(id)}, ${Number(from)}, ...${JSON.stringify(args)})`)),
      /** After an error: the picture from before the press or the tick that broke. */
      restore: () => ask('room.restore()'),
      ticks: () => ask('room.ticks()'),
      tick: (index, passed) => settle(ask(`room.tick(${Number(index)}, ${Number(passed)})`)),
      wishes: () => ask('room.wishes()'),
      /** What the person has set, to open a room of the same program with (`kept`). */
      keep: () => ask('room.keep()'),
      end
    };
  };
}
