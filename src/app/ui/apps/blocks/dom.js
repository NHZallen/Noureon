// Small helpers the blocks of an app share. Everything a model wrote ends up in `textContent`, in a number that was checked, or in a colour of our own list: never in markup.

const SVG = 'http://www.w3.org/2000/svg';

export const el = (tag, className = '', text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
export const svgEl = (tag, attributes = {}) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
};
export const button = (className = '', text) => {
  const node = el('button', className, text);
  node.type = 'button';
  return node;
};
/** A heading without the heading elements (the page gives those a weight of its own). */
export const headline = (className, level = 3) => {
  const node = el('div', className);
  node.setAttribute('role', 'heading');
  node.setAttribute('aria-level', level);
  return node;
};

export const num = (value, other = 0) => (value !== null && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value)) ? Number(value) : other);
export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
/** A number with the thousands marks of a language. */
export const figure = (value, digits, language) => new Intl.NumberFormat(language || undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
/** A length a model gave: a share of the whole (0 to 1, "40%") or a number of pixels. */
export const length = (value) => {
  if (typeof value === 'number') return value > 0 && value <= 1 ? `${value * 100}%` : `${clamp(value, 0, 900)}px`;
  return /^\d{1,3}(?:\.\d+)?%$/.test(value || '') ? value : '';
};
/** Sets a data attribute that is a switch: there ("1") or not there at all. */
export const flag = (node, name, on) => { if (on) node.dataset[name] = '1'; else delete node.dataset[name]; };
/** Text into a node that is hidden while it has none. */
export const fill = (node, text) => { node.textContent = text ?? ''; node.hidden = text === undefined || text === null || text === ''; };

export { calmMotion } from '../../waiting/calm-motion.js';

let ids = 0;
export const newId = () => `aa-${ids += 1}`;

/** One of the page's own line icons, by its path in an 18 by 18 box. */
export const mark = (path) => {
  const svg = svgEl('svg', { viewBox: '0 0 18 18', 'aria-hidden': 'true', class: 'aa-mark' });
  svg.append(svgEl('path', { d: path }));
  return svg;
};
export const MARKS = Object.freeze({ cross: 'M5 5l8 8M13 5l-8 8', less: 'M4.5 9h9', more: 'M4.5 9h9M9 4.5v9', back: 'M11 4.5L6.5 9l4.5 4.5', on: 'M7 4.5L11.5 9 7 13.5', down: 'M5 7.2l4 4 4-4', tick: 'M4.6 9.4l2.9 2.9 5.9-6.4' });

/** The little tick on what is chosen: no frame around a picture. */
export const chosenMark = () => { const node = el('i', 'aa-chosen'); node.append(mark(MARKS.tick)); return node; };

/** A value that is told as it changes. `units`: what it counts stands small beside the figure. */
export function counter(className = '', units = false) {
  const dom = el('span', `aa-num ${className}`.trim());
  let last = null;
  return {
    dom,
    set(value) {
      const text = String(value ?? '').replace(/(^|[^\d.])-0(\.0+)?(?![\d.])/g, '$10$2');
      if (text === last) return;
      last = text;
      const parts = units && /\d/.test(text) ? text.match(/[\d,.:%/+\u2212\u00a0\u202f-]+|[^\d,.:%/+\u2212\u00a0\u202f-]+/g) : [text];
      if (parts.length < 2) { dom.textContent = text; return; }
      dom.replaceChildren(...parts.map((part) => (/\d/.test(part) ? document.createTextNode(part) : el('small', '', part))));
    }
  };
}

/** The little line that stands for a line of a chart. */
export const swatch = (kind) => {
  const node = el('i', 'aa-swatch');
  node.dataset.kind = kind || '';
  node.hidden = !kind;
  return node;
};

/** A control with its name in front of it. */
export function labelled(className) {
  const root = el('div', className);
  const name = el('span', 'aa-label');
  root.append(name);
  return { root, label: (text) => fill(name, text) };
}

// An option may be a word, or something with a name and what it is worth.
export const optionLabel = (one) => String(one && typeof one === 'object' ? one.label ?? one.name ?? one[1] ?? one.value ?? one[0] ?? '' : one ?? '');
export const optionValue = (one) => (one && typeof one === 'object' ? one.value ?? one.id ?? one.key ?? one[0] ?? one.label ?? one.name : one);
export const sameOption = (one, value) => one === value || String(optionValue(one)) === String(value);

/** How wide a text is about, in pixels of the usual size: Chinese and the like take a whole square. */
export const textWidth = (text, wide = 15, narrow = 8.5) => [...String(text ?? '')].reduce((sum, letter) => sum + (letter > '\u2e80' ? wide : narrow), 0);

/**
 * A finger or a mouse that drags. A drag that goes sideways is ours, one that goes up or down stays the page's (`free`: both are ours). A tap counts when the finger leaves.
 * `move(event, start)`, `end(event, tapped)`, `tap(event, start)`.
 */
export function drag(node, { move, end = () => {}, tap = move, free = false }) {
  let start = null;
  let mine = false;
  const hold = () => { mine = true; node.dataset.held = '1'; };
  node.addEventListener('pointerdown', (event) => {
    if (start || event.button) return;
    start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    mine = false;
    node.setPointerCapture?.(event.pointerId);
    if (event.pointerType === 'mouse') { hold(); move(event, start); }
  });
  node.addEventListener('pointermove', (event) => {
    if (!start || event.pointerId !== start.id) return;
    if (!mine && (Math.abs(event.clientX - start.x) > 4 || (free && Math.abs(event.clientY - start.y) > 4))) hold();
    if (mine) move(event, start);
  });
  const stop = (event) => {
    if (!start || event.pointerId !== start.id) return;
    const tapped = !mine && event.type === 'pointerup';
    const from = start;
    start = null;
    delete node.dataset.held;
    if (tapped) tap(event, from);
    end(event, tapped);
    mine = false;
  };
  node.addEventListener('pointerup', stop);
  node.addEventListener('pointercancel', stop);
}

const INNER = 'a,button,input,select,textarea,.aa-touch';
const pressing = new WeakMap();
/** Makes anything something to press, with the keyboard too. `act` null: it is no longer. */
export function pressable(node, act) {
  const isButton = node.tagName === 'BUTTON';
  const before = pressing.get(node);
  if (!act) {
    if (before?.act) {
      before.act = null;
      node.classList.remove('aa-touch');
      if (!isButton) { node.removeAttribute('role'); node.removeAttribute('tabindex'); }
    }
    return;
  }
  if (before) {
    if (!before.act) dress(node, isButton);
    before.act = act;
    return;
  }
  const state = { act };
  pressing.set(node, state);
  dress(node, isButton);
  node.addEventListener('click', (event) => {
    if (state.act && event.target.closest?.(INNER) === node) state.act();
  });
  node.addEventListener('keydown', (event) => {
    if (!state.act || isButton || event.target !== node || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    state.act();
  });
}
function dress(node, isButton) {
  node.classList.add('aa-touch');
  if (!isButton) { node.setAttribute('role', 'button'); node.setAttribute('tabindex', '0'); }
}
/** What a press on it would do (for a finger that paints over a board). */
export const pressOf = (node) => pressing.get(node)?.act || null;

const steering = new WeakMap();
const ARROWS = Object.freeze({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' });
/** Up, down, left, right: a swipe on it, or the arrow keys while the person is in this app. `tell(way)`, null when it is no longer steered. */
export function steerable(node, tell) {
  const before = steering.get(node);
  if (before) { before.tell = tell || null; return; }
  if (!tell) return;
  const state = { tell };
  steering.set(node, state);
  node.style.touchAction = 'none';
  let from = null;
  const look = (event, least) => {
    if (!from) return;
    const [x, y] = [event.clientX - from[0], event.clientY - from[1]];
    if (Math.max(Math.abs(x), Math.abs(y)) < least) return;
    from = null;
    state.tell?.(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up');
  };
  node.addEventListener('pointerdown', (event) => { from = [event.clientX, event.clientY]; });
  node.addEventListener('pointermove', (event) => look(event, 26));
  node.addEventListener('pointerup', (event) => { look(event, 14); from = null; });
  node.addEventListener('pointercancel', () => { from = null; });
  const keys = (event) => {
    if (!node.isConnected) return;
    const way = ARROWS[event.key];
    const active = document.activeElement;
    if (!way || !state.tell || !node.closest('.answer-app')?.contains(active) || /^(?:INPUT|TEXTAREA|SELECT)$/.test(active.tagName) || active.getAttribute('role') === 'slider') return;
    event.preventDefault();
    state.tell(way);
  };
  // On the app, not on the page: it goes away with the app.
  queueMicrotask(() => node.closest('.answer-app')?.addEventListener('keydown', keys));
}
