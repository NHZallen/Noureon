// A free drawing: shapes a model places by number, that can move, be pressed and be dragged over. A shape is only ever numbers, a path of the plain kind, and a colour of our list.

import { createWaitingPath } from '../../waiting/waiting-shape.js';
import { inkOn, isOwnColour, tone } from './colours.js';
import { calmMotion, clamp, drag, el, fill, flag, newId, num, pressable, steerable, svgEl } from './dom.js';

const PATH = /^[\sMmLlHhVvCcSsQqTtAaZz\d.,eE+-]*$/;
const QUIET = ['ink', 'muted'];
const SHAPES = 'text,rect,circle,ellipse,path,polygon,polyline,line';
// Colours of surfaces: words in one of them cannot be read on the panel, and only by luck on something else.
const SURFACES = ['soft', 'line', 'shade', 'page'];
/** What `settle` has to know of a shape: the colour it lays under others, and which of its own colours are the page's ink. */
const facts = new WeakMap();

const shape = (tag, place) => (app) => {
  const dom = svgEl(tag, { 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });
  const closed = tag === 'rect' || tag === 'polygon';
  return {
    dom,
    set: (p) => {
      place(dom, p);
      dom.style.fill = p.fill ? tone(p.fill, 'none') : 'none';
      dom.style.stroke = p.stroke ? tone(p.stroke, 'none') : 'none';
      dom.style.filter = p.soft ? `blur(${clamp(num(p.soft), 0, 20)}px)` : '';
      dom.style.opacity = p.opacity !== undefined ? clamp(num(p.opacity, 1), 0, 1) : '';
      dom.setAttribute('stroke-width', closed ? num(p.strokeWidth ?? p.line, 1.5) : num(p.strokeWidth ?? p.line ?? p.width, 2));
      if (p.dash) dom.setAttribute('stroke-dasharray', '1 6'); else dom.removeAttribute('stroke-dasharray');
      facts.set(dom, { ground: isOwnColour(p.fill) || p.fill === 'accent' ? p.fill : '', inks: ['fill', 'stroke'].filter((key) => QUIET.includes(p[key])), usual: { fill: dom.style.fill, stroke: dom.style.stroke } });
      pressable(dom, p.onClick ? () => app.press(p.onClick) : null);
    }
  };
};
const numbers = (...names) => (node, p) => names.forEach((name) => node.setAttribute(name, num(p[name])));

// A point for `isPointInFill`: Safari before 26 only takes the one an svg makes itself, others take a DOMPoint.
const pointIn = (svg, x, y) => {
  if (!svg.createSVGPoint) return new DOMPoint(x, y);
  const point = svg.createSVGPoint();
  point.x = x;
  point.y = y;
  return point;
};

