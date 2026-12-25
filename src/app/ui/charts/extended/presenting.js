// Ways to look at the same numbers: other views of the parts of a whole, a line told in steps, a line read with the finger, a sentence whose words light up bars, a table with small pictures.
// Nothing here changes the numbers. What a chart shows at first is drawn by `render`; `attach` gives a figure on the page its behaviour (also one that came back as HTML), and finds
// everything it needs in the figure and in `chart`.
import { getRuntimeText } from '../../../runtime/i18n/runtime-texts.js';
import { linkedParts } from '../../../../shared/charts/chart-schema-extended.js';
import { getSvgPointerPoint } from '../chart-interactions.js';
import { seriesColor } from '../chart-legend.js';
import { amount, axisNames, box, createCanvas, dot, drawLike, fit, linePath, mark, numberText, put, round, scale, signedText, spread, stroke, textWidth, WIDTH, widthOf, words } from './kit.js';
import { createSpark } from './spark.js';

const text = (key) => getRuntimeText(globalThis.document?.documentElement?.lang, key);
function make(document, tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}
function button(document, className, label) {
  const node = make(document, 'button', className, label);
  node.type = 'button';
  return node;
}

// ----- breakdown: the same parts as sizes, as shares, as a stack

const VIEW_NAMES = { compare: 'chartViewCompare', share: 'chartViewShare', stack: 'chartViewStack' };
const ROW = 40;
const breakdownHeight = (count) => Math.max(count * ROW, 72 + count * 28, 210);

// Every part of the picture has its place in per cent and pixels, so it needs no measuring and moves by itself when the view changes.
function placeBreakdown(article, chart, view) {
  const { data } = chart;
  const total = data.reduce((sum, row) => sum + row.value, 0);
  const top = Math.max(...data.map((row) => row.value));
  const height = breakdownHeight(data.length);
  // The names get what they need, up to a third or so; the bars what is left beside their numbers.
  const nameWidth = Math.round(Math.min(132, Math.max(...data.map((row) => textWidth(row.label, 14)))) + 14);
  const numberWidth = Math.round(Math.max(...data.map((row) => textWidth(amount(row.value, chart.unit), 14))) + 14);
  const barWidth = (row) => `(100% - ${nameWidth + numberWidth}px) * ${(row.value / top).toFixed(4)}`;
  const set = (node, style) => Object.assign(node.style, style);
  let before = 0;
  const middles = [];
  data.forEach((row) => { const share = row.value / total; middles.push((before + share / 2) * height); before += share; });
  const beside = spread(middles, 21, 10, height - 10);
  before = 0;
  data.forEach((row, index) => {
    const share = row.value / total;
    const find = (name) => article.querySelector(`.acx-part-${name}[data-part="${index}"]`);
    const [bar, name, value, key] = [find('bar'), find('name'), find('value'), find('key')];
    const line = view === 'compare' ? index * ROW + 17 : view === 'share' ? 86 + index * 28 : beside[index];
    if (view === 'compare') set(bar, { left: `${nameWidth}px`, top: `${index * ROW + 2}px`, width: `calc(${barWidth(row)} + 2px)`, height: '30px' });
    if (view === 'share') set(bar, { left: `${before * 100}%`, top: '0px', width: `calc(${share * 100}% - 2px)`, height: '52px' });
    if (view === 'stack') set(bar, { left: '0%', top: `${before * height}px`, width: '46%', height: `${Math.max(1, share * height - 2)}px` });
    set(name, { top: `${line}px`, left: view === 'compare' ? '0%' : view === 'share' ? '18px' : 'calc(46% + 14px)', maxWidth: view === 'compare' ? `${nameWidth - 6}px` : view === 'share' ? '70%' : `calc(54% - ${numberWidth + 16}px)` });
    set(value, view === 'compare' ? { top: `${line}px`, left: `calc(${nameWidth + 10}px + ${barWidth(row)})`, transform: 'translate(0, -50%)' } : { top: `${line}px`, left: '100%', transform: 'translate(-100%, -50%)' });
    set(key, { top: `${line}px`, opacity: view === 'share' ? '1' : '0' });
    value.textContent = view === 'share' ? amount(share * 100, '%', 1) : amount(row.value, chart.unit);
    before += share;
  });
  article.querySelectorAll('.acx-view').forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.view === view)));
}

