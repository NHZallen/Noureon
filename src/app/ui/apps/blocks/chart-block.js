// Lines to touch: what comes after the finger fades, the numbers above follow, and letting go brings the answer back.

import { calmMotion, clamp, counter, drag, el, figure, num, svgEl, swatch } from './dom.js';

const HIGH = 118; // the plot, without the words below it
const TOP = 5;
const SIDE = 6;

/** The lines to draw: as the program names them, or every column of numbers when it names none. */
function seriesOf(p, rows) {
  const given = (Array.isArray(p.series) ? p.series : []).map((one) => (typeof one === 'string' ? { key: one, label: one } : one)).filter((one) => one?.key !== undefined);
  if (given.length) return given;
  return Object.keys(rows[0] || {}).filter((key) => key !== 'label' && typeof rows[0][key] === 'number').map((key, i) => ({ key, label: key, strong: i === 0 }));
}

export function chart(app) {
  const dom = el('div', 'aa-chart');
  const [read, plot] = [el('div', 'aa-read'), el('div', 'aa-plot')];
  plot.tabIndex = 0;
  plot.setAttribute('role', 'slider');
  const [back, front, area] = [svgEl('svg', { class: 'aa-back' }), svgEl('svg', { class: 'aa-front' }), svgEl('path', { class: 'aa-area' })];
  const [stem, chip, dots, axis, grid] = [el('i', 'aa-stem'), el('span', 'aa-chip'), el('div', 'aa-dots'), el('div', 'aa-axis'), el('div', 'aa-lines')];
  plot.append(back, front, grid, stem, dots, axis, chip);
  dom.append(read, plot);

  let p = {};
  let rows = [];
  let series = [];
  let at = null; // where the finger is (null: nowhere)
  let width = 0;
  let digits = 0;
  let cells = [];
  let shape = '';
  let played;
  let xAt = () => 0;
  let yAt = () => 0;
  const rest = () => (num(p.mark, -1) > 0 ? num(p.mark) : rows.length - 1);
  const told = (value) => `${figure(num(value), clamp(num(p.digits, digits), 0, 6), app.language)}${p.unit ? `${p.unit === '%' ? '' : ' '}${p.unit}` : ''}`;
  // A mark may lie between two points: what is told there lies between them too.
  const rowAt = (i) => {
    const [a, b] = [rows[Math.floor(i)], rows[Math.ceil(i)]];
    if (!a || a === b) return a;
    const part = i - Math.floor(i);
    return Object.fromEntries(Object.keys(a).map((key) => {
      const [from, to] = [Number(a[key]), Number(b[key])];
      return [key, Number.isFinite(from) && Number.isFinite(to) ? Number((from + (to - from) * part).toFixed(4)) : (part < 0.5 ? a : b)[key]];
    }));
  };
  const nameAt = (i) => `${rowAt(i)?.label ?? ''}${p.xUnit ? ` ${p.xUnit}` : ''}`;

  const point = () => {
    const i = clamp(at ?? rest(), 0, Math.max(0, rows.length - 1));
    const row = rowAt(i);
    if (!row) return;
    const x = xAt(i);
    const known = at !== null || num(p.mark, -1) > 0;
    cells.forEach((cell) => cell.value.set(told(cell.key === null ? Math.abs(num(row[series[0].key]) - num(row[series[1].key])) : row[cell.key])));
    read.hidden = Boolean(p.onPoint);
    dom.dataset.at = at === null ? '' : '1';
    dots.dataset.end = known ? '' : '1';
    stem.hidden = chip.hidden = !known;
    stem.style.transform = `translateX(${x}px)`;
    chip.textContent = series.length < 2 && !p.onPoint ? `${nameAt(i)}・${told(row[series[0]?.key])}` : nameAt(i);
    const half = chip.offsetWidth / 2;
    const middle = clamp(x, half + 2, Math.max(half + 2, width - half - 2));
    chip.style.transform = `translateX(${middle - half}px)`;
    [...dots.children].forEach((node, k) => { node.style.transform = `translate(${x}px,${yAt(num(row[series[k].key]))}px)`; });
    front.style.clipPath = `inset(-20px ${at === null ? -20 : width - x}px -20px -20px)`;
    [...axis.children].forEach((node) => { node.style.opacity = known && node.from < middle + half + 6 && node.to > middle - half - 6 ? 0 : 1; });
    plot.setAttribute('aria-valuemin', 0);
    plot.setAttribute('aria-valuemax', rows.length - 1);
    plot.setAttribute('aria-valuenow', i);
    plot.setAttribute('aria-valuetext', [nameAt(i), ...series.map((one) => `${one.label ?? ''} ${told(row[one.key])}`)].join(', '));
  };

  const paintAxis = () => {
    const last = rows.length - 1;
    const ticks = rows.length > 2 ? [0, Math.round(last / 2), last] : [...new Set([0, last])];
    axis.replaceChildren(...ticks.map((i, k) => {
      const node = el('span', '', k === ticks.length - 1 ? nameAt(i) : String(rows[i]?.label ?? ''));
      node.style.left = `${xAt(i)}px`;
      node.dataset.edge = k === 0 ? 'start' : k === ticks.length - 1 ? 'end' : '';
      return node;
    }));
    const left = plot.getBoundingClientRect().left;
    const all = [...axis.children];
    all.forEach((node) => { const box = node.getBoundingClientRect(); node.from = box.left - left; node.to = box.right - left; });
    all.slice(1, -1).forEach((node) => { if (node.to > all.at(-1).from - 10 || node.from < all[0].to + 10) node.remove(); });
  };
  const paintArea = (low) => {
    area.remove();
    const main = series.find((one) => one.strong);
    if (!main || series.length > 2 || p.area === false) return;
    const other = series.find((one) => one !== main);
    const place = (row, i, key) => `${xAt(i).toFixed(1)} ${(key ? yAt(num(row[key])) : yAt(low)).toFixed(1)}`;
    area.setAttribute('d', `M${rows.map((row, i) => place(row, i, main.key)).join('L')}L${rows.map((row, i) => place(row, i, other?.key)).reverse().join('L')}Z`);
    front.prepend(area);
  };
  const paint = () => {
    width = plot.clientWidth;
    if (!width || !rows.length || !series.length) return;
    const all = rows.flatMap((row) => series.map((one) => num(row[one.key])));
    const largest = Math.max(...all.map(Math.abs));
    digits = all.every(Number.isInteger) || largest >= 100 ? 0 : largest >= 10 ? 1 : 2;
    const low = num(p.min, Math.min(0, ...all));
    const high = num(p.max, Math.max(...all, low + (largest ? 0 : 1)));
    xAt = (i) => SIDE + (i / Math.max(1, rows.length - 1)) * (width - SIDE * 2);
    yAt = (value) => TOP + (1 - (value - low) / (high - low || 1)) * (HIGH - TOP);
    dom.dataset.single = series.length < 2 ? '1' : '';
    grid.replaceChildren(...[0, 0.5, 1].map((level) => { const line = el('i'); line.style.top = `${TOP + level * (HIGH - TOP)}px`; return line; }));
    paintAxis();
    area.remove();
    // The strong line lies on top of the others.
    const lines = [...series].sort((one, other) => Boolean(one.strong) - Boolean(other.strong));
    for (const svg of [back, front]) {
      svg.setAttribute('viewBox', `0 0 ${width} ${HIGH}`);
      while (svg.childElementCount > lines.length) svg.lastElementChild.remove();
      while (svg.childElementCount < lines.length) svg.append(svgEl('path'));
      lines.forEach((one, k) => {
        svg.children[k].setAttribute('d', rows.map((row, i) => `${i ? 'L' : 'M'}${xAt(i).toFixed(1)} ${yAt(num(row[one.key])).toFixed(1)}`).join(''));
        svg.children[k].dataset.strong = one.strong ? '1' : '';
      });
    }
    paintArea(low);
    point();
    if (p.play !== undefined && p.play !== played) {
      played = p.play;
      if (!calmMotion()) {
        front.animate?.([{ clipPath: 'inset(-20px 100% -20px -20px)' }, { clipPath: 'inset(-20px -20px -20px -20px)' }], { duration: 1100, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' });
        back.animate?.([{ opacity: 0 }, { opacity: 0 }], { duration: 1100 });
      }
    }
  };

  const outside = (event) => { if (!dom.isConnected || !plot.contains(event.target)) go(null); };
  function go(i) {
    if (i === at) return;
    if (at === null) document.addEventListener('pointerdown', outside); else if (i === null) document.removeEventListener('pointerdown', outside);
    at = i;
    point();
    if (p.onPoint) app.follow(p.onPoint, i);
  }
  const nearest = (event) => {
    const box = plot.getBoundingClientRect();
    return clamp(Math.round(((event.clientX - box.left - SIDE) / (box.width - SIDE * 2)) * (rows.length - 1)), 0, Math.max(0, rows.length - 1));
  };
  drag(plot, { move: (event) => go(nearest(event)), end: (event, tapped) => { if (!tapped && event.pointerType !== 'mouse') go(null); } });
  plot.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse' && !plot.dataset.held) go(nearest(event)); });
  plot.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') go(null); });
  plot.onblur = () => go(null);
  plot.onkeydown = (event) => {
    if (event.key === 'Escape') { go(null); return; }
    const now = Math.round(at ?? rest());
    const next = { ArrowRight: now + 1, ArrowLeft: now - 1, PageUp: now + 5, PageDown: now - 5, Home: 0, End: rows.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    go(clamp(next, 0, Math.max(0, rows.length - 1)));
  };
  new ResizeObserver(() => { if (plot.clientWidth !== width) paint(); }).observe(plot);

  const makeCell = (one, key) => {
    const cell = el('div');
    const name = el('span', 'aa-label');
    name.append(swatch(key === null ? '' : one.strong ? 'solid' : 'dashed'), el('span', '', one.label ?? ''));
    const value = counter('', true);
    cell.dataset.strong = one.strong ? '1' : '';
    cell.append(name, value.dom);
    return { dom: cell, value, key };
  };
  return {
    dom,
    set: (props) => {
      p = props;
      rows = (Array.isArray(p.data) ? p.data : []).filter((row) => row && typeof row === 'object');
      series = seriesOf(p, rows);
      const now = JSON.stringify([series, p.diff]);
      if (now !== shape) {
        shape = now;
        cells = series.map((one) => makeCell(one, one.key));
        if (p.diff && series.length === 2) cells.push(makeCell({ label: p.diff }, null));
        read.replaceChildren(...cells.map((cell) => cell.dom));
        dots.replaceChildren(...series.map((one) => { const node = el('i'); node.dataset.strong = one.strong ? '1' : ''; node.style.zIndex = one.strong ? 1 : 0; return node; }));
      }
      if (at !== null && at >= rows.length) go(null);
      plot.setAttribute('aria-label', series.map((one) => one.label ?? '').join(', '));
      paint();
    }
  };
}