// Ink is light at night. Where it lies on something that has a colour of its own (white paper, a sand wall) it turns to what can be read there.
function settle(svg, paper) {
  const all = [...svg.querySelectorAll(SHAPES)].filter((node) => facts.has(node));
  const inked = all.filter((node) => facts.get(node).inks.length);
  if (!inked.length || all.length * inked.length > 9000) return;
  const grounds = all.filter((node) => facts.get(node).ground).reverse();
  const middle = (node) => {
    const matrix = node.getCTM?.();
    if (!matrix) return null;
    const box = node.tagName === 'text' ? { x: num(node.getAttribute('x')), y: num(node.getAttribute('y')) - 4, width: 0, height: 0 } : node.getBBox();
    return pointIn(svg, box.x + box.width / 2, box.y + box.height / 2).matrixTransform(matrix);
  };
  for (const node of inked) {
    const at = middle(node);
    if (!at) continue;
    const under = grounds.find((one) => {
      if (one === node || !(one.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
      const matrix = one.getCTM?.();
      return matrix && one.isPointInFill?.(at.matrixTransform(matrix.inverse()));
    });
    const ink = inkOn(under ? facts.get(under).ground : paper);
    const { inks, usual } = facts.get(node);
    for (const key of inks) node.style[key] = ink || usual[key];
  }
}

// A label without an anchor that stands exactly over the middle of the drawing or of a shape was meant to be centred there.
function centreLabels(svg, wide) {
  const loose = [...svg.querySelectorAll('text')].filter((node) => facts.get(node)?.loose);
  if (!loose.length) return;
  const middles = [wide / 2, ...[...svg.querySelectorAll('circle')].map((node) => num(node.getAttribute('cx'))), ...[...svg.querySelectorAll('rect')].map((node) => num(node.getAttribute('x')) + num(node.getAttribute('width')) / 2)];
  for (const node of loose) node.setAttribute('text-anchor', middles.some((middle) => Math.abs(middle - num(node.getAttribute('x'))) < 0.5) ? 'middle' : 'start');
}

function draw(app) {
  const dom = el('figure', 'aa-draw');
  const [name, svg] = [el('figcaption', 'aa-note'), svgEl('svg', { role: 'img' })];
  dom.append(svg, name);
  let p = {};
  let dragged = false;
  let paper = '';
  // While the model is still at the drawing a shape stands in its place, in the size the drawing will have; then it opens into the drawing.
  let waiting = null;
  const wait = () => {
    if (Boolean(p.awaited) === Boolean(waiting)) return;
    if (p.awaited) {
      waiting = svgEl('g', { transform: `translate(${wide() / 2} ${high() / 2}) scale(${Math.min(wide(), high()) / 150})` });
      waiting.append(createWaitingPath(document));
      svg.append(waiting);
      return;
    }
    const gone = waiting;
    waiting = null;
    if (calmMotion() || !gone.animate) { gone.remove(); return; }
    [...svg.children].forEach((node) => { if (node !== gone) node.animate([{ opacity: 0 }, {}], { duration: 420, easing: 'ease-out' }); });
    gone.firstElementChild.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.7)' }], { duration: 340, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'forwards' }).onfinish = () => gone.remove();
  };
  // A browser that cannot tell what lies under what: the ink stays the page's own.
  const ink = () => { try { settle(svg, paper); } catch { /* it can still be read almost everywhere */ } };
  // No picture, no empty frame; unless it is a sheet to draw on.
  const hideWhenEmpty = () => { dom.hidden = !p.awaited && !p.fill && !p.onDrag && !p.onMove && !svg.querySelector(SHAPES); };
  const [wide, high] = [() => num(p.width, 320) || 320, () => num(p.height, 200) || 200];
  // The words of a drawing keep their size however large it stands.
  const fit = () => { if (svg.clientWidth) svg.style.setProperty('--k', Math.max(wide() / svg.clientWidth, svg.clientHeight ? high() / svg.clientHeight : 0)); };
  new ResizeObserver(fit).observe(svg);
  const at = (event) => {
    const place = svg.getScreenCTM()?.inverse();
    if (!place) return;
    const { x, y } = pointIn(svg, event.clientX, event.clientY).matrixTransform(place);
    app.follow(p.onDrag, clamp(x, 0, wide()), clamp(y, 0, high()));
  };
  return {
    dom,
    slot: svg,
    set: (props) => {
      p = props;
      paper = isOwnColour(p.fill) ? p.fill : '';
      flag(dom, 'filled', p.fill);
      svg.style.maxWidth = p.fill ? '' : `${Math.min(420, Math.round(wide() * 1.3))}px`;
      dom.style.background = p.fill ? tone(p.fill) : '';
      svg.setAttribute('viewBox', `0 0 ${wide()} ${high()}`);
      svg.setAttribute('aria-label', p.label || p.name || '');
      fill(name, p.label);
      fit();
      steerable(svg, p.onMove ? (way) => app.press(p.onMove, way) : null);
      if (p.onDrag && !dragged) { dragged = true; svg.classList.add('aa-grab'); drag(svg, { move: at, free: true }); }
    },
    done: () => { wait(); hideWhenEmpty(); centreLabels(svg, wide()); if (svg.isConnected) ink(); else queueMicrotask(() => { if (svg.isConnected) ink(); }); }
  };
}

function group(app) {
  const dom = svgEl('g');
  const [slot, clip, round] = [svgEl('g'), svgEl('clipPath', { id: newId() }), svgEl('circle')];
  clip.append(round);
  dom.append(clip, slot);
  return {
    dom,
    slot,
    set: (p) => {
      const ms = p.smooth === true ? 300 : clamp(num(p.smooth), 0, 20000);
      dom.style.transform = `translate(${num(p.x)}px,${num(p.y)}px) rotate(${num(p.rotate)}deg) scale(${num(p.scale, 1)})`;
      dom.style.transition = ms ? `transform ${ms}ms ${ms > 1000 ? 'ease-in-out' : 'var(--ease-in-out)'}` : '';
      dom.style.opacity = p.opacity !== undefined ? clamp(num(p.opacity, 1), 0, 1) : '';
      pressable(dom, p.onClick ? () => app.press(p.onClick) : null);
      if (p.clip) { numbers('cx', 'cy', 'r')(round, p.clip); slot.setAttribute('clip-path', `url(#${clip.id})`); } else slot.removeAttribute('clip-path');
    }
  };
}

function label() {
  const dom = svgEl('text');
  return {
    dom,
    slot: dom,
    set: (p) => {
      const asked = p.tone ?? p.fill ?? p.color;
      const colour = SURFACES.includes(asked) ? 'muted' : asked;
      numbers('x', 'y')(dom, p);
      const anchor = p.anchor ?? p.textAnchor ?? { center: 'middle', right: 'end' }[p.align];
      dom.setAttribute('text-anchor', ['middle', 'end'].includes(anchor) ? anchor : 'start');
      dom.style.fontSize = `calc(${clamp(num(p.size, 13), 11, 28)}px * var(--k, 1))`;
      dom.style.fill = tone(colour, 'var(--aa-ink)');
      facts.set(dom, { loose: anchor === undefined, ground: '', inks: colour === undefined || QUIET.includes(colour) ? ['fill'] : [], usual: { fill: dom.style.fill } });
    }
  };
}

function corners(node, p) {
  const points = Array.isArray(p.points) ? p.points.flat(2) : String(p.points || '').split(/[\s,]+/);
  node.setAttribute('points', points.map((one) => num(typeof one === 'object' ? NaN : one)).join(' '));
}

export const DRAW_BLOCKS = {
  Draw: draw,
  Group: group,
  Label: label,
  Circle: shape('circle', numbers('cx', 'cy', 'r')),
  Ellipse: shape('ellipse', numbers('cx', 'cy', 'rx', 'ry')),
  Line: shape('line', numbers('x1', 'y1', 'x2', 'y2')),
  Rect: shape('rect', (node, p) => {
    numbers('x', 'y')(node, p);
    node.setAttribute('width', Math.max(0, num(p.width ?? p.w)));
    node.setAttribute('height', Math.max(0, num(p.height ?? p.h)));
    node.setAttribute('rx', num(p.round ?? p.r ?? p.rx));
  }),
  Path: shape('path', (node, p) => {
    node.setAttribute('d', PATH.test(p.d || '') ? p.d || '' : '');
    node.setAttribute('transform', `translate(${num(p.x)} ${num(p.y)})${p.flip ? ' scale(-1 1)' : ''}`);
  }),
  Poly: shape('polygon', corners),
  Polyline: shape('polyline', corners)
};
