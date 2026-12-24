// Puts the picture of an app (a tree of names and values, app-engine.js) on the page and keeps what is there already: a block that stays keeps its focus, its place in a scroll and
// the finger on it. Nothing in the tree is ever read as markup.

import { DRAW_BLOCKS } from './blocks/draw-blocks.js';
import { BLOCKS } from './blocks/index.js';

const TEXT = '#';
const isRow = (item) => item?.t === 'Check' || item?.t === 'Item';

/** Rows to tick or to read that came without their list get one. */
function withLists(items) {
  const out = [];
  let list = null;
  for (const item of items) {
    if (!isRow(item)) { list = null; out.push(item); continue; }
    if (!list) { list = { t: 'List', p: {}, c: [] }; out.push(list); }
    list.c.push(item);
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
const isDrawing = (parent) => parent.namespaceURI === 'http://www.w3.org/2000/svg';

/** `{ show(tree) }` for a place on the page. */
export function createTreeView(root, app) {
  const make = (type, key) => {
    if (type === TEXT) return { type, key, dom: document.createTextNode('') };
    const node = { type, key, kids: [], ...BLOCKS[type](app) };
    if (node.dom instanceof HTMLElement) node.dom.classList.add('aa-in');
    return node;
  };
  const patch = (parent, before, given, inside) => {
    const drawing = isDrawing(parent);
    const items = inside === 'Label' ? [given.map(textIn).join('')] : inside === 'List' || drawing ? given : withLists(given);
    const left = new Map();
    for (const node of before) { const id = `${node.type}|${node.key}`; if (!left.has(id)) left.set(id, node); }
    const next = items.map((item, index) => {
      const type = drawing ? drawnTypeOf(item) : typeOf(item);
      const key = item?.p?.key ?? `at${index}`;
      const id = `${type}|${key}`;
      const node = left.get(id) || make(type, key);
      left.delete(id);
      if (type === TEXT) { if (node.dom.data !== item) node.dom.data = item; return node; }
      // One block that cannot be drawn (a browser without something it needs) leaves the others as they are.
      try {
        node.set(item.p || {});
        if (node.slot) node.kids = patch(node.slot, node.kids, item.c || [], type);
        node.done?.();
      } catch (error) { console.error(`The block ${type} of an app could not be drawn.`, error); }
      return node;
    });
    const kept = new Set(next);
    for (const node of before) if (!kept.has(node)) node.dom.remove();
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
  return { show: (tree) => { kids = patch(root, kids, tree || [], ''); } };
}
