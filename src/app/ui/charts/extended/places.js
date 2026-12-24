// Where, when and how spread: tile map, clock, calendar, beeswarm, likert, timeline, small multiples, circles to scale.
import { allTiles, findTileMap } from '../../../../shared/charts/tile-maps.js';
import { amount, axisNames, box, createCanvas, dateText, dot, fit, highlightOf, largestBy, linePath, mark, numberText, put, round, scale, sized, stroke, textWidth, unitText, WIDTH, words } from './kit.js';

// A grey between the palest and the darkest of the steps, 0 to 1.
const step = (part) => `color-mix(in srgb, var(--acx-step) ${Math.round(part * 100)}%, var(--acx-soft))`;

export function renderTileMap(document, chart, options) {
  const { data } = chart;
  const map = chart.map ? findTileMap(chart.map) : null;
  // Of a known map all the places are there, also the ones without a value.
  const empty = map ? allTiles(map).filter((tile) => !data.some((row) => row.col === tile.col && row.row === tile.row)) : [];
  const all = [...data, ...empty];
  const columns = Math.max(...all.map((tile) => tile.col)) + 1;
  const rows = Math.max(...all.map((tile) => tile.row)) + 1;
  const width = Math.min(52, WIDTH / columns);
  const small = width < 40;
  const height = small ? width : 46;
  const svg = createCanvas(document, 'tilemap', rows * height, options);
  const left = (WIDTH - columns * width) / 2;
  const values = data.map((row) => row.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  // What stands out: the largest value and what is within a tenth of it.
  const lit = highlightOf(chart, high > low ? data.filter((row) => row.value >= high - (high - low) * 0.1).map((row) => row.label) : []);
  const gap = small ? 2 : 3;
  const tileAt = (tile, tone) => box(svg, left + tile.col * width, tile.row * height, width - gap, height - gap, tone, { rx: small ? 4 : 5 });
  const middle = (tile) => left + tile.col * width + (width - gap) / 2;
  // When one of the names has no room, all give way to their codes.
  const codes = small || (map?.short && all.some((tile) => textWidth(tile.name || tile.label, 12) > width - 5));
  const nameIn = (name, code) => (codes && code ? code : fit(name, width - 5, 12));
  empty.forEach((tile) => {
    tileAt(tile, 'none').setAttribute('class', 'acx-tile-empty');
    words(svg, middle(tile), tile.row * height + (height - gap) / 2 + 4, nameIn(tile.name, tile.code), { tone: 'quiet', size: 12, anchor: 'middle' });
  });
  data.forEach((row) => {
    const on = lit.has(row.label);
    const tile = tileAt(row, on ? 'accent' : 'none');
    if (!on) tile.style.fill = step(high === low ? 0.4 : (row.value - low) / (high - low));
    mark(tile, row.label, amount(row.value, chart.unit), { focus: data.length <= 40 });
    const tone = on ? 'on-accent' : 'ink';
    const top = row.row * height;
    if (small) words(svg, middle(row), top + (height - gap) / 2 + 4, row.code || fit(row.label, width - 4, 12), { tone, size: 12, anchor: 'middle', className: 'acx-through' });
    else {
      words(svg, middle(row), top + 18, nameIn(row.label, row.code), { tone, size: 12, anchor: 'middle', className: 'acx-through' });
      words(svg, middle(row), top + 35, fit(numberText(row.value, 1), width - 4), { tone, anchor: 'middle', className: 'acx-through' });
    }
  });
  return svg;
}

export function renderClock(document, chart, options) {
  const { data } = chart;
  const [cx, cy, inner, reach] = [WIDTH / 2, 142, 46, 62];
  const svg = createCanvas(document, 'clock', 284, options);
  const top = Math.max(...data.map((row) => row.value), 0) || 1;
  const lit = highlightOf(chart, [largestBy(data, (row) => row.value)?.label]);
  const at = (index, radius) => { const angle = (index / data.length) * 2 * Math.PI - Math.PI / 2; return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]; };
  const width = Math.min(16, ((2 * Math.PI * inner) / data.length) * 0.72);
  data.forEach((row, index) => {
    const on = lit.has(row.label);
    const share = row.value / top;
    const group = mark(put(svg, 'g'), row.label, amount(row.value, chart.unit), { focus: data.length <= 40 });
    stroke(group, linePath([at(index, inner), at(index, inner + reach)]), 'none', width);
    stroke(group, linePath([at(index, inner), at(index, inner + 1 + share * reach)]), on ? 'accent' : share >= 0.6 ? 'muted' : 'quiet', width);
  });
  // All the names of a week or a year; of a day the four quarters.
  const every = data.length <= 12 ? 1 : data.length / 4;
  for (let place = 0; place < data.length; place += every) {
    const index = Math.round(place);
    const [x, y] = at(index, inner + reach + 14);
    const side = x - cx;
    const anchor = Math.abs(side) < 12 ? 'middle' : side > 0 ? 'start' : 'end';
    words(svg, x, y + 4, fit(data[index].label, anchor === 'middle' ? 120 : WIDTH / 2 - Math.abs(side), 12), { tone: 'muted', size: 12, anchor });
  }
  const centre = data.find((row) => lit.has(row.label)) || largestBy(data, (row) => row.value);
  if (centre) {
    const [name, size] = sized(centre.label, 82, [18, 15, 13]);
    words(svg, cx, cy - 1, name, { size, anchor: 'middle' });
    words(svg, cx, cy + 16, fit(amount(centre.value, chart.unit), 78, 12), { tone: 'muted', size: 12, anchor: 'middle' });
  }
  return svg;
}

