// How much, and how much it changed: dumbbell, slope, bump, forecast, bullet.
import { amount, axisNames, box, createCanvas, dot, fit, highlightOf, largestBy, linePath, mark, numberText, put, round, scale, spread, stroke, textWidth, WIDTH, words } from './kit.js';

const CHANGE = (row) => Math.abs(row.to - row.from);
const names = (chart) => [chart.fromLabel || '', chart.toLabel || ''];
const change = (chart, row) => names(chart).map((name, index) => [name, amount(index ? row.to : row.from, chart.unit)]);
const biggestChange = (chart) => [largestBy(chart.data, CHANGE)?.label].filter(Boolean);

export function renderDumbbell(document, chart, options) {
  const { data } = chart;
  const step = data.length > 8 ? 34 : 42;
  const top = 26;
  const svg = createCanvas(document, 'dumbbell', top + step * (data.length - 1) + 14, options);
  const lit = highlightOf(chart, biggestChange(chart));
  const nameWidth = Math.min(112, Math.max(...data.map((row) => textWidth(row.label, 14))));
  const numberWidth = Math.max(...data.map((row) => textWidth(numberText(row.to))));
  const falls = data.some((row) => row.to < row.from);
  const values = data.flatMap((row) => [row.from, row.to]);
  const x = scale(Math.min(...values), Math.max(...values), nameWidth + 20 + (falls ? numberWidth + 8 : 0), WIDTH - 18 - (data.some((row) => row.to >= row.from) ? numberWidth + 4 : 0));
  // The two moments are named once: over the row that stands out, or over the first.
  const named = Math.max(0, data.findIndex((row) => lit.has(row.label)));
  data.forEach((row, index) => {
    const y = top + index * step;
    const on = lit.has(row.label);
    const group = mark(put(svg, 'g'), row.label, change(chart, row));
    box(group, 0, y - step / 2, WIDTH, step, 'none');
    words(group, 0, y + 5, fit(row.label, nameWidth + 2, 14), { size: 14 });
    stroke(group, `M${round(x(row.from))} ${y}H${round(x(row.to))}`, on ? 'accent' : 'quiet', 9);
    dot(group, x(row.from), y, 6.5, 'page', { 'stroke-width': 2, class: `f-page s-${on ? 'accent' : 'muted'}` });
    dot(group, x(row.to), y, 7.5, on ? 'accent' : 'ink');
    const left = row.to < row.from;
    words(group, x(row.to) + (left ? -14 : 14), y + 5, numberText(row.to), { tone: on ? 'ink' : 'muted', anchor: left ? 'end' : 'start' });
    if (index !== named) return;
    const [one, two] = names(chart);
    const [low, high] = [Math.min(x(row.from), x(row.to)), Math.max(x(row.from), x(row.to))];
    const [first, second] = left ? [two, one] : [one, two];
    // Side by side over their dots when there is room, otherwise away from each other.
    const sizes = [textWidth(first, 12), textWidth(second, 12)];
    const missing = Math.max(0, (sizes[0] + sizes[1]) / 2 + 10 - (high - low));
    const secondEnd = Math.min(WIDTH, high + missing / 2 + sizes[1] / 2);
    const firstEnd = Math.max(sizes[0], Math.min(low - missing / 2 + sizes[0] / 2, secondEnd - sizes[1] - 10));
    words(svg, firstEnd, y - 14, first, { tone: 'muted', size: 12, anchor: 'end' });
    words(svg, secondEnd, y - 14, second, { tone: 'muted', size: 12, anchor: 'end' });
  });
  return svg;
}

