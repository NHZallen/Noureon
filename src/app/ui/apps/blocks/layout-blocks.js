// The blocks that hold others: a card, rows and columns, a free surface, a board of squares.

import { inkOn, tone } from './colours.js';
import { button, clamp, counter, el, flag, length, MARKS, mark, num, pressable, pressOf, steerable } from './dom.js';
import { picture } from './icons.js';

const holder = (className) => () => { const dom = el('div', className); return { dom, slot: dom, set: () => {} }; };
const gapOf = (node, gap) => { node.dataset.gap = gap === 'small' ? 'small' : ''; };

export const LAYOUT_BLOCKS = {
  Stack: () => { const dom = el('div', 'aa-stack'); return { dom, slot: dom, set: (p) => gapOf(dom, p.gap) }; },
  Card: holder('aa-card'),
  List: holder('aa-list'),
  Divider: () => ({ dom: el('hr', 'aa-divider'), set: () => {} }),
  Row: (app) => {
    const dom = el('div', 'aa-row');
    const [name, side, inner, remove] = [el('span', 'aa-words'), counter('aa-side'), el('div', 'aa-row-in'), button('aa-remove')];
    dom.append(name, side.dom, inner);
    remove.append(mark(MARKS.cross));
    remove.setAttribute('aria-label', app.words.remove);
    let p = {};
    remove.onclick = () => app.press(p.onRemove);
    return {
      dom,
      slot: inner,
      set: (props) => {
        p = props;
        const [label, value] = [p.label ?? '', typeof p.value === 'object' ? '' : p.value ?? ''];
        flag(dom, 'spread', p.spread);
        name.textContent = label;
        name.hidden = label === '' && value === '';
        side.set(value);
        side.dom.hidden = value === '';
        if (p.onRemove) dom.append(remove); else remove.remove();
      }
    };
  },
  Columns: () => {
    const dom = el('div', 'aa-cols');
    return { dom, slot: dom, set: (p) => { dom.style.setProperty('--min', p.min ? `${clamp(num(p.min, 210), 40, 320)}px` : ''); gapOf(dom, p.gap); } };
  },
  Fold: () => {
    const dom = el('div', 'aa-fold');
    const head = button('aa-fold-head');
    const [name, note, clip, inner] = [el('span'), el('span', 'aa-note'), el('div', 'aa-fold-clip'), el('div', 'aa-fold-in')];
    head.append(name, note, mark(MARKS.down));
    clip.append(inner);
    dom.append(head, clip);
    const show = (open) => { flag(dom, 'open', open); head.setAttribute('aria-expanded', String(open)); inner.inert = !open; };
    head.onclick = () => show(!dom.dataset.open);
    show(false);
    return { dom, slot: inner, set: (p) => { name.textContent = p.label ?? p.title ?? ''; note.textContent = p.note ?? ''; } };
  },
  // A free block: a place, a surface, a colour. It answers to a finger when it has something to do.
  Box: (app) => {
    const dom = el('div', 'aa-box');
    return { dom, slot: dom, set: (p) => { dressBox(dom, p); pressable(dom, !p.disabled && p.onClick ? () => app.press(p.onClick) : null); if (p.onClick && p.selected !== undefined) dom.setAttribute('aria-pressed', String(Boolean(p.selected))); } };
  },
  Grid: (app) => {
    const dom = el('div', 'aa-grid');
    let held = false;
    let over = null;
    // With `drag` a finger that goes over the squares presses each one.
    const reach = (event) => {
      const node = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.aa-cell');
      if (!node || node === over || !dom.contains(node)) return;
      over = node;
      pressOf(node)?.();
    };
    dom.addEventListener('pointerdown', (event) => { if (!dom.dataset.drag) return; held = true; over = null; dom.setPointerCapture(event.pointerId); reach(event); });
    dom.addEventListener('pointermove', (event) => { if (held) reach(event); });
    for (const kind of ['pointerup', 'pointercancel']) dom.addEventListener(kind, () => { held = false; });
    dom.addEventListener('click', (event) => { if (dom.dataset.drag && event.detail) event.stopPropagation(); }, true);
    return {
      dom,
      slot: dom,
      set: (p) => {
        const n = clamp(Math.round(num(p.columns, 3)), 1, 40);
        const gap = clamp(num(p.gap, n > 12 ? 1 : n > 7 ? 3 : 6), 0, 24);
        const most = clamp(num(p.cell, n > 6 ? 64 : 72), 8, 160);
        dom.style.setProperty('--n', n);
        dom.style.gap = `${gap}px`;
        dom.style.maxWidth = `${n * most + (n - 1) * gap}px`;
        flag(dom, 'small', n > 9);
        flag(dom, 'tiny', n > 14);
        flag(dom, 'drag', p.drag);
        steerable(dom, p.onMove ? (way) => app.press(p.onMove, way) : null);
      }
    };
  },
  Cell: (app) => {
    const dom = button('aa-cell');
    const words = el('span');
    let icon = null;
    let shown = '';
    dom.append(words);
    return {
      dom,
      slot: words,
      set: (given) => {
        const p = given.fill === true ? { ...given, fill: given.color, color: undefined } : given;
        if ((p.icon || '') !== shown) {
          shown = p.icon || '';
          icon?.remove();
          icon = shown ? picture(shown) || picture('circle') : null;
          if (icon) dom.prepend(icon);
        }
        const none = p.fill === 'none';
        dom.style.background = none ? 'none' : p.fill ? tone(p.fill) : '';
        dom.style.color = p.color ? tone(p.color) : p.fill && !none ? inkOn(p.fill) : '';
        dom.style.borderRadius = p.round === 'full' || p.round === true ? '50%' : p.round !== undefined ? `${clamp(num(p.round), 0, 40)}px` : '';
        dom.style.gridColumn = p.span ? `span ${clamp(num(p.span), 1, 40)}` : '';
        dom.style.aspectRatio = p.ratio ? String(clamp(num(p.ratio), 0.2, 8)) : '';
        dom.style.setProperty('--dot', typeof p.dot === 'string' ? tone(p.dot, 'var(--aa-accent)') : 'var(--aa-accent)');
        dom.disabled = Boolean(p.disabled);
        flag(dom, 'still', !p.onClick);
        flag(dom, 'dot', p.dot);
        flag(dom, 'on', p.selected);
        dom.tabIndex = p.onClick ? 0 : -1;
        if (p.onClick) dom.setAttribute('aria-pressed', String(Boolean(p.selected))); else dom.removeAttribute('aria-pressed');
        if (p.label) dom.setAttribute('aria-label', p.label);
        pressable(dom, p.onClick && !p.disabled ? () => app.press(p.onClick) : null);
      }
    };
  }
};