const DAY = 86400000;
export function renderCalendar(document, chart, options) {
  const values = new Map(chart.data.map((row) => [Date.parse(`${row.date}T00:00:00Z`), row.value]));
  const times = [...values.keys()];
  const [first, last] = [Math.min(...times), Math.max(...times)];
  // Monday is the first row.
  const weekday = (time) => (new Date(time).getUTCDay() + 6) % 7;
  const weekOf = (time) => Math.floor(((time - first) / DAY + weekday(first)) / 7);
  const weeks = weekOf(last) + 1;
  const dayWidth = weeks > 30 ? 0 : 28;
  const cell = Math.min(24, (WIDTH - dayWidth) / weeks);
  const height = Math.max(11, Math.min(cell, 22));
  const gap = cell < 10 ? 1.2 : 2;
  const svg = createCanvas(document, 'calendar', 18 + 7 * height, options);
  const top = Math.max(...values.values()) || 1;
  if (dayWidth) [0, 2, 4, 6].forEach((day) => words(svg, 0, 18 + day * height + height / 2 + 4, fit(dateText(Date.UTC(2024, 0, 1 + day), { weekday: 'short' }), 26, 12), { tone: 'muted', size: 12 }));
  const months = [];
  for (let time = first; time <= last; time += DAY) {
    const x = dayWidth + weekOf(time) * cell;
    const value = values.get(time);
    const share = (value || 0) / top;
    const square = box(svg, x, 18 + weekday(time) * height, cell - gap, height - gap, share > 0.62 ? 'accent' : 'none', { rx: Math.min(3, cell / 6) });
    if (share <= 0.62) square.style.fill = step(share ? 0.18 + share : 0);
    if (value !== undefined) mark(square, dateText(time, { month: 'long', day: 'numeric' }), amount(value, chart.unit), { focus: false });
    const date = new Date(time);
    if (time === first || date.getUTCDate() === 1) months.push({ x, label: dateText(time, { month: 'short' }) });
  }
  // A month is named where it begins; the first one only when enough of it is there. When there is no room for all, every second or third.
  const widths = months.map((month) => textWidth(month.label, 12) + 6);
  const named = months.filter((month, index) => month.x + widths[index] - 6 <= WIDTH && !(index === 0 && months[1] && months[1].x < widths[0]));
  let every = 1;
  while (named.some((month, index) => index % every === 0 && named[index + every] && named[index + every].x < month.x + textWidth(month.label, 12) + 6)) every += 1;
  named.filter((_, index) => index % every === 0).forEach((month) => words(svg, month.x, 11, month.label, { tone: 'muted', size: 12 }));
  return svg;
}

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
function roundSteps(min, max, count) {
  const raw = (max - min || Math.abs(max) || 1) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const size = [1, 2, 2.5, 5, 10].map((part) => part * power).find((part) => part >= raw * 0.999);
  const steps = [];
  for (let value = Math.floor(min / size) * size; value <= max + size * 0.999 && steps.length < 12; value += size) steps.push(Number(value.toPrecision(12)));
  return steps;
}

