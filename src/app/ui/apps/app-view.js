// Puts the picture of an app (a tree of names and values, app-engine.js) on the page and keeps what is there already: a block that stays keeps its focus, its place in a scroll and
// the finger on it. Nothing in the tree is ever read as markup.

import { DRAW_BLOCKS } from './blocks/draw-blocks.js';
import { BLOCKS } from './blocks/index.js';
import { createSteady } from './steady.js';

const TEXT = '#';
const isRow = (item) => item?.t === 'Check' || item?.t === 'Item';

/** The items with the place each was written at (`at`: the room says it where something before it was left out): what comes after a line that is not there this time is still the same. */
const placed = (items) => items.map((item, index) => ({ item, at: String(item?.at ?? index) }));
/** Rows to tick or to read that came without their list get one. */
function withLists(items) {
  const out = [];
  let list = null;
  let count = 0;
  for (const one of items) {
    if (!isRow(one.item)) { list = null; out.push(one); continue; }
    if (!list) { list = { t: 'List', p: { key: `list${count += 1}` }, c: [] }; out.push({ item: list, at: one.at }); }
    list.c.push({ ...one.item, at: one.at });
  }
  return out;
}

const typeOf = (item) => {
  if (typeof item === 'string') return TEXT;
  if (Object.hasOwn(BLOCKS, item?.t)) return item.t;
  return /^[a-z]/.test(item?.t || '') ? 'Inline' : 'Stack';
};

const textIn = (item) => (typeof item === 'string' ? item : (item?.c || []).map(textIn).join(''));
const holdsShapes = (item) => (item?.c || []).some((one) => Object.hasOwn(DRAW_BLOCKS, one?.t) || holdsShapes(one));
/** In a drawing only its own shapes can be seen: words of another kind become a label, and what only holds others a group. */
const drawnTypeOf = (item) => {
  if (typeof item === 'string') return TEXT;
  if (item?.t !== 'Draw' && Object.hasOwn(DRAW_BLOCKS, item?.t)) return item.t;
  const isWords = ['Text', 'Heading', 'Title', 'Badge', 'Inline'].includes(typeOf(item)) && !holdsShapes(item);
  return textIn(item).trim() && (isWords || item.c.every((one) => typeof one === 'string')) ? 'Label' : 'Group';
};
/** A picture whose name is the title right under it does not say it twice. */
const saidBelow = (item, next) => item?.t === 'Photo' && ['Title', 'Heading'].includes(next?.t) && Boolean(item.p?.label) && textIn(next).trim() === String(item.p.label).trim();
const isDrawing = (parent) => parent.namespaceURI === 'http://www.w3.org/2000/svg';

/** `{ show(tree) }` for a place on the page. */
export function createTreeView(root, app) {
  const isWhole = !app.steady;
  const steady = app.steady ||= createSteady(root);
  const make = (type, key) => {
    if (type === TEXT) return { type, key, dom: document.createTextNode('') };
    const node = { type, key, kids: [], ...BLOCKS[type](app) };
    if (node.dom instanceof HTMLElement) node.dom.classList.add('aa-in');
    return node;
  };
  const patch = (parent, before, given, inside) => {
    const drawing = isDrawing(parent);
    const all = placed(inside === 'Label' ? [given.map(textIn).join('')] : given);
    const items = inside === 'Label' || inside === 'List' || drawing ? all : withLists(all);
    const left = new Map();
    for (const node of before) if (!node.gone) { const id = `${node.type}|${node.key}`; if (!left.has(id)) left.set(id, node); }
    const next = items.map(({ item, at }, index) => {
      const type = drawing ? drawnTypeOf(item) : typeOf(item);
      const key = item?.p?.key ?? `at${at}`;
      const id = `${type}|${key}`;
      const node = left.get(id) || make(type, key);
      left.delete(id);
      Object.assign(node, { place: Number.parseInt(at, 10), listed: at.includes('.') });
      if (steady.isAway(node)) steady.comesBack(node);
      if (type === TEXT) { if (node.dom.data !== item) node.dom.data = item; return node; }
      // One block that cannot be drawn (a browser without something it needs) leaves the others as they are.
      try {
        node.set(saidBelow(item, items[index + 1]?.item) ? { ...item.p, words: false } : item.p || {});
        if (node.slot) node.kids = patch(node.slot, node.kids, item.c || [], type);
        node.done?.();
      } catch (error) { console.error(`The block ${type} of an app could not be drawn.`, error); }
      return node;
    });
    const kept = new Set(next);
    for (const node of before) {
      if (kept.has(node) || node.gone) continue;
      // Nothing stands where it stood: the program left it out for this value, and may write it again for the next.
      if (drawing || !steady.keeps(node) || next.some((one) => one.place === node.place)) { steady.leave(node); continue; }
      if (!steady.isAway(node)) steady.goes(node);
      const after = next.findIndex((one) => one.place > node.place);
      next.splice(after < 0 ? next.length : after, 0, node);
    }
    let place = parent.firstChild;
    for (const node of next) {
      if (node.dom === place) { place = place.nextSibling; continue; }
      parent.insertBefore(node.dom, place);
    }
    return next;
  };
  // A block fades in once, not again each time the app is put into a new place.
  root.addEventListener('animationend', (event) => { if (event.animationName === 'aa-in') event.target.classList.remove('aa-in'); });
  let kids = [];
  const show = (tree) => { kids = patch(root, kids, tree || [], ''); };
  return { show: isWhole ? (tree) => steady.during(() => show(tree)) : show };
}
