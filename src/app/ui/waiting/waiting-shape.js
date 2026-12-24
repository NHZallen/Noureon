// The solid shape that stands where a picture will be: it turns from one form into the next as long as it is on the page. In the accent, never grey.

import { calmMotion } from './calm-motion.js';

const FORM_MS = 850;
const TURN = (2 * Math.PI) / 7;
const POINTS = 96;
const SVG = 'http://www.w3.org/2000/svg';

const lobes = (count, deep, sharp = 0) => (angle) => 1 + deep * Math.cos(count * angle) + sharp * Math.cos(2 * count * angle);
const FORMS = [
  () => 0.94, lobes(4, 0.13), lobes(5, 0.06, 0.012), lobes(8, 0.08),
  (angle) => 0.92 * (Math.cos(angle) ** 4 + Math.sin(angle) ** 4) ** -0.25,
  lobes(6, 0.12), lobes(3, 0.13, 0.025)
];
const spring = (part) => (part >= 1 ? 1 : 1 - Math.exp(-6 * part) * Math.cos(7 * part));

/** The outline at a moment, about 30 to each side of the middle. */
export function shapeAt(ms) {
  const step = Math.floor(ms / FORM_MS);
  const part = spring(ms / FORM_MS - step);
  const [from, to] = [FORMS[step % FORMS.length], FORMS[(step + 1) % FORMS.length]];
  const points = Array.from({ length: POINTS }, (_none, i) => {
    const angle = (i / POINTS) * 2 * Math.PI;
    const far = 27 * (from(angle) + (to(angle) - from(angle)) * part);
    const at = angle + (step + part) * TURN;
    return `${(far * Math.cos(at)).toFixed(2)} ${(far * Math.sin(at)).toFixed(2)}`;
  });
  return `M${points.join('L')}Z`;
}

const alive = new Set();
let running = false;
function turn(now) {
  const outline = shapeAt(now);
  for (const path of alive) if (path.isConnected) path.setAttribute('d', outline); else alive.delete(path);
  running = alive.size > 0;
  if (running) requestAnimationFrame(turn);
}

/** The shape as a path around 0 0, for a drawing. It moves from the next frame on, until it is taken off the page. */
export function createWaitingPath(document) {
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('class', 'waiting-shape-path');
  path.setAttribute('d', shapeAt(FORM_MS * 3));
  if (calmMotion() || typeof requestAnimationFrame !== 'function') return path;
  alive.add(path);
  if (!running) { running = true; requestAnimationFrame(() => requestAnimationFrame(turn)); }
  return path;
}

/** The shape by itself. */
export function createWaitingShape(document) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'waiting-shape');
  svg.setAttribute('viewBox', '-32 -32 64 64');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(createWaitingPath(document));
  return svg;
}