export function renderBeeswarm(document, chart, options) {
  const { data } = chart;
  const nameWidth = Math.min(96, Math.max(...data.map((row) => textWidth(row.label, 14))));
  const all = data.flatMap((row) => row.values);
  const ticks = roundSteps(Math.min(...all), Math.max(...all), 4);
  const x = scale(ticks[0], ticks.at(-1), nameWidth + 18, WIDTH - 10);
  const row = 68;
  // As large as the fullest place allows.
  const stacks = (size) => data.map((group) => { const counts = new Map(); return [...group.values].sort((a, b) => a - b).map((value) => { const place = Math.round(x(value) / size); counts.set(place, (counts.get(place) || 0) + 1); return [place * size, counts.get(place), value]; }); });
  let size = 8;
  while (size > 5 && Math.max(...stacks(size).flat().map(([, count]) => count)) * size > row - 22) size -= 0.4;
  const svg = createCanvas(document, 'beeswarm', data.length * row + 22, options);
  const lit = highlightOf(chart, []);
  stacks(size).forEach((dots, index) => {
    const group = data[index];
    const y = 40 + index * row;
    const on = lit.size ? lit.has(group.label) : index === 0;
    const mean = average(group.values);
    const part = mark(put(svg, 'g'), group.label, [['', amount(mean, chart.unit, 1)], ['', `${numberText(Math.min(...group.values))} – ${amount(Math.max(...group.values), chart.unit)}`], ['', `n = ${group.values.length}`]]);
    box(part, 0, y - row / 2, WIDTH, row, 'none');
    words(part, 0, y + 5, fit(group.label, nameWidth + 2, 14), { size: 14 });
    // A place with more than it can hold: its dots lie over each other a little.
    const pitch = Math.min(size, (row - 22) / Math.max(...dots.map(([, count]) => count)));
    dots.forEach(([place, count]) => dot(part, place, y + (count % 2 ? -1 : 1) * Math.floor(count / 2) * pitch, size * 0.45, on ? 'accent' : 'quiet'));
    // A line at the average, unless all the dots are there already.
    if (Math.min(...group.values) !== Math.max(...group.values)) {
      stroke(part, `M${round(x(mean))} ${y - 23}V${y + 23}`, 'page', 6);
      stroke(part, `M${round(x(mean))} ${y - 23}V${y + 23}`, 'ink', 2);
    }
    const text = amount(mean, chart.unit, 1);
    words(part, Math.min(WIDTH - textWidth(text, 12) / 2, x(mean)), y - 28, text, { size: 12, anchor: 'middle' });
  });
  axisNames(svg, ticks.map((tick) => ({ x: x(tick), label: numberText(tick) })), data.length * row + 18, { max: ticks.length });
  return svg;
}

export function renderLikert(document, chart, options) {
  const { data, series } = chart;
  const total = (row) => series.reduce((sum, item) => sum + row[item.key], 0);
  const parts = data.map((row) => series.map((item) => ({ ...item, share: (row[item.key] / total(row)) * 100 })));
  const sideOf = (row, side) => parts[row].filter((part) => part.side === side).reduce((sum, part) => sum + part.share, 0);
  const reach = (side) => Math.max(...data.map((_, row) => sideOf(row, side) + sideOf(row, 'neutral') / 2));
  const [leftReach, rightReach] = [reach('negative'), reach('positive')];
  const percent = 38;
  const unit = (WIDTH - 2 * percent) / (leftReach + rightReach);
  const zero = percent + leftReach * unit;
  const lit = highlightOf(chart, [data[data.map((_, row) => sideOf(row, 'negative')).reduce((best, value, row, all) => (value > all[best] ? row : best), 0)].label]);
  const each = 54;
  const svg = createCanvas(document, 'likert', 20 + data.length * each, options);
  const negatives = series.filter((item) => item.side === 'negative');
  const positives = series.filter((item) => item.side === 'positive');
  words(svg, zero - 6, 11, fit(chart.negativeLabel || negatives[0].label, zero - 6, 12), { tone: 'muted', size: 12, anchor: 'end' });
  words(svg, zero + 6, 11, fit(chart.positiveLabel || positives.at(-1).label, WIDTH - zero - 6, 12), { tone: 'muted', size: 12 });
  data.forEach((row, index) => {
    const y = 40 + index * each;
    const on = lit.has(row.label);
    const group = put(svg, 'g');
    words(group, 0, y - 6, fit(row.label, WIDTH), { tone: on ? 'ink' : 'muted' });
    let x = zero - (sideOf(index, 'negative') + sideOf(index, 'neutral') / 2) * unit;
    const start = x;
    parts[index].forEach((part) => {
      const place = parts[index].filter((other) => other.side === part.side);
      // The ends of the scale are the strong answers and are darker.
      const strong = part.side === 'negative' ? part.key === negatives[0].key : part.side === 'positive' ? part.key === positives.at(-1).key : false;
      const tone = part.side === 'negative' ? (on ? 'accent' : strong && place.length > 1 ? 'muted' : 'quiet') : part.side === 'positive' && (strong || place.length === 1) ? 'quiet' : 'soft';
      const width = part.share * unit;
      if (width > 0) mark(box(group, x, y, Math.max(1, width - 1.5), 26, tone), row.label, [[part.label, amount(part.share, '%', 0)]], { focus: data.length * series.length <= 40 });
      x += width;
    });
    words(group, start - 7, y + 18, amount(sideOf(index, 'negative'), '%', 0), { tone: on ? 'ink' : 'muted', anchor: 'end' });
    words(group, x + 6, y + 18, amount(sideOf(index, 'positive'), '%', 0), { tone: 'muted' });
  });
  return svg;
}