export function renderBreakdown(document, chart) {
  const root = make(document, 'div', 'acx acx-breakdown');
  const views = make(document, 'div', 'acx-views');
  Object.entries(VIEW_NAMES).forEach(([view, key]) => {
    const node = button(document, 'acx-view', chart.views?.find((item) => item.view === view)?.label || text(key));
    node.dataset.view = view;
    views.append(node);
  });
  const stage = make(document, 'div', 'acx-stage');
  stage.style.height = `${breakdownHeight(chart.data.length)}px`;
  chart.data.forEach((row, index) => {
    const parts = [make(document, 'div', 'acx-part-bar'), make(document, 'i', 'acx-part-key'), make(document, 'span', 'acx-part-name', row.label), make(document, 'span', 'acx-part-value')];
    parts.forEach((node) => { node.dataset.part = String(index); });
    parts[0].style.backgroundColor = parts[1].style.backgroundColor = seriesColor(chart, index);
    mark(parts[0], row.label, [['', amount(row.value, chart.unit)], ['', amount((row.value / chart.data.reduce((sum, item) => sum + item.value, 0)) * 100, '%', 1)]]);
    stage.append(...parts);
  });
  root.append(views, stage);
  placeBreakdown(root, chart, 'compare');
  return root;
}
export function attachBreakdown(article, chart) {
  article.addEventListener('click', (event) => {
    const view = event.target.closest?.('.acx-view')?.dataset.view;
    if (view) placeBreakdown(article, chart, view);
  });
}

// ----- story: one step after the other

