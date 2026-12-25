// What the charts of NOU-256 are drawn with (docs/superpowers/specs/2026-12-24-new-charts-design.md). They are drawn in a picture 340 wide on a phone, so that their words are never
// smaller than about 12 px, and in a wider one where the reply is wider: the words keep their size and the chart fills the reply.
// Colours are classes (styles/charts-extended.css): f- fills, s- strokes. The accent is always the pure colour of the person's setting, never see-through and never mixed; everything else is a grey.
import { appendSvgElement, createSvgElement } from '../chart-utils.js';
import { estimateTextWidth } from '../chart-x-labels.js';

const PHONE_WIDTH = 340;
/** How many px a unit of a picture is at most: a picture that is not redrawn when its place gets wider stops there. */
const UNIT = 440 / PHONE_WIDTH;
/** How wide the picture is that is being drawn. */
export let WIDTH = PHONE_WIDTH;
/** The pictures drawn from now on are for a place of so many px (none said: a phone). */
export const drawFor = (px) => { WIDTH = Math.round(Math.max(PHONE_WIDTH, (Number(px) || 0) / UNIT)); };
export const widthOf = (svg) => Number(svg.getAttribute('viewBox').split(' ')[2]) || PHONE_WIDTH;
/** ...and from now on as wide as this one. */
export const drawLike = (svg) => { WIDTH = widthOf(svg); };
export const put = appendSvgElement;

const language = () => globalThis.document?.documentElement?.lang || 'zh-TW';
// The digits are all of one width here (tabular numbers), also the 1.
export const textWidth = (text, size = 13) => { const digits = String(text).replace(/\D/g, '').length; return (estimateTextWidth(String(text).replace(/\d/g, '')) / 14 + digits * 0.64) * size; };

/** The text, or as much of it as fits, with … */
export function fit(text, width, size = 13) {
  if (textWidth(text, size) <= width) return text;
  const characters = [...text];
  while (characters.length > 1 && textWidth(`${characters.join('').trimEnd()}…`, size) > width) characters.pop();
  return `${characters.join('').trimEnd()}…`;
}

/** The largest of these sizes in which the text fits, and the text (cut when it fits in none). */
export function sized(text, width, sizes) {
  const size = sizes.find((each) => textWidth(text, each) <= width) || sizes.at(-1);
  return [fit(text, width, size), size];
}

export const numberText = (value, digits = 2) => new Intl.NumberFormat(language(), { maximumFractionDigits: digits }).format(value).replace(/^-/, '−');
export const signedText = (value, digits = 1) => `${value > 0 ? '+' : ''}${numberText(value, digits)}`;
export const withUnit = (text, unit) => (!unit ? text : /^[%‰°′″]/.test(unit) ? `${text}${unit}` : `${text} ${unit}`);
export const amount = (value, unit, digits) => withUnit(numberText(value, digits), unit);

/** "25 days", in the language of the page. */
export const unitText = (value, unit) => new Intl.NumberFormat(language(), { style: 'unit', unit, unitDisplay: 'long', maximumFractionDigits: 1 }).format(value);
export const dateText = (time, options) => new Intl.DateTimeFormat(language(), { timeZone: 'UTC', ...options }).format(time);

export function createCanvas(document, name, height, options = {}) {
  return createSvgElement(document, 'svg', { class: `ac-chart-svg acx-svg acx-${name}`, viewBox: `0 0 ${WIDTH} ${Math.round(height * 10) / 10}`, role: 'group', 'aria-labelledby': options.labelledBy, style: `max-width: ${Math.round(WIDTH * UNIT)}px` });
}

export const words = (parent, x, y, text, { tone = 'ink', size = 13, anchor = 'start', className = '' } = {}) => put(parent, 'text', { x: round(x), y: round(y), 'font-size': size, 'text-anchor': anchor, class: `f-${tone}${className ? ` ${className}` : ''}` }, text);
export const dot = (parent, x, y, r, tone, extra = {}) => put(parent, 'circle', { cx: round(x), cy: round(y), r: round(r), class: `f-${tone}`, ...extra });
export const box = (parent, x, y, width, height, tone, extra = {}) => put(parent, 'rect', { x: round(x), y: round(y), width: round(Math.max(0, width)), height: round(Math.max(0, height)), class: `f-${tone}`, ...extra });
export const stroke = (parent, d, tone, width, extra = {}) => put(parent, 'path', { d, class: `acx-stroke s-${tone}`, 'stroke-width': width, ...extra });
export const round = (value) => Math.round(value * 100) / 100;
export const linePath = (points) => points.map(([x, y], index) => `${index ? 'L' : 'M'}${round(x)} ${round(y)}`).join('');

/** A part that says its name and value when it is pointed at. `values`: [[name, text]] or one text. */
export function mark(element, title, values = [], { focus = true } = {}) {
  const rows = Array.isArray(values) ? values : [['', values]];
  element.setAttribute('data-tip', JSON.stringify([title, ...rows]));
  element.setAttribute('aria-label', `${title}: ${rows.map(([name, value]) => (name ? `${name} ${value}` : value)).join(', ')}`);
  element.setAttribute('role', 'img');
  if (focus) element.setAttribute('tabindex', '0');
  return element;
}

export const scale = (min, max, from, to) => (value) => (max === min ? (from + to) / 2 : from + ((value - min) / (max - min)) * (to - from));

/** Places moved apart so that none is nearer than `gap` to the next, as near as possible to where they belong. */
export function spread(places, gap, low, high) {
  const order = places.map((place, index) => ({ place, index })).sort((a, b) => a.place - b.place);
  order.forEach((item, index) => { if (index) item.place = Math.max(item.place, order[index - 1].place + gap); });
  if (order.length) {
    const last = order.at(-1);
    last.place = Math.min(last.place, high);
    for (let index = order.length - 2; index >= 0; index -= 1) order[index].place = Math.min(order[index].place, order[index + 1].place - gap);
    if (order[0].place < low) { order[0].place = low; for (let index = 1; index < order.length; index += 1) order[index].place = Math.max(order[index].place, order[index - 1].place + gap); }
  }
  const result = [];
  order.forEach(({ place, index }) => { result[index] = place; });
  return result;
}

/** Names along the bottom: the first, the last, the ones in `important`, then as many of the others as there is room for. `entries`: [{ x, label }] from left to right. */
export function axisNames(svg, entries, y, { important = [], size = 12, max = 5 } = {}) {
  const shown = [];
  const place = (index) => {
    const entry = entries[index];
    if (!entry) return;
    const width = textWidth(entry.label, size);
    const x = Math.min(WIDTH - width / 2, Math.max(width / 2, entry.x));
    if (shown.every((other) => other.index !== index && (x + width / 2 + 16 <= other.x - other.width / 2 || x - width / 2 - 16 >= other.x + other.width / 2))) shown.push({ index, x, width, label: entry.label });
  };
  place(0);
  place(entries.length - 1);
  important.forEach(place);
  for (let step = max - 1; step > 1 && shown.length < max; step -= 1) for (let part = 1; part < step && shown.length < max; part += 1) place(Math.round((part * (entries.length - 1)) / step));
  shown.forEach((entry) => words(svg, entry.x, y, entry.label, { tone: 'muted', size, anchor: 'middle' }));
}

export const highlightOf = (chart, fallback) => new Set(chart.highlight?.length ? chart.highlight : fallback);
/** The one with the largest result; undefined when several have it (then none stands out by itself). */
export function largestBy(rows, measure) {
  const values = rows.map(measure);
  const top = Math.max(...values);
  return values.filter((value) => value === top).length === 1 ? rows[values.indexOf(top)] : undefined;
}