const timeOf = (date) => { const [year, month = 1, day = 1] = date.replace(/^-/, '').split('-').map(Number); const time = new Date(Date.UTC(2000, month - 1, day)); time.setUTCFullYear(date.startsWith('-') ? -year : year); return time.getTime(); };
const YEAR = 365.2425 * DAY;
function gapText(from, to, exact) {
  const days = Math.round((to - from) / DAY);
  if (exact === 'day' && days < 730) return unitText(days, 'day');
  if (exact !== 'year' && days < 1826) return unitText(Math.max(1, Math.round(days / (365.2425 / 12))), 'month');
  return unitText(Math.round((to - from) / YEAR), 'year');
}
export function renderTimeline(document, chart, options) {
  const { data } = chart;
  const times = data.map((row) => timeOf(row.date));
  const exact = data.every((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date)) ? 'day' : data.every((row) => /^\d{4}-/.test(row.date)) ? 'month' : 'year';
  const oneYear = data.every((row) => row.date.slice(0, 4) === data[0].date.slice(0, 4));
  const dateLabel = (row, index) => (/^-?\d{1,4}$/.test(row.date) ? row.date : dateText(times[index], row.date.length > 7 ? { ...(oneYear ? {} : { year: 'numeric' }), month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'numeric' }));
  const labels = data.map(dateLabel);
  const x = Math.min(110, Math.max(...labels.map((label) => textWidth(label)))) + 20;
  // To scale, but never so near that the words of two events touch.
  const span = times.at(-1) - times[0] || 1;
  const free = Math.max(150, data.length * 26);
  const heights = times.slice(1).map((time, index) => 36 + ((time - times[index]) / span) * free);
  const places = heights.reduce((list, height) => [...list, list.at(-1) + height], [12]);
  const svg = createCanvas(document, 'timeline', places.at(-1) + 14, options);
  const gaps = times.slice(1).map((time, index) => time - times[index]);
  const longest = gaps.length > 1 && largestBy(gaps, (gap) => gap);
  data.forEach((row, index) => {
    const y = places[index];
    if (index < gaps.length) {
      const on = gaps[index] === longest;
      stroke(svg, `M${x} ${y + 13}V${places[index + 1] - 13}`, on ? 'accent' : 'soft', 10);
      if (gaps[index] > 0) words(svg, x + 20, (y + places[index + 1]) / 2 + 4, gapText(times[index], times[index + 1], exact), { tone: on ? 'ink' : 'muted', size: 12 });
    }
    dot(svg, x, y, 7, 'ink');
    words(svg, x - 16, y + 5, labels[index], { tone: 'muted', anchor: 'end' });
    const name = words(svg, x + 20, y + 5, fit(row.label, WIDTH - x - 20, 15), { size: 15 });
    if (textWidth(row.label, 15) > WIDTH - x - 20) mark(name, labels[index], row.label);
  });
  return svg;
}

export function renderSmallMultiples(document, chart, options) {
  const { data, series } = chart;
  const columns = series.length > 4 ? 3 : 2;
  const width = (WIDTH - (columns - 1) * 20) / columns;
  const plot = columns === 3 ? 64 : 78;
  const each = plot + 48;
  const svg = createCanvas(document, 'multiples', Math.ceil(series.length / columns) * each - 22, options);
  const valuesOf = (item) => data.map((row) => row[item.key]).filter((value) => value !== undefined);
  const all = series.flatMap(valuesOf);
  // One scale for all of them, from zero, so that they can be compared.
  const [low, high] = [Math.min(0, ...all), Math.max(0, ...all)];
  const growth = (item) => { const values = valuesOf(item); return values.at(-1) - values[0]; };
  const lit = highlightOf(chart, [largestBy(series, growth)?.label]);
  series.forEach((item, index) => {
    const left = (index % columns) * (width + 20);
    const top = Math.floor(index / columns) * each;
    const on = lit.has(item.label);
    const y = scale(low, high, top + 24 + plot, top + 26);
    const x = scale(0, data.length - 1, left + 2, left + width - 2);
    const points = data.map((row, place) => [x(place), row[item.key]]).filter(([, value]) => value !== undefined).map(([place, value]) => [place, y(value)]);
    const values = valuesOf(item);
    const last = numberText(values.at(-1), 1);
    const group = mark(put(svg, 'g'), item.label, [[data[0].label, amount(values[0], chart.unit)], [data.at(-1).label, amount(values.at(-1), chart.unit)]]);
    box(group, left, top, width, each - 24, 'none');
    put(group, 'path', { d: `${linePath(points)}L${round(points.at(-1)[0])} ${round(y(0))}L${round(points[0][0])} ${round(y(0))}Z`, class: 'f-soft' });
    stroke(group, linePath(points), on ? 'accent' : 'muted', on ? 3 : 1.8);
    words(group, left, top + 12, fit(item.label, width - textWidth(last) - 8), { tone: on ? 'ink' : 'muted' });
    words(group, left + width, top + 12, last, { tone: on ? 'ink' : 'muted', anchor: 'end' });
  });
  return svg;
}

