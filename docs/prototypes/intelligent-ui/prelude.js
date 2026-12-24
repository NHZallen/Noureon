// Runs inside the closed room, together with the program of the model. It knows nothing of a page: it hands out a tree of names, values and numbered callbacks.
// The engine of the room has no languages of its own: numbers get their commas here, for both ways of asking.
if (typeof Intl === 'undefined') {
  const write = (value, options = {}) => {
    const percent = options.style === 'percent'; const money = options.style === 'currency'; const least = options.minimumFractionDigits ?? 0; const most = Math.max(least, options.maximumFractionDigits ?? (percent || money ? 0 : 3)); const number = Number(value) * (percent ? 100 : 1);
    if (!Number.isFinite(number)) return String(number);
    const [whole, rest = ''] = Math.abs(number).toFixed(most).split('.'); let tail = rest; while (tail.length > least && tail.endsWith('0')) tail = tail.slice(0, -1);
    const sign = number < 0 && Number(number.toFixed(most)) !== 0 ? '-' : ''; const mark = money ? { TWD: '$', USD: '$', JPY: '¥', EUR: '€', GBP: '£' }[options.currency] || '' : '';
    return `${sign}${mark}${options.useGrouping === false ? whole : whole.replace(/\B(?=(\d{3})+$)/g, ',')}${tail ? `.${tail}` : ''}${percent ? '%' : ''}`;
  };
  Number.prototype.toLocaleString = function (language, options) { return write(this, options); };
  globalThis.Intl = { NumberFormat: function (language, options) { return { format: (value) => write(value, options) }; } };
}
// How many hours a place is ahead of UTC today, summer time included. The closed engine has no clocks of the world: the page answers there.
const zoneHours = globalThis.$zoneHours || ((zone) => { const now = new Date(); now.setSeconds(0, 0); const part = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now).map((one) => [one.type, Number(one.value)])); return (Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute) - now.getTime()) / 36e5; });
function createRoom(program) {
  let cells = [], at = 0, calls = [], dirty = false, ticks = [], wishes = [], drawing = false;
  const useState = (first) => {
    const place = at++;
    if (!(place in cells)) cells[place] = typeof first === 'function' ? first() : first;
    return [cells[place], (next) => { cells[place] = typeof next === 'function' ? next(cells[place]) : next; dirty = true; }];
  };
  // Time passes outside: the page knocks every so many milliseconds and says how long it has been.
  const useTick = (fn, ms) => { ticks.push({ fn, ms: typeof ms === 'number' && ms > 0 ? Math.max(30, ms) : null }); };
  // What the program would like the page to do. Only something that was pressed or a tick can wish, drawing cannot.
  const wish = (what) => { if (!drawing && wishes.length < 40) wishes.push(what); };
  const sound = (hz, ms = 200, after = 0) => wish({ sound: [Number(hz), Number(ms), Number(after)] }); const say = (text, language) => wish({ say: [String(text).slice(0, 400), String(language || '')] });
  // What a model reaches for out of habit, in a form that cannot leave the room: delays are knocks of the clock too, a store is one of the states.
  let waits = []; let count = 0; const wait = (fn, ms, every, more) => { count += 1; const long = Math.max(0, Number(ms) || 0); waits.push({ id: count, fn: () => fn(...more), left: long, every: every ? Math.max(30, long) : 0 }); return count; }; const stopWait = (id) => { waits = waits.filter((one) => one.id !== id); };
  const kept2 = {}; const store = { getItem: (key) => (key in kept2 ? kept2[key] : null), setItem: (key, value) => { kept2[key] = String(value).slice(0, 200000); }, removeItem: (key) => { delete kept2[key]; }, clear: () => Object.keys(kept2).forEach((key) => delete kept2[key]) };
  const born = Date.now(); const own = { setTimeout: (fn, ms, ...more) => wait(fn, ms, false, more), setInterval: (fn, ms, ...more) => wait(fn, ms, true, more), requestAnimationFrame: (fn) => wait(() => fn(Date.now() - born), 30, false, []), clearTimeout: stopWait, clearInterval: stopWait, cancelAnimationFrame: stopWait, performance: { now: () => Date.now() - born }, localStorage: store, sessionStorage: store, navigator: { clipboard: { writeText: (text) => { wish({ copy: String(text) }); return { then: (fn) => { fn?.(); return { catch: () => {} }; }, catch: () => {} }; } }, vibrate: () => false, language: 'zh-TW' }, alert: (text) => wish({ note: String(text).slice(0, 300) }), ask: (text) => wish({ ask: String(text) }), copy: (text) => wish({ copy: String(text) }), useCallback: (fn) => fn, console: { log: () => {}, warn: () => {}, error: () => {} } };
  // An effect runs after the drawing when what it depends on has changed.
  let after = []; const useEffect = (fn, on) => { const place = at++; const before = cells[place]; if (!before || !on || on.length !== before.on?.length || on.some((one, i) => !Object.is(one, before.on[i]))) after.push(() => { before?.end?.(); const end = fn(); cells[place] = { on, end: typeof end === 'function' ? end : null }; }); }; own.useEffect = useEffect; own.useLayoutEffect = useEffect;
  const useMemo = (make) => make();
  const useRef = (first) => useState(() => ({ current: first }))[0];
  // 1.405456737852613 is a slip of the machine, not a number anyone wants to read.
  const short = (text) => text.replace(/\d+\.\d{7,}/g, (number) => String(Number(Number(number).toFixed(2))));
  const flat = (list) => list.flat(9).filter((item) => item !== null && item !== undefined && item !== false && item !== true).map((item) => (typeof item === 'object' ? item : Number.isNaN(item) ? '—' : short(String(item).replace(/^-?Infinity(?=\W|$)|-?\bNaN\b/g, '—'))));
  const h = (type, props, ...children) => {
    if (typeof type === 'function') return type({ ...props, children });
    const out = {};
    for (const key in props) out[key] = typeof props[key] === 'function' && key !== 'format' ? { call: calls.push(props[key]) - 1 } : props[key];
    // A slider's `format` is asked for the value shown now; the tree carries words only.
    if (typeof props.format === 'function') { out.shown = String(props.format(props.value)); delete out.format; }
    // What cannot be worked out is a dash, never the machine's word for it.
    for (const key of ['value', 'note', 'shown', 'aside']) if (typeof out[key] === 'string') out[key] = short(out[key].replace(/-?\b(NaN|Infinity)\b/g, '—'));
    return { t: type, p: out, c: flat(children) };
  };
  const draw = (again = 0) => { at = 0; calls = []; ticks = []; dirty = false; drawing = true; after = []; const tree = []; try { program(h, (item) => tree.push(...flat([item])), useState, useMemo, useRef, useTick, sound, say, own); } finally { drawing = false; } const todo = after; after = []; todo.forEach((one) => one()); if (dirty && again < 8) return draw(again + 1); return tree; };
  own.React = { useState, useMemo, useRef, useEffect, useCallback: own.useCallback };
  const pass = (ms) => { waits.forEach((one) => { one.left -= ms; }); const due = waits.filter((one) => one.left <= 0); due.forEach((one) => { if (one.every) one.left = one.every; else stopWait(one.id); }); due.forEach((one) => one.fn()); };
  // What the person has set, to go back to: states are replaced, never changed in place.
  const kept = []; const keep = () => kept.push(cells.slice()) - 1; const restore = (id) => { cells = kept[id].slice(); return draw(); };
  return { draw, keep, restore, call: (id, ...args) => { calls[id]?.(...args); return dirty ? draw() : null; }, ticks: () => [...ticks.map((one) => one.ms), ...(waits.length ? [Math.max(30, Math.min(...waits.map((one) => one.left)))] : [])], tick: (k, passed) => { if (k < ticks.length) ticks[k].fn(passed); else pass(passed); return dirty ? draw() : null; }, wishes: () => wishes.splice(0) };
}
