// Puts the picture of an app (a tree of names and values, app-engine.js) on the page and keeps what is there already: a block that stays keeps its focus, its place in a scroll and
// the finger on it. Nothing in the tree is ever read as markup.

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

/** `{ show(tree) }` for a place on the page. */
export function createTreeView(root, app) {
  const make = (type, key) => {
    if (type === TEXT) return { type, key, dom: document.createTextNode('') };
    const node = { type, key, kids: [], ...BLOCKS[type](app) };
    if (node.dom instanceof HTMLElement) node.dom.classList.add('aa-in');
    return node;
  };
  const patch = (parent, before, given, inside) => {
    const items = inside === 'List' ? given : withLists(given);
    const left = new Map();
    for (const node of before) { const id = `${node.type}|${node.key}`; if (!left.has(id)) left.set(id, node); }
    const next = items.map((item, index) => {
      const type = typeOf(item);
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