export function renderSlope(document, chart, options) {
  const { data } = chart;
  const lit = highlightOf(chart, biggestChange(chart));
  const height = Math.max(188, data.length * 20 + 28);
  const svg = createCanvas(document, 'slope', height + 24, options);
  const values = data.flatMap((row) => [row.from, row.to]);
  const y = scale(Math.min(...values), Math.max(...values), height - 12, 14);
  const numbers = (row, key) => amount(row[key], chart.unit === '%' ? '%' : '');
  const right = WIDTH - 16 - Math.max(...data.map((row) => textWidth(numbers(row, 'to'), lit.has(row.label) ? 18 : 14)));
  const left = Math.min(150, Math.max(...data.map((row) => textWidth(`${row.label} ${numbers(row, 'from')}`, 14)))) + 12;
  const leftPlaces = spread(data.map((row) => y(row.from)), 17, 8, height);
  const rightPlaces = spread(data.map((row) => y(row.to)), 18, 8, height);
  // What stands out is drawn last, over the others.
  data.map((row, index) => ({ row, index, on: lit.has(row.label) })).sort((a, b) => a.on - b.on).forEach(({ row, index, on }) => {
    const group = mark(put(svg, 'g'), row.label, change(chart, row));
    const line = `M${round(left)} ${round(y(row.from))}L${round(right)} ${round(y(row.to))}`;
    stroke(group, line, on ? 'accent' : 'quiet', on ? 4 : 2.5);
    stroke(group, line, 'none', 18);
    dot(group, left, y(row.from), 5, on ? 'accent' : 'muted');
    dot(group, right, y(row.to), 5, on ? 'accent' : 'muted');
    const number = numbers(row, 'from');
    words(group, left - 12, leftPlaces[index] + 5, `${fit(row.label, left - 16 - textWidth(number, 14), 14)} ${number}`, { tone: on ? 'ink' : 'muted', size: 14, anchor: 'end' });
    words(group, right + 12, rightPlaces[index] + (on ? 6 : 5), numbers(row, 'to'), { tone: on ? 'ink' : 'muted', size: on ? 18 : 14 });
  });
  const [one, two] = names(chart);
  words(svg, Math.max(textWidth(one, 12) / 2, left), height + 20, one, { tone: 'muted', size: 12, anchor: 'middle' });
  words(svg, Math.min(WIDTH - textWidth(two, 12) / 2, right), height + 20, two, { tone: 'muted', size: 12, anchor: 'middle' });
  return svg;
}

export function renderBump(document, chart, options) {
  const { data, series } = chart;
  const step = series.length > 6 ? 30 : 42;
  const radius = series.length > 6 ? 8.5 : 10;
  const svg = createCanvas(document, 'bump', step * (series.length - 1) + 48, options);
  const last = data.at(-1);
  const lit = highlightOf(chart, [series.find((item) => last[item.key] === 1)?.label]);
  const nameWidth = Math.min(112, Math.max(...series.map((item) => textWidth(item.label, 14))));
  const x = scale(0, data.length - 1, 14, WIDTH - nameWidth - 22);
  const y = (place) => 14 + (place - 1) * step;
  const half = (x(1) - x(0)) / 2;
  [...series].sort((a, b) => lit.has(a.label) - lit.has(b.label)).forEach((item) => {
    const places = data.map((row) => row[item.key]);
    const path = places.map((place, index) => (index ? `C${round(x(index) - half)} ${y(places[index - 1])} ${round(x(index) - half)} ${y(place)} ${round(x(index))} ${y(place)}` : `M${round(x(0))} ${y(place)}`)).join('');
    const group = put(svg, 'g', { class: `acx-line${lit.has(item.label) ? ' is-on' : ''}`, 'data-acx-pick': item.label, tabindex: 0, role: 'button', 'aria-pressed': String(lit.has(item.label)), 'aria-label': `${item.label}: ${places.join(', ')}` });
    put(group, 'path', { d: path, class: 'acx-stroke acx-line-path' });
    stroke(group, path, 'none', 26);
    places.forEach((place, index) => {
      dot(group, x(index), y(place), radius, 'line', { class: `acx-line-dot${index === 0 || index === data.length - 1 ? ' is-end' : ''}` });
      words(group, x(index), y(place) + 4, String(place), { tone: 'none', size: 12, anchor: 'middle', className: 'acx-line-place' });
    });
    words(group, x(data.length - 1) + 18, y(places.at(-1)) + 5, fit(item.label, nameWidth + 2, 14), { size: 14, tone: 'none', className: 'acx-line-name' });
  });
  axisNames(svg, data.map((row, index) => ({ x: x(index), label: row.label })), step * (series.length - 1) + 44, { max: data.length });
  return svg;
}

