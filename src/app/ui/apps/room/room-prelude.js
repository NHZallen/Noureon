/* global $zoneHours, $words, $language */
// Runs INSIDE the closed room (QuickJS), in front of the program a model wrote: the engine is given the TEXT of the function below (`ROOM_PRELUDE`). So nothing in it may use
// anything from outside of it: no import, no name of this module, nothing of a page. It knows nothing of a page either: it hands out a tree of names, values and numbered callbacks,
// and page code draws it.
//
// The hooks work the way models know them from React: states belong to the component that made them, effects run after the drawing.

function prelude() {
  // The engine has no languages of its own. Numbers and dates are put into words by the page's Intl (`$words`), in the language of the page when the program names none.
  (() => {
    const words = (kind, value, language, options) => $words(kind, Number(value), Array.isArray(language) ? String(language[0] || '') : String(language || ''), JSON.stringify(options || {}));
    const date = (kind) => function toWords(language, options) { return words(kind, this.getTime(), language, options); };
    Number.prototype.toLocaleString = function toLocaleString(language, options) { return words('number', this, language, options); };
    Date.prototype.toLocaleDateString = date('date');
    Date.prototype.toLocaleTimeString = date('time');
    Date.prototype.toLocaleString = date('moment');
    const formatter = (kind) => function Formatter(language, options) {
      const format = (value) => words(kind, value === undefined ? Date.now() : value, language, options);
      return { format, formatToParts: (value) => [{ type: 'literal', value: format(value) }], resolvedOptions: () => ({ locale: language || $language, timeZone: 'UTC' }) };
    };
    globalThis.Intl = { NumberFormat: formatter('number'), DateTimeFormat: formatter('date') };
  })();

  // How many hours a place is ahead of UTC today, summer time included.
  const zoneHours = (zone) => $zoneHours(String(zone));

  // ---- what the person has set, as plain JSON and back ----
  // `$` marks what JSON has no word for. What cannot be kept (a function, something of a class) throws, and its cell begins anew.
  const pack = (value, deep = 0) => {
    if (value === undefined) return { $: 'none' };
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) ? value : { $: 'number', v: String(value) };
    if (typeof value !== 'object' || deep > 30) throw new TypeError('it cannot be kept');
    const list = (items) => {
      const out = items.map((item) => pack(item, deep + 1));
      // A board is mostly the same few squares again and again: so many times this one.
      const runs = [];
      for (const item of out) { if (runs.length && item !== null && typeof item !== 'object' && runs[runs.length - 1][1] === item) runs[runs.length - 1][0] += 1; else runs.push([1, item]); }
      return runs.length * 3 < out.length ? { $: 'runs', v: runs } : out;
    };
    if (Array.isArray(value)) return list(value);
    if (value instanceof Date) return { $: 'date', v: value.getTime() };
    if (value instanceof Set) return { $: 'set', v: list([...value]) };
    if (value instanceof Map) return { $: 'map', v: [...value].map(([key, item]) => [pack(key, deep + 1), pack(item, deep + 1)]) };
    const kind = Object.getPrototypeOf(value);
    if (kind !== Object.prototype && kind !== null) throw new TypeError('it cannot be kept');
    const entries = Object.keys(value).map((key) => [key, pack(value[key], deep + 1)]);
    return '$' in value ? { $: 'object', v: entries } : Object.fromEntries(entries);
  };
  const unpack = (value) => {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(unpack);
    switch (value.$) {
      case undefined: return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, unpack(item)]));
      case 'none': return undefined;
      case 'number': return Number(value.v);
      case 'runs': return value.v.flatMap(([times, item]) => Array.from({ length: times }, () => unpack(item)));
      case 'date': return new Date(value.v);
      case 'set': return new Set(unpack(value.v));
      case 'map': return new Map(value.v.map(([key, item]) => [unpack(key), unpack(item)]));
      case 'object': return Object.fromEntries(value.v.map(([key, item]) => [key, unpack(item)]));
      default: throw new TypeError('it was not kept by this room');
    }
  };

  // `keepWords`: the program writes about NaN or Infinity itself (a lesson on JavaScript), so they stay. `kept`: what an earlier room of the same program gave (`keep`).
  globalThis.createRoom = function createRoom(program, { keepWords = false, kept = null } = {}) {
    const newFrame = (path = '') => ({ path, cells: [], kids: {}, seen: 0 });
    const root = newFrame();
    let frame = root; // the component being drawn
    let at = 0; // which of its hooks is next
    let turn = 0; // which drawing this is
    let counts = {}; // how many of each component the current one has drawn so far
    let calls = [];
    let earlier = []; // the callbacks of the drawings before this one: a press may come from a picture that is just being replaced
    let ticks = [];
    let effects = [];
    let wishes = [];
    let waits = [];
    let waitCount = 0;
    let dirty = false;
    let drawing = false;

    const same = (one, other) => Array.isArray(one) && Array.isArray(other) && one.length === other.length && one.every((item, i) => Object.is(item, other[i]));

    // ---- hooks ----
    const useState = (first) => {
      const { cells } = frame;
      const place = at++;
      if (!(place in cells)) {
        const before = kept?.cells?.[frame.path];
        cells[place] = { value: before && place in before ? unpack(before[place]) : typeof first === 'function' ? first() : first };
      }
      const cell = cells[place];
      cell.set ||= (next) => { cell.value = typeof next === 'function' ? next(cell.value) : next; dirty = true; };
      return [cell.value, cell.set];
    };
    const useReducer = (reduce, first, make) => {
      const [value, set] = useState(() => (make ? make(first) : first));
      return [value, (action) => set((now) => reduce(now, action))];
    };
    const useRef = (first) => useState(() => ({ current: first }))[0];
    const useMemo = (make, on) => {
      const cell = useRef(null);
      if (!cell.current || !same(cell.current.on, on)) cell.current = { on, value: make() };
      return cell.current.value;
    };
    const useCallback = (fn) => fn;
    const useEffect = (fn, on) => {
      const { cells } = frame;
      const place = at++;
      const before = cells[place];
      if (before && on && same(before.on, on)) return;
      effects.push(() => {
        before?.end?.();
        const end = fn();
        cells[place] = { effect: true, on, end: typeof end === 'function' ? end : null };
      });
    };
    // Time passes outside: the page's side knocks every so many milliseconds and says how long it has been.
    const useTick = (fn, ms) => { ticks.push({ fn, ms: typeof ms === 'number' && ms > 0 ? Math.max(30, ms) : null }); };

    // ---- what the program would like the page to do: only a press or a tick can wish, drawing cannot ----
    const wish = (what) => { if (!drawing && wishes.length < 40) wishes.push(what); };
    const sound = (hz, ms = 200, after = 0) => wish({ sound: [Number(hz), Number(ms), Number(after)] });
    const say = (text, language) => wish({ say: [String(text).slice(0, 400), String(language || '')] });
    const copy = (text) => wish({ copy: String(text).slice(0, 20000) });
    const ask = (text) => wish({ ask: String(text).slice(0, 4000) });
    const alert = (text) => wish({ note: String(text).slice(0, 300) });

    // ---- what a model reaches for out of habit, in a form that cannot leave the room ----
    const wait = (fn, ms, every, more) => {
      const long = Math.max(0, Number(ms) || 0);
      waitCount += 1;
      waits.push({ id: waitCount, run: () => fn(...more), left: long, every: every ? Math.max(30, long) : 0 });
      return waitCount;
    };
    const stopWait = (id) => { waits = waits.filter((one) => one.id !== id); };
    // The clock of the program goes on where it stood: what it measures from it is still so long ago.
    const born = Date.now() - (Number(kept?.clock) || 0);
    const makeStore = () => {
      const kept = {};
      return {
        getItem: (key) => (key in kept ? kept[key] : null),
        setItem: (key, value) => { kept[key] = String(value).slice(0, 200000); },
        removeItem: (key) => { delete kept[key]; },
        clear: () => Object.keys(kept).forEach((key) => delete kept[key])
      };
    };
    const silent = () => {};
    const own = {
      useState, useReducer, useRef, useMemo, useCallback, useEffect, useLayoutEffect: useEffect, useTick, sound, say, copy, ask, alert,
      setTimeout: (fn, ms, ...more) => wait(fn, ms, false, more),
      setInterval: (fn, ms, ...more) => wait(fn, ms, true, more),
      requestAnimationFrame: (fn) => wait(() => fn(Date.now() - born), 30, false, []),
      clearTimeout: stopWait, clearInterval: stopWait, cancelAnimationFrame: stopWait,
      performance: { now: () => Date.now() - born },
      localStorage: makeStore(), sessionStorage: makeStore(),
      navigator: { clipboard: { writeText: (text) => { copy(text); return Promise.resolve(); } }, vibrate: () => false, language: $language },
      console: { log: silent, info: silent, warn: silent, error: silent, debug: silent },
      zoneHours,
      React: { useState, useReducer, useRef, useMemo, useCallback, useEffect, useLayoutEffect: useEffect }
    };

    // ---- the tree ----
    // 1.405456737852613 is a slip of the machine, and NaN is its word for "cannot be worked out": neither is for a person to read.
    const tidy = (text) => (keepWords ? text : text.replace(/(^|[^\w])-?(?:NaN|Infinity)(?=\W|$)/g, '$1—'))
      .replace(/\d+\.\d{7,}/g, (number) => String(Number(Number(number).toFixed(2))));
    // What was left out (`{more > 0 && <Text>…}`) is not in the list, but what comes after it says where it was written (`at`), so that the page knows it again.
    const flat = (list, first = 0) => {
      const out = [];
      const add = (item, place, deep) => {
        if (item === null || item === undefined || item === false || item === true) return;
        if (Array.isArray(item) && deep < 9) { item.forEach((one, i) => add(one, `${place}.${one?.at ?? i}`, deep + 1)); return; }
        if (typeof item !== 'object') { out.push(tidy(String(item))); return; }
        const { at: _old, ...rest } = item;
        out.push(place === String(out.length) && !first ? rest : { ...rest, at: place });
      };
      list.forEach((item, i) => add(item, String(first + i), 0));
      return out;
    };

    // A component of the program's own: drawn at once, with states of its own (found again by its key, or by being the third Seat of its parent).
    const component = (type, props, children) => {
      const name = type.name || 'Part';
      counts[name] = (counts[name] || 0) + 1;
      const id = `${name}:${props.key ?? counts[name]}`;
      const [parent, place, seen] = [frame, at, counts];
      frame = parent.kids[id] ||= newFrame(`${parent.path}/${id}`);
      frame.seen = turn;
      at = 0;
      counts = {};
      try { return type({ ...props, children: children.length > 1 ? children : children[0] }); } finally { frame = parent; at = place; counts = seen; }
    };
    // `<Row label="Shedding" value={<Bar … />} />`: a block given where words go is drawn with what stands inside of its owner.
    const isBlock = (one) => (Array.isArray(one) ? one.some(isBlock) : Boolean(one) && typeof one === 'object' && 't' in one && 'c' in one);
    const WORDS = ['label', 'title', 'text', 'value', 'note', 'aside'];
    const element = (type, given, ...children) => {
      const inside = typeof type === 'string' && type !== 'Fragment' && given ? WORDS.filter((key) => isBlock(given[key])) : [];
      if (inside.length) return element(type === 'Item' ? 'Row' : type, Object.fromEntries(Object.entries(given).filter(([key]) => !inside.includes(key))), ...inside.map((key) => given[key]), ...children);
      const props = given || {};
      if (type === 'Fragment') return flat(children);
      if (typeof type === 'function') return component(type, props, children);
      const out = {};
      // (`onClick` without anything, the way the guide lists what a block takes, is no press.)
      for (const key in props) if (typeof props[key] !== 'function') { if (!/^on[A-Z]/.test(key)) out[key] = props[key]; } else if (key !== 'format') out[key] = { call: calls.push(props[key]) - 1, turn };
      // The `format` of a slider is asked for the value shown now: the tree carries words only.
      if (typeof props.format === 'function') out.shown = String(props.format(props.value));
      for (const key of ['value', 'note', 'shown', 'aside', 'label']) if (typeof out[key] === 'string') out[key] = tidy(out[key]);
      return { t: String(type), p: out, c: flat(children) };
    };

    const endUnseen = (one) => {
      if (one.seen !== turn && one !== root) one.cells.forEach((cell) => { if (cell?.effect && cell.on !== null) { cell.end?.(); cell.end = null; cell.on = null; } });
      Object.values(one.kids).forEach(endUnseen);
    };
    const draw = (again = 0) => {
      turn += 1;
      frame = root;
      at = 0;
      counts = {};
      if (!again) earlier = [{ turn: turn - 1, calls }, ...earlier].slice(0, 4);
      calls = [];
      ticks = [];
      effects = [];
      dirty = false;
      drawing = true;
      const tree = [];
      try {
        let count = 0;
        const back = program(element, (item) => { tree.push(...flat([item], count)); count += 1; }, own);
        if (back) tree.push(...flat([back], count));
      } finally { drawing = false; }
      endUnseen(root);
      const due = effects;
      effects = [];
      due.forEach((run) => run());
      return dirty && again < 8 ? draw(again + 1) : tree;
    };
    const changed = () => (dirty ? draw() : null);

    // A press or a tick that breaks is taken back: the states are what they were before it, and the app goes on from there.
    let undo = null;
    const statesNow = () => {
      const all = [];
      const walk = (one) => { one.cells.forEach((cell) => { if (cell && 'value' in cell) all.push([cell, cell.value]); }); Object.values(one.kids).forEach(walk); };
      walk(root);
      return () => all.forEach(([cell, value]) => { cell.value = value; });
    };
    const attempt = (run) => {
      undo = statesNow();
      run();
      const tree = changed();
      undo = null;
      return tree;
    };

    const passTime = (ms) => {
      waits.forEach((one) => { one.left -= ms; });
      const due = waits.filter((one) => one.left <= 0);
      due.forEach((one) => { if (one.every) one.left = one.every; else stopWait(one.id); });
      due.forEach((one) => one.run());
    };

    return {
      draw,
      changed,
      // A press on a picture that has been replaced meanwhile goes to the same place of the new one when nothing was added or taken away, else to what it was.
      call: (id, from, ...args) => {
        const old = from === turn ? null : earlier.find((one) => one.turn === from);
        const list = old && old.calls.length !== calls.length ? old.calls : calls;
        return attempt(() => list[id]?.(...args));
      },
      /** How often each clock wants to be knocked at (null: it stands still). The last one is for the delays, when there are any. */
      ticks: () => [...ticks.map((one) => one.ms), ...(waits.length ? [Math.max(30, Math.min(...waits.map((one) => one.left)))] : [])],
      tick: (index, passed) => {
        return attempt(() => { if (index >= ticks.length) passTime(passed); else if (ticks[index].ms !== null) ticks[index].fn(passed); });
      },
      /** After an error: back to before the press or the tick that broke. */
      restore: () => {
        if (!undo) return null;
        undo();
        undo = null;
        wishes = [];
        return draw();
      },
      wishes: () => wishes.splice(0),
      /** All that is remembered: `{ clock, cells: { place of the component: { number of the hook: value } } }`. */
      keep: () => {
        const cells = {};
        const walk = (one) => {
          one.cells.forEach((cell, place) => {
            if (!cell || !('value' in cell)) return;
            try { (cells[one.path] ||= {})[place] = pack(cell.value); } catch { /* begins anew */ }
          });
          Object.values(one.kids).forEach(walk);
        };
        walk(root);
        return { clock: Date.now() - born, cells };
      }
    };
  };
}

export const ROOM_PRELUDE = `(${prelude.toString()})();`;