export function renderProportional(document, chart, options) {
  const rows = [...chart.data].sort((a, b) => b.value - a.value);
  const size = (value) => (chart.measure === 'diameter' ? value : Math.sqrt(value)) / (chart.measure === 'diameter' ? rows[0].value : Math.sqrt(rows[0].value));
  const circle = (row, largest) => {
    const radius = Math.max(1.5, (size(row.value) * largest) / 2);
    const name = fit(row.label, 96, 12);
    const inside = radius * 2 > Math.max(textWidth(name, 15), textWidth(amount(row.value, chart.unit), 12)) + 18;
    return { row, radius, name, inside, width: Math.max(radius * 2, inside ? 0 : Math.max(textWidth(name, 12), textWidth(numberText(row.value), 12))), height: radius * 2 + (inside ? 0 : 36) };
  };
  // Lines of circles in a place this wide, the names of the small ones below them.
  const lay = (items, width) => {
    const lines = [];
    items.forEach((item) => {
      const line = lines.at(-1);
      if (line && line.width + 14 + item.width <= width) { line.items.push(item); line.width += 14 + item.width; } else lines.push({ items: [item], width: item.width });
    });
    lines.forEach((line) => { line.round = Math.max(...line.items.map((item) => item.radius * 2)); line.height = line.round + (line.items.some((item) => !item.inside) ? 36 : 0); });
    return { lines, width: Math.max(...lines.map((line) => line.width)), height: lines.reduce((sum, line) => sum + line.height + 14, -14) };
  };
  // The largest on the left and the others beside it, as large as fits; when they do not fit beside it, all of them in lines.
  let largest = 212;
  let items = [];
  let others = null;
  for (; largest >= 110; largest -= 6) {
    items = rows.map((row) => circle(row, largest));
    others = lay(items.slice(1), WIDTH - items[0].width - 22);
    if (items[0].width + 22 + others.width <= WIDTH && others.height <= Math.max(items[0].height, 220)) break;
    others = null;
  }
  for (largest = 130; !others && (largest === 130 || (largest >= 40 && lay(items, WIDTH).height > 260)); largest -= 6) items = rows.map((row) => circle(row, largest));
  const first = others ? lay(items.slice(0, 1), WIDTH) : lay(items, WIDTH);
  const height = Math.max(first.height, others?.height || 0);
  const svg = createCanvas(document, 'proportional', height + 4, options);
  const lit = highlightOf(chart, []);
  const draw = ({ lines }, left, from) => {
    let top = from + 2;
    lines.forEach((line) => {
      let x = left;
      line.items.forEach(({ row, radius, name, inside, width }) => {
        const on = lit.has(row.label);
        const middle = x + width / 2;
        const floor = top + line.round;
        const group = mark(put(svg, 'g'), row.label, amount(row.value, chart.unit));
        dot(group, middle, floor - radius, radius, on ? 'accent' : row === rows[0] ? 'quiet' : 'muted');
        if (inside) {
          const tone = on ? 'on-accent' : row === rows[0] ? 'ink' : 'page';
          words(group, middle, floor - radius + 1, name, { size: 15, anchor: 'middle', tone });
          words(group, middle, floor - radius + 18, amount(row.value, chart.unit), { size: 12, anchor: 'middle', tone });
        } else {
          words(group, middle, floor + 17, name, { size: 12, anchor: 'middle' });
          words(group, middle, floor + 33, numberText(row.value), { size: 12, anchor: 'middle', tone: 'muted' });
        }
        x += width + 14;
      });
      top += line.height + 14;
    });
  };
  draw(first, 0, (height - first.height) / 2);
  if (others) draw(others, items[0].width + 22, (height - others.height) / 2);
  return svg;
}