export function renderForecast(document, chart, options) {
  const { data } = chart;
  const first = data.findIndex((row) => row.low !== undefined);
  const now = first - 1;
  const svg = createCanvas(document, 'forecast', 222, options);
  const values = data.flatMap((row) => [row.value, row.low ?? row.value, row.high ?? row.value]);
  const end = data.at(-1);
  const right = Math.max(textWidth(numberText(end.value), 16), textWidth(numberText(end.low)), textWidth(numberText(end.high))) + 12;
  const x = scale(0, data.length - 1, 4, WIDTH - right);
  const y = scale(Math.min(...values), Math.max(...values), 190, 26);
  const from = [x(now), y(data[now].value)];
  // The outer range, and half of it: the nearer to the middle, the more likely.
  const edge = (key, part) => data.slice(first).map((row, index) => [x(first + index), y(row.value + (row[key] - row.value) * part)]);
  const band = (part) => `${linePath([from, ...edge('high', part), ...edge('low', part).reverse()])}Z`;
  put(svg, 'path', { d: band(1), class: 'f-soft' });
  put(svg, 'path', { d: band(0.5), class: 'f-quiet' });
  stroke(svg, linePath([from, ...edge('low', 0)]), 'ink', 2.5, { 'stroke-dasharray': '1 7' });
  stroke(svg, linePath(data.slice(0, first).map((row, index) => [x(index), y(row.value)])), 'ink', 3);
  dot(svg, ...from, 5, 'ink');
  dot(svg, x(data.length - 1), y(end.value), 5, 'accent');
  const nowText = numberText(data[now].value);
  words(svg, Math.max(textWidth(nowText, 14) / 2, from[0]), from[1] - 13, nowText, { size: 14, anchor: 'middle' });
  const places = spread([y(end.high), y(end.value), y(end.low)], 18, 12, 196);
  words(svg, WIDTH - right + 10, places[0] + 5, numberText(end.high), { tone: 'muted' });
  words(svg, WIDTH - right + 10, places[1] + 6, numberText(end.value), { size: 16 });
  words(svg, WIDTH - right + 10, places[2] + 5, numberText(end.low), { tone: 'muted' });
  axisNames(svg, data.map((row, index) => ({ x: x(index), label: row.label })), 218, { important: [now] });
  const width = x(1) - x(0);
  data.forEach((row, index) => mark(box(svg, x(index) - width / 2, 0, width, 200, 'none'), row.label, [['', amount(row.value, chart.unit)], ...(row.low === undefined ? [] : [['', `${numberText(row.low)} – ${amount(row.high, chart.unit)}`]])], { focus: data.length <= 40 }));
  return svg;
}

export function renderBullet(document, chart, options) {
  const { data } = chart;
  const step = 52;
  const svg = createCanvas(document, 'bullet', step * data.length + 18, options);
  // Each row is measured by its own target, so the targets stand in one line.
  const share = (row) => row.value / row.target;
  const lit = highlightOf(chart, data.filter((row) => share(row) >= 1).map((row) => row.label));
  const sameTarget = data.every((row) => row.target === data[0].target);
  const text = (row) => (sameTarget && chart.unit === '%' ? amount(row.value, '%') : `${numberText(row.value)} / ${numberText(row.target)}`);
  const most = Math.min(1.6, Math.max(1, ...data.map(share)));
  const unit = Math.min(WIDTH * 0.65, (WIDTH - 12 - Math.max(...data.map((row) => textWidth(text(row), 14)))) / most);
  data.forEach((row, index) => {
    const y = 26 + index * step;
    const on = lit.has(row.label);
    const group = mark(put(svg, 'g'), row.label, [['', withTarget(chart, row)]]);
    const width = Math.min(most, share(row)) * unit;
    words(group, 0, y - 8, fit(row.label, unit - 40), {});
    words(group, Math.max(unit, width) + 10, y + 17, text(row), { size: 14, tone: on ? 'ink' : 'muted' });
    box(group, 0, y, unit, 24, 'soft');
    box(group, 0, y + 4, width, 16, on ? 'accent' : 'quiet');
    // A gap around the target line, so that it is seen on the bar too.
    box(group, unit - 4.5, y - 4, 9, 32, 'page');
    box(group, unit - 1.5, y - 4, 3, 32, 'ink');
  });
  return svg;
}
const withTarget = (chart, row) => `${numberText(row.value)} / ${amount(row.target, chart.unit)}`;