function drawStep(document, chart, number, options) {
  const { data, steps } = chart;
  const svg = createCanvas(document, 'story-line', 200, options);
  const values = data.map((row) => row.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const x = scale(0, data.length - 1, 6, WIDTH - 10);
  const y = scale(low - (high - low) * 0.12, high, 172, 30);
  const point = (index) => [x(index), y(values[index])];
  const [from, to] = [steps[number].from, steps[number].to].map((label) => data.findIndex((row) => row.label === label));
  // The part begins where the one before it ended, so that no piece of the line is left out.
  const part = Array.from({ length: to - Math.max(0, from - 1) + 1 }, (_, index) => point(Math.max(0, from - 1) + index));
  stroke(svg, linePath(data.map((_, index) => point(index))), 'quiet', 3);
  if (part.length > 1) put(svg, 'path', { d: `${linePath(part)}L${round(part.at(-1)[0])} 172L${round(part[0][0])} 172Z`, class: 'f-soft' });
  stroke(svg, linePath(part), 'accent', 4.5);
  dot(svg, ...point(to), 6.5, 'accent');
  const value = amount(values[to], chart.unit);
  words(svg, Math.max(textWidth(value, 16) / 2, Math.min(WIDTH - textWidth(value, 16) / 2, x(to))), y(values[to]) - 14, value, { size: 16, anchor: 'middle' });
  axisNames(svg, data.map((row, index) => ({ x: x(index), label: row.label })), 196, { important: [to, from] });
  return svg;
}
function showStep(article, chart, number) {
  const root = article.querySelector('.acx-story') || article;
  root.dataset.step = String(number);
  root.querySelectorAll('.acx-step-text').forEach((node, index) => { node.classList.toggle('is-on', index === number); node.setAttribute('aria-hidden', String(index !== number)); });
  const picture = root.querySelector('.acx-svg');
  drawLike(picture);
  picture.replaceWith(drawStep(root.ownerDocument, chart, number, { labelledBy: picture.getAttribute('aria-labelledby') || undefined }));
  root.querySelector('[data-go="-1"]').disabled = number === 0;
  root.querySelector('[data-go="1"]').disabled = number === chart.steps.length - 1;
  root.querySelector('.acx-step-count').textContent = `${number + 1} / ${chart.steps.length}`;
}
export function renderStory(document, chart, options) {
  const root = make(document, 'div', 'acx acx-story');
  // All the texts lie on each other, so the picture stays where it is whatever the length of a text.
  const texts = make(document, 'div', 'acx-step-texts');
  texts.setAttribute('aria-live', 'polite');
  chart.steps.forEach((step) => texts.append(make(document, 'p', 'acx-step-text', step.text)));
  const nav = make(document, 'div', 'acx-steps');
  const [back, next] = [button(document, 'acx-view', text('chartStepBack')), button(document, 'acx-view', text('chartStepNext'))];
  back.dataset.go = '-1';
  next.dataset.go = '1';
  nav.append(back, next, make(document, 'span', 'acx-step-count'));
  root.append(texts, drawStep(document, chart, 0, options), nav);
  showStep(root, chart, 0);
  return root;
}
export function attachStory(article, chart) {
  article.addEventListener('click', (event) => {
    const go = Number(event.target.closest?.('[data-go]')?.dataset.go);
    const next = Number(article.querySelector('.acx-story').dataset.step) + go;
    if (go && next >= 0 && next < chart.steps.length) showStep(article, chart, next);
  });
}

// ----- readout: the number of the place the finger is at, above the line where the finger does not hide it

const LINE = { top: 12, bottom: 128 };
const lineEnd = (area) => widthOf(area.ownerSVGElement || area) - 8;
function showReadout(article, chart, index) {
  const { data } = chart;
  const [row, first] = [data[index], data[0]];
  const values = data.map((item) => item.value);
  const x = scale(0, data.length - 1, 4, lineEnd(article.querySelector('.acx-readout-area')));
  const y = scale(Math.min(...values), Math.max(...values), LINE.bottom, LINE.top);
  const change = first.value ? ((row.value - first.value) / Math.abs(first.value)) * 100 : null;
  const value = article.querySelector('.acx-big');
  value.replaceChildren(numberText(row.value), make(article.ownerDocument, 'small', '', chart.unit || ''));
  article.querySelector('.acx-readout-at').textContent = index === 0 ? row.label : `${first.label} → ${row.label}${change === null ? '' : `\u3000${signedText(change)}%`}`;
  article.querySelector('.acx-readout-past').setAttribute('d', linePath(data.slice(0, index + 1).map((item, place) => [x(place), y(item.value)])));
  const here = article.querySelector('.acx-readout-dot');
  here.setAttribute('cx', round(x(index)));
  here.setAttribute('cy', round(y(row.value)));
  article.querySelector('.acx-readout-area').setAttribute('aria-valuenow', String(index + 1));
  article.querySelector('.acx-readout-area').setAttribute('aria-valuetext', `${row.label}: ${amount(row.value, chart.unit)}`);
}
export function renderReadout(document, chart, options) {
  const { data } = chart;
  const root = make(document, 'div', 'acx acx-readout');
  const svg = createCanvas(document, 'readout-line', 152, options);
  const values = data.map((item) => item.value);
  const x = scale(0, data.length - 1, 4, lineEnd(svg));
  const y = scale(Math.min(...values), Math.max(...values), LINE.bottom, LINE.top);
  stroke(svg, linePath(data.map((item, place) => [x(place), y(item.value)])), 'quiet', 2.5);
  stroke(svg, '', 'accent', 3.5).classList.add('acx-readout-past');
  dot(svg, 0, 0, 7, 'accent', { class: 'f-accent s-page acx-readout-dot', 'stroke-width': 3 });
  axisNames(svg, data.map((row, index) => ({ x: x(index), label: row.label })), 149, { max: 3 });
  box(svg, 0, 0, WIDTH, 134, 'none', { class: 'f-none acx-readout-area', tabindex: 0, role: 'slider', 'aria-label': chart.title || '', 'aria-valuemin': 1, 'aria-valuemax': data.length });
  root.append(make(document, 'div', 'acx-big'), make(document, 'div', 'acx-readout-at'), svg);
  showReadout(root, chart, data.length - 1);
  return root;
}
export function attachReadout(article, chart) {
  const area = article.querySelector('.acx-readout-area');
  const last = chart.data.length - 1;
  const show = (index) => showReadout(article, chart, Math.max(0, Math.min(last, index)));
  const follow = (event) => show(Math.round(((getSvgPointerPoint(area.ownerSVGElement, event).x - 4) / (lineEnd(area) - 4)) * last));
  area.addEventListener('pointermove', follow);
  area.addEventListener('pointerdown', follow);
  // The mouse goes away: the last value again. A finger lifted leaves what it showed.
  area.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') show(last); });
  area.addEventListener('keydown', (event) => {
    const now = Number(area.getAttribute('aria-valuenow')) - 1;
    const next = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    show(next);
  });
}

// ----- linked: the words of a sentence and the bars they are about

function lightUp(article, chart, index) {
  const parts = linkedParts(chart.text, chart.data.map((row) => row.label)).filter((part) => part.labels);
  const lit = new Set(parts[index]?.labels);
  article.querySelectorAll('.acx-word').forEach((node, place) => node.setAttribute('aria-pressed', String(place === index)));
  article.querySelectorAll('.acx-linked-bar').forEach((bar, place) => bar.classList.toggle('is-on', lit.has(chart.data[place].label)));
}
export function renderLinked(document, chart, options) {
  const { data } = chart;
  const root = make(document, 'div', 'acx acx-linked');
  const sentence = make(document, 'p', 'acx-sentence');
  linkedParts(chart.text, data.map((row) => row.label)).forEach((part) => sentence.append(part.labels ? button(document, 'acx-word', part.text) : part.text));
  const svg = createCanvas(document, 'linked-bars', 180, options);
  const top = Math.max(...data.map((row) => row.value)) || 1;
  const place = WIDTH / data.length;
  const width = place * 0.84;
  const numbers = data.every((row) => textWidth(numberText(row.value, 1)) <= place - 2);
  const names = data.every((row) => textWidth(row.label) <= place - 2);
  data.forEach((row, index) => {
    const height = (row.value / top) * 128;
    const x = place * index + place / 2;
    const bar = mark(put(svg, 'g', { class: 'acx-linked-bar' }), row.label, amount(row.value, chart.unit), { focus: data.length <= 24 });
    box(bar, x - place / 2, 0, place, 154, 'none');
    box(bar, x - width / 2, 154 - height, width, Math.max(1.5, height), 'none', { class: 'acx-linked-fill' });
    if (numbers) words(bar, x, 146 - height, numberText(row.value, 1), { tone: 'none', anchor: 'middle', className: 'acx-linked-text' });
    if (names) words(bar, x, 174, row.label, { tone: 'none', anchor: 'middle', className: 'acx-linked-text' });
  });
  if (!names) axisNames(svg, data.map((row, index) => ({ x: place * (index + 0.5), label: row.label })), 174, { max: 7 });
  root.append(sentence, svg);
  lightUp(root, chart, 0);
  return root;
}
export function attachLinked(article, chart) {
  article.addEventListener('click', (event) => {
    const word = event.target.closest?.('.acx-word');
    if (word) lightUp(article, chart, [...article.querySelectorAll('.acx-word')].indexOf(word));
  });
}

// ----- a table with small pictures in its cells

const TRACKS = { text: () => 'minmax(4.5em, auto)', bar: (room) => `minmax(${room + 56}px, 1fr)`, spark: () => '70px', change: () => 'max-content', number: () => 'max-content' };
export function renderMiniTable(document, chart) {
  const { columns, data } = chart;
  const root = make(document, 'div', 'acx acx-table-scroll');
  const table = make(document, 'div', 'acx-table');
  table.setAttribute('role', 'table');
  // The room the numbers of a bar column need beside their bars.
  const room = (column) => Math.ceil(Math.max(...data.map((item) => textWidth(amount(item[column.key] || 0, column.unit), 14)))) + 12;
  table.style.gridTemplateColumns = columns.map((column) => TRACKS[column.kind](column.kind === 'bar' ? room(column) : 0)).join(' ');
  const cellOf = (column, className = '') => { const cell = make(document, 'div', `acx-cell is-${column.kind}${className}`); return cell; };
  const row = (cells, role) => { const line = make(document, 'div', 'acx-row'); line.setAttribute('role', 'row'); cells.forEach((cell) => cell.setAttribute('role', role)); line.append(...cells); table.append(line); };
  row(columns.map((column) => { const cell = cellOf(column, ' is-head'); cell.textContent = column.label; return cell; }), 'columnheader');
  const tops = new Map(columns.filter((column) => column.kind === 'bar').map((column) => [column.key, Math.max(...data.map((item) => item[column.key] || 0)) || 1]));
  const bar = columns.find((column) => column.kind === 'bar');
  // What stands out: the row named, or the one with the longest bar.
  const lit = new Set(chart.highlight?.length ? chart.highlight : bar ? [data.reduce((best, item) => ((item[bar.key] || 0) > (best[bar.key] || 0) ? item : best))[columns[0].key]].map(String) : []);
  data.forEach((item) => {
    const on = lit.has(String(item[columns[0].key]));
    row(columns.map((column) => {
      const value = item[column.key];
      const cell = cellOf(column, on ? ' is-on' : '');
      if (value === undefined) cell.textContent = '–';
      else if (column.kind === 'spark') cell.append(createSpark(document, value, { on, width: 70, height: 26, label: `${column.label}: ${value.map((number) => numberText(number)).join(', ')}` }));
      else if (column.kind === 'bar') {
        const fill = make(document, 'i', 'acx-cell-bar');
        fill.style.width = `calc((100% - ${room(column)}px) * ${(value / tops.get(column.key)).toFixed(4)})`;
        cell.append(fill, amount(value, column.unit));
      } else if (column.kind === 'number') cell.textContent = amount(value, column.unit);
      else cell.textContent = fit(value, 420).replace(/^-(?=\d)/, '−');
      return cell;
    }), 'cell');
  });
  root.append(table);
  return root;
}