const ROW_LEVELS = { top: 'flex-start', start: 'flex-start', bottom: 'flex-end', end: 'flex-end', stretch: 'stretch' };
function dressBox(dom, p) {
  const { style } = dom;
  const row = Boolean(p.row);
  const fill = p.fill === true ? 'var(--aa-soft)' : p.fill ? tone(p.fill) : '';
  const small = (value) => typeof value === 'number' && value > 1 && value < 72;
  const slim = small(p.width) || small(p.height);
  const surface = Boolean(fill || p.edge);
  const pad = p.pad === true ? 12 : p.pad;
  flag(dom, 'row', row);
  flag(dom, 'off', p.disabled);
  flag(dom, 'on', p.selected);
  flag(dom, 'edge', p.edge);
  flag(dom, 'soft', p.fill === true || p.fill === 'soft');
  style.setProperty('--edge', p.edge && p.edge !== true && p.edge !== 'line' ? tone(p.edge) : '');
  style.flexWrap = p.wrap ? 'wrap' : '';
  style.gap = `${clamp(num(p.gap, row ? 10 : 8), 0, 48)}px`;
  if (pad !== undefined) style.padding = `${clamp(num(pad), 0, 48)}px`;
  else if (!surface || small(p.width)) style.padding = '';
  else style.padding = small(p.height) ? '0 12px' : row && p.round ? '8px 14px' : '12px';
  style.background = fill;
  style.color = p.color ? tone(p.color) : fill ? inkOn(p.fill) : '';
  if (p.round === 'full' || (p.round === true && slim)) style.borderRadius = '999px';
  else if (p.round !== undefined) style.borderRadius = p.round === true ? '16px' : `${clamp(num(p.round), 0, 48)}px`;
  else style.borderRadius = surface ? (slim ? '8px' : '14px') : '';
  style.width = length(p.width);
  style.height = length(p.height);
  style.aspectRatio = p.ratio ? String(clamp(num(p.ratio), 0.2, 6)) : '';
  style.flex = p.grow ? `${num(p.grow, 1)} 1 0` : '';
  style.rotate = p.tilt ? `${clamp(num(p.tilt), -180, 180)}deg` : '';
  const along = p.justify || (row ? '' : p.align);
  style.justifyContent = p.spread ? 'space-between' : { center: 'center', end: 'flex-end' }[along] || '';
  style.justifyItems = row ? '' : { center: 'center', end: 'end' }[p.align] || '';
  style.textAlign = row ? '' : { center: 'center', end: 'right' }[p.align] || '';
  style.alignContent = !row && (p.middle || (p.align === 'center' && (p.height || p.ratio))) ? 'center' : '';
  style.alignItems = row ? ROW_LEVELS[p.level || p.align] || 'center' : '';
}
