// Before an app is shown it is tried in a room of its own: it is drawn, its time passes, and everything that can be pressed is pressed, one after the other. What the person would
// run into later is found here, in about a tenth of a second.

import { BLOCK_NAMES } from './app-compiler.js';

/** How many presses are tried, and how long the trying may take (a slow app is shown rather than kept waiting). */
const PRESSES = 90;
const CHECK_MS = 1200;

const isNode = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Every element of a picture, those in the cells of a table too. */
export function eachElement(tree, visit) {
  for (const node of tree || []) {
    if (!isNode(node)) continue;
    visit(node);
    eachElement(node.c, visit);
    if (node.t === 'Table') eachElement([...(node.p.rows || []), node.p.total || []].flat(3), visit);
  }
}

/** What a block looks for on the web. */
function findsIn(type, props) {
  if (type === 'Photo') return [props.find ?? props.alt ?? props.label].filter(isWords);
  if (type === 'Media') return [props.find].filter(isWords);
  return type === 'Timeline' || type === 'Compare' ? (Array.isArray(props.items) ? props.items : []).map((item) => item?.find).filter(isWords) : [];
}
/** What the check itself typed into a field. */
const TRIED = /\babc\b|\b999\b/;
const isWords = (value) => typeof value === 'string' && Boolean(value.trim());

/** The words of a picture the person can read. */
function shownWords(tree) {
  const words = [];
  const add = (value) => { if (typeof value === 'string') words.push(value); else if (Array.isArray(value)) value.forEach(add); else if (isNode(value) && !value.t) Object.values(value).forEach(add); };
  for (const node of tree || []) if (typeof node === 'string') words.push(node);
  eachElement(tree, (node) => {
    (node.c || []).forEach((child) => { if (typeof child === 'string') words.push(child); });
    for (const [key, value] of Object.entries(node.p || {})) if (!['key', 'icon', 'd', 'points', 'fill', 'color', 'tone', 'find'].includes(key)) add(value);
  });
  return words.join('\n');
}

/** Steps through a list so that neighbours are not pressed one after the other, and every one is reached whatever its length is. */
const strideFor = (length) => [7, 5, 3].find((step) => length % step !== 0) || 1;

const worth = (option) => (isNode(option) ? option.value ?? option.id ?? option.key ?? option.label ?? option.name : Array.isArray(option) ? option[0] : option);

/** Where a slider is put: both ends, where it stands, and places between, each on a step. */
function placesOf({ min = 0, max = 100, step = 1, value }) {
  const [low, high, by] = [Number(min) || 0, Number(max) || 0, Number(step) || 1];
  const between = [0.1, 0.25, 0.5, 0.75, 0.9].map((part) => Number((low + Math.round(((high - low) * part) / by) * by).toFixed(6)));
  // Always in the same order, wherever it stands: the walk through the presses then comes by every place.
  return [...new Set([low, high, Number(value) || 0, ...between])].sort((one, other) => one - other);
}

/** What can be pressed in a picture: [the name of the block, its callback, what it is given]. */
export function pressesOf(tree) {
  const list = [];
  eachElement(tree, ({ t, p = {} }) => {
    const add = (name, ...args) => { if (p[name]?.call !== undefined) list.push({ block: t, to: p[name], args }); };
    if (t === 'Slider' || t === 'Stepper') placesOf(p).forEach((value) => add('onChange', value));
    else if (t === 'Choice' || t === 'Select') (Array.isArray(p.options) ? p.options : []).forEach((option) => add('onChange', worth(option)));
    else if (t === 'Field') {
      const tried = { number: [0, 999], date: ['2027-01-05'] }[p.type] || ['', 'abc'];
      tried.forEach((value) => add('onChange', value));
      add('onEnter');
    } else if (t === 'Check') add('onChange', !p.checked);
    else if (t === 'Order') add('onChange', [...(p.items || [])].reverse());
    else if (t === 'Calendar') add('onChange', '2026-12-28');
    else if (t === 'Table') add('onRow', 0);
    else if (t === 'Chart') [0, (p.data?.length || 1) - 1, null].forEach((index) => add('onPoint', index));
    add('onDrag', 40, 60);
    ['left', 'right', 'up', 'down'].forEach((way) => add('onMove', way));
    add('onRemove');
    if (!p.disabled) add('onClick');
  });
  return list;
}

const BROKEN = /(?:^|[^\w'"`$])(undefined|\[object \w+\])(?=$|[^\w'"`])/;

/** The word a person should never see in a picture ("undefined", "[object Object]"), unless the program writes it on purpose (`written`: its texts). */
export function brokenWord(tree, written = '') {
  const found = BROKEN.exec(shownWords(tree))?.[1];
  return found && !written.includes(found) ? found : '';
}

/**
 * Tries an app. `open()` gives a fresh room with it. Throws an error with `step` (what was being done) when something breaks.
 * Resolves with what was learned: `{ tree, blocks, finds }`, the first picture, the blocks it is made of, and the words of every picture of the web that came by, those of the first picture first.
 */
export function tryApp(open, { written = '', now = () => performance.now() } = {}) {
  const until = now() + CHECK_MS;
  let step = 'draw';
  const room = open();
  try {
    const first = room.draw();
    const blocks = new Set();
    let shows = false;
    eachElement(first, (node) => { blocks.add(node.t); shows = true; });
    if (!shows && !first.some((node) => typeof node === 'string' && node.trim())) throw new Error('the app draws nothing');
    const finds = new Set();
    const look = (tree) => { eachElement(tree, ({ t, p = {} }) => findsIn(t, p).forEach((words) => { if (!TRIED.test(words) || TRIED.test(written)) finds.add(words); })); const word = brokenWord(tree, written); if (word) throw new Error(`the person sees "${word}"`); };
    look(first);
    let tree = first;
    for (let turn = 0; turn < PRESSES && now() < until; turn += 1) {
      const presses = pressesOf(tree);
      const press = presses[(turn * strideFor(presses.length)) % (presses.length || 1)];
      const pictures = [];
      if (press) {
        step = `press ${press.block}`;
        pictures.push(room.call(press.to.call, press.to.turn, press.args));
      }
      room.ticks().forEach((ms, index) => {
        for (let knock = 0; ms !== null && knock < 4 && index < room.ticks().length; knock += 1) {
          step = 'time';
          pictures.push(room.tick(index, turn % 9 ? ms : 1500));
        }
      });
      room.wishes();
      for (const picture of pictures) if (picture) { tree = picture; look(picture); }
      if (!presses.length && !room.ticks().length) break;
    }
    return { tree: first, blocks: [...blocks].filter((name) => BLOCK_NAMES.includes(name)), finds: [...finds] };
  } catch (error) {
    throw Object.assign(new Error(error.message), { step });
  } finally {
    room.end();
  }
}
