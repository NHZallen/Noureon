// The charts of NOU-256 (docs/superpowers/specs/2026-12-24-new-charts-design.md): what a model may write for each, brought into one form.
// Each function takes the chart as the model wrote it and gives { ok: true, value } with the fields that belong to its type, or { ok: false, reason }.
// Used by the page and by the server.

import { seriesFromDatasets, toSeries } from './chart-series.js';
import { findTile, findTileMap } from './tile-maps.js';

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const fail = (reason, rowIndex) => ({ ok: false, reason, ...(rowIndex === undefined ? {} : { rowIndex }) });
const text = (value, max = 120) => (value == null || typeof value === 'object' ? '' : String(value).trim().slice(0, max));

/** A number, also from "1,200", "45%" or "NT$ 30"; NaN for anything else. */
export function readNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || !value.trim()) return NaN;
  if (Number.isFinite(Number(value))) return Number(value);
  const match = /^(?:[A-Z]{0,3}[$€£¥₽]\s*)?([-+−]?)\s*(\d{1,3}(?:[,\u00a0\u202f ]\d{3})+(?:\.\d+)?|\d*\.?\d+)\s*[%％]?$/.exec(value.trim());
  return match ? Number(`${match[1] === '−' ? '-' : match[1]}${match[2].replace(/[,\u00a0\u202f ]/g, '')}`) : NaN;
}
const has = Number.isFinite;

// The rows, also from Chart.js's `data: { labels, datasets }`.
function rowsOf(input) {
  const { data } = input;
  if (Array.isArray(data)) return data.filter(isRecord);
  if (!isRecord(data) || !Array.isArray(data.labels) || !Array.isArray(data.datasets)) return [];
  const sets = data.datasets.filter(isRecord);
  return sets.length > 1 ? seriesFromDatasets(data.labels, sets).data : data.labels.map((label, index) => ({ label, value: sets[0]?.data?.[index] }));
}
function seriesRows(input) {
  if (isRecord(input.data) && Array.isArray(input.data.labels) && Array.isArray(input.data.datasets)) return seriesFromDatasets(input.data.labels, input.data.datasets.filter(isRecord));
  return Array.isArray(input.data) && input.data.length && input.data.every(isRecord) ? toSeries(input.data, input.series) : null;
}

// The names a model asks to be seen first, of those that are there.
function highlighted(input, names) {
  const wanted = (Array.isArray(input.highlight) ? input.highlight : [input.highlight]).map((name) => text(name));
  const found = names.filter((name) => wanted.includes(name));
  return found.length ? { highlight: found } : {};
}

/** @typedef {{ ok: boolean, reason?: string, rowIndex?: number, value?: any, sources?: any }} Result */

/** Rows of a name and one number. @returns {Result} */
function labelled(input, { min = 1, max = 40, positive = false } = {}) {
  const rows = rowsOf(input);
  if (rows.length < min) return fail('empty-data');
  if (rows.length > max) return fail('too-many-data-points');
  const data = [];
  for (const [index, row] of rows.entries()) {
    const label = text(row.label ?? row.name ?? row.x ?? row.date);
    const value = readNumber(row.value ?? row.y);
    if (!label) return fail('invalid-label', index);
    if (!has(value) || (positive && value < 0)) return fail('invalid-value', index);
    data.push({ label, value });
  }
  return { ok: true, value: { data, ...highlighted(input, data.map((row) => row.label)) } };
}

// Before and after: a dumbbell and a slope take the same rows.
function twoTimes(input, max) {
  const series = seriesRows(input);
  const two = series?.series.length === 2 && !series.series.some((item) => ['from', 'to', 'before', 'after', 'start', 'end'].includes(item.key)) ? series : null;
  const rows = two ? two.data.map((row) => ({ label: row.label, from: row[two.series[0].key], to: row[two.series[1].key] })) : rowsOf(input);
  if (!rows.length) return fail('empty-data');
  if (rows.length > max) return fail('too-many-data-points');
  const data = [];
  for (const [index, row] of rows.entries()) {
    const label = text(row.label ?? row.name);
    const from = readNumber(row.from ?? row.before ?? row.start);
    const to = readNumber(row.to ?? row.after ?? row.end);
    if (!label) return fail('invalid-label', index);
    if (!has(from) || !has(to)) return fail('invalid-value', index);
    data.push({ label, from, to });
  }
  const fromLabel = text(input.fromLabel ?? input.beforeLabel ?? two?.series[0].label, 40);
  const toLabel = text(input.toLabel ?? input.afterLabel ?? two?.series[1].label, 40);
  return { ok: true, value: { data, ...(fromLabel ? { fromLabel } : {}), ...(toLabel ? { toLabel } : {}), ...highlighted(input, data.map((row) => row.label)) } };
}

/** Several sets over the same rows; `gaps`: a set may miss a number. @returns {Result} */
function manySets(input, { minSeries = 2, maxSeries = 12, maxRows = 60, gaps = false } = {}) {
  const found = seriesRows(input);
  if (!found || found.series.length < minSeries || found.series.length > maxSeries) return fail('invalid-series');
  if (found.data.length > maxRows) return fail('too-many-data-points');
  const series = found.series.map((item) => ({ key: text(item.key, 80), label: text(item.label ?? item.key), source: item }));
  const data = [];
  for (const [index, row] of found.data.entries()) {
    const label = text(row.label ?? row.x);
    if (!label) return fail('invalid-label', index);
    const next = { label };
    for (const item of series) {
      const value = readNumber(row[item.source.key]);
      if (!has(value) && !gaps) return fail('invalid-value', index);
      if (has(value)) next[item.key] = value;
    }
    data.push(next);
  }
  return { ok: true, value: { series: series.map(({ key, label }) => ({ key, label })), data, ...highlighted(input, series.map((item) => item.label)) }, sources: found.series };
}

function bump(input) {
  const sets = manySets(input, { maxSeries: 10, maxRows: 14 });
  if (!sets.ok) return sets;
  const { series, data, highlight } = sets.value;
  if (data.length < 2) return fail('empty-data');
  // The places when the numbers are places (1 to n, each once); otherwise the largest number is first.
  const arePlaces = data.every((row) => new Set(series.map((item) => row[item.key])).size === series.length && series.every((item) => Number.isInteger(row[item.key]) && row[item.key] >= 1 && row[item.key] <= series.length));
  const places = arePlaces ? data : data.map((row) => {
    const order = [...series].sort((a, b) => row[b.key] - row[a.key]);
    return { label: row.label, ...Object.fromEntries(order.map((item, index) => [item.key, index + 1])) };
  });
  return { ok: true, value: { series, data: places, ...(highlight ? { highlight } : {}) } };
}

function forecast(input) {
  const rows = rowsOf(input);
  if (rows.length < 3) return fail('empty-data');
  if (rows.length > 120) return fail('too-many-data-points');
  const data = [];
  for (const [index, row] of rows.entries()) {
    const label = text(row.label ?? row.date ?? row.x);
    const value = readNumber(row.value ?? row.y);
    const low = readNumber(row.low ?? row.min ?? row.lower);
    const high = readNumber(row.high ?? row.max ?? row.upper);
    if (!label) return fail('invalid-label', index);
    if (!has(value)) return fail('invalid-value', index);
    const ahead = has(low) && has(high);
    if (ahead && !(low <= value && value <= high)) return fail('invalid-range', index);
    // What comes after the first forecast is a forecast too.
    if (!ahead && data.at(-1)?.low !== undefined) return fail('invalid-range', index);
    data.push({ label, value, ...(ahead ? { low, high } : {}) });
  }
  const first = data.findIndex((row) => row.low !== undefined);
  return first > 0 ? { ok: true, value: { data } } : fail('missing-forecast');
}

function bullet(input) {
  const rows = rowsOf(input);
  if (!rows.length) return fail('empty-data');
  if (rows.length > 12) return fail('too-many-data-points');
  const data = [];
  for (const [index, row] of rows.entries()) {
    const label = text(row.label ?? row.name);
    const value = readNumber(row.value ?? row.actual);
    const target = readNumber(row.target ?? row.goal ?? input.target ?? (text(input.unit) === '%' ? 100 : undefined));
    if (!label) return fail('invalid-label', index);
    if (!has(value) || value < 0) return fail('invalid-value', index);
    if (!has(target) || target <= 0) return fail('invalid-target', index);
    data.push({ label, value, target });
  }
  return { ok: true, value: { data, ...highlighted(input, data.map((row) => row.label)) } };
}

function tilemap(input) {
  const rows = rowsOf(input);
  if (!rows.length) return fail('empty-data');
  if (rows.length > 80) return fail('too-many-data-points');
  const map = findTileMap(input.map ?? input.region);
  const data = [];
  const taken = new Set();
  for (const [index, row] of rows.entries()) {
    const label = text(row.label ?? row.name ?? row.region ?? row.code, 40);
    const value = readNumber(row.value);
    const tile = map ? findTile(map, label) || findTile(map, row.code) : { col: Number(row.col), row: Number(row.row), code: text(row.code, 4) };
    if (!label) return fail('invalid-label', index);
    if (!has(value)) return fail('invalid-value', index);
    if (!tile || !Number.isInteger(tile.col) || !Number.isInteger(tile.row) || tile.col < 0 || tile.row < 0 || tile.col > 15 || tile.row > 15) return fail('unknown-region', index);
    if (taken.has(`${tile.col}/${tile.row}`)) return fail('region-twice', index);
    taken.add(`${tile.col}/${tile.row}`);
    data.push({ label, value, col: tile.col, row: tile.row, ...(tile.code ? { code: tile.code } : {}) });
  }
  return { ok: true, value: { data, ...(map ? { map: text(input.map ?? input.region, 40) } : {}), ...highlighted(input, data.map((row) => row.label)) } };
}

const DAY = 86400000;
const dayOf = (value) => {
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text(value, 40));
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const time = Date.UTC(year, month - 1, day);
  return new Date(time).getUTCMonth() === month - 1 ? time : null;
};
const isoDay = (time) => new Date(time).toISOString().slice(0, 10);

function calendar(input) {
  const start = dayOf(input.start);
  const values = Array.isArray(input.values) ? input.values : null;
  // One number for each day from `start` on (null: nothing that day), or rows of a date and a number.
  const rows = values && start !== null ? values.map((value, index) => ({ date: isoDay(start + index * DAY), value })).filter((row) => row.value != null) : rowsOf(input);
  if (!rows.length) return fail('empty-data');
  const days = new Map();
  for (const [index, row] of rows.entries()) {
    const time = dayOf(row.date ?? row.label ?? row.x);
    const value = readNumber(row.value);
    if (time === null) return fail('invalid-date', index);
    if (!has(value) || value < 0) return fail('invalid-value', index);
    days.set(time, value);
  }
  const order = [...days.keys()].sort((a, b) => a - b);
  if ((order.at(-1) - order[0]) / DAY > 400) return fail('too-many-data-points');
  return { ok: true, value: { data: order.map((time) => ({ date: isoDay(time), value: days.get(time) })) } };
}

function beeswarm(input) {
  const rows = rowsOf(input);
  if (!rows.length) return fail('empty-data');
  const data = [];
  for (const [index, row] of rows.entries()) {
    const label = text(row.label ?? row.name);
    const values = (Array.isArray(row.values) ? row.values : Array.isArray(row.value) ? row.value : []).map(readNumber);
    if (!label) return fail('invalid-label', index);
    if (!values.length || !values.every(has)) return fail('invalid-value', index);
    data.push({ label, values });
  }
  if (data.length > 8 || data.reduce((sum, row) => sum + row.values.length, 0) > 600) return fail('too-many-data-points');
  return { ok: true, value: { data, ...highlighted(input, data.map((row) => row.label)) } };
}

function likert(input) {
  const sets = manySets(input, { maxSeries: 7, maxRows: 12 });
  if (!sets.ok) return sets;
  const { series, data, highlight } = sets.value;
  if (data.some((row) => series.some((item) => row[item.key] < 0) || !series.some((item) => row[item.key] > 0))) return fail('invalid-value');
  const middle = (series.length - 1) / 2;
  const sided = series.map((item, index) => {
    const side = text(sets.sources[index].side).toLowerCase();
    return { ...item, side: ['negative', 'neutral', 'positive'].includes(side) ? side : index < middle ? 'negative' : index > middle ? 'positive' : 'neutral' };
  });
  if (!sided.some((item) => item.side === 'negative') || !sided.some((item) => item.side === 'positive')) return fail('invalid-series');
  const negativeLabel = text(input.negativeLabel, 40);
  const positiveLabel = text(input.positiveLabel, 40);
  const marked = highlight || highlighted(input, data.map((row) => row.label)).highlight;
  return { ok: true, value: { series: sided, data, ...(negativeLabel ? { negativeLabel } : {}), ...(positiveLabel ? { positiveLabel } : {}), ...(marked ? { highlight: marked } : {}) } };
}

// 2026-03-15, 2026-03 or 1945: how exact the date is stays with it.
function momentOf(value) {
  const source = text(value, 40);
  const day = dayOf(source);
  if (day !== null) return { date: isoDay(day), time: day };
  const month = /^(\d{4})[-/.](\d{1,2})$/.exec(source);
  if (month && Number(month[2]) >= 1 && Number(month[2]) <= 12) return { date: `${month[1]}-${month[2].padStart(2, '0')}`, time: Date.UTC(Number(month[1]), Number(month[2]) - 1, 1) };
  const year = /^(-?\d{1,4})$/.exec(source);
  if (!year) return null;
  const start = new Date(Date.UTC(2000, 0, 1));
  start.setUTCFullYear(Number(year[1]));
  return { date: String(Number(year[1])), time: start.getTime() };
}

function timeline(input) {
  const rows = rowsOf(input);
  if (rows.length < 2) return fail('empty-data');
  if (rows.length > 24) return fail('too-many-data-points');
  const data = [];
  for (const [index, row] of rows.entries()) {
    const label = text(row.label ?? row.name ?? row.event);
    const moment = momentOf(row.date ?? row.time ?? row.start);
    if (!label) return fail('invalid-label', index);
    if (!moment) return fail('invalid-date', index);
    data.push({ label, ...moment });
  }
  data.sort((a, b) => a.time - b.time);
  return { ok: true, value: { data: data.map(({ label, date }) => ({ label, date })) } };
}

function proportional(input) {
  const rows = labelled(input, { min: 2, max: 14, positive: true });
  if (!rows.ok) return rows;
  if (!rows.value.data.some((row) => row.value > 0)) return fail('invalid-value');
  // `diameter`: the numbers are widths (planets, coins); otherwise the area shows the amount.
  return { ok: true, value: { ...rows.value, measure: input.measure === 'diameter' ? 'diameter' : 'area' } };
}

export const BREAKDOWN_VIEWS = Object.freeze(['compare', 'share', 'stack']);
function breakdown(input) {
  const rows = labelled(input, { min: 2, max: 10, positive: true });
  if (!rows.ok) return rows;
  if (!rows.value.data.some((row) => row.value > 0)) return fail('invalid-value');
  const asked = (Array.isArray(input.views) ? input.views : []).map((view) => (isRecord(view) ? view : { view }));
  const views = BREAKDOWN_VIEWS.map((view) => ({ view, label: text(asked.find((item) => item.view === view)?.label, 24) }));
  return { ok: true, value: { ...rows.value, ...(views.some((view) => view.label) ? { views } : {}) } };
}

// Where a step or a word points: the name of a row, or its number from 1.
function rowIndex(data, value) {
  const name = text(value);
  const byName = data.findIndex((row) => row.label === name);
  if (byName >= 0) return byName;
  return Number.isInteger(value) && value >= 1 && value <= data.length ? value - 1 : -1;
}

function story(input) {
  const rows = labelled(input, { min: 3, max: 120 });
  if (!rows.ok) return rows;
  const { data } = rows.value;
  const steps = [];
  for (const step of (Array.isArray(input.steps) ? input.steps : []).filter(isRecord)) {
    const from = rowIndex(data, step.from);
    const to = rowIndex(data, step.to ?? step.from);
    const words = text(step.text ?? step.caption, 240);
    if (from < 0 || to < from || !words) return fail('invalid-step');
    steps.push({ from: data[from].label, to: data[to].label, text: words });
  }
  return steps.length >= 2 && steps.length <= 8 ? { ok: true, value: { data, steps } } : fail('invalid-step');
}

function readout(input) {
  const rows = labelled(input, { min: 3, max: 200 });
  return rows.ok ? { ok: true, value: { data: rows.value.data } } : rows;
}

/** The words of a `linked` chart in parts: plain text, or words that belong to rows ([[weekend|Sat,Sun]]). */
export function linkedParts(source, labels) {
  const parts = [];
  let last = 0;
  for (const match of String(source).matchAll(/\[\[([^[\]|]{1,80})\|([^[\]]{1,300})\]\]/g)) {
    const names = match[2].split(/[,，、]/).map((name) => name.trim()).filter(Boolean);
    if (match.index > last) parts.push({ text: source.slice(last, match.index) });
    const known = names.filter((name) => labels.includes(name));
    parts.push(known.length ? { text: match[1], labels: known } : { text: match[1] });
    last = match.index + match[0].length;
  }
  if (last < source.length) parts.push({ text: source.slice(last) });
  return parts;
}

function linked(input) {
  const rows = labelled(input, { min: 2, max: 24, positive: true });
  if (!rows.ok) return rows;
  const words = text(input.text, 1200);
  const { data } = rows.value;
  return linkedParts(words, data.map((row) => row.label)).some((part) => part.labels) ? { ok: true, value: { data, text: words } } : fail('missing-links');
}

const COLUMN_KINDS = ['text', 'number', 'bar', 'spark', 'change'];
function miniTable(input) {
  const rows = rowsOf(input);
  if (!rows.length) return fail('empty-data');
  if (rows.length > 30) return fail('too-many-data-points');
  const asked = (Array.isArray(input.columns) ? input.columns : []).map((column) => (isRecord(column) ? column : { key: column }));
  const keys = asked.length ? asked : [...new Set(rows.flatMap((row) => Object.keys(row)))].map((key) => ({ key }));
  let bar = asked.some((column) => column.kind === 'bar');
  const columns = [];
  for (const column of keys.slice(0, 7)) {
    const key = text(column.key ?? column.label, 80);
    const cells = rows.map((row) => row[key]).filter((cell) => cell != null);
    if (!key || !cells.length) continue;
    const lists = cells.every((cell) => Array.isArray(cell) && cell.length > 1 && cell.map(readNumber).every(has));
    const numbers = cells.every((cell) => has(readNumber(cell)));
    let kind = COLUMN_KINDS.includes(column.kind) ? column.kind : null;
    if (lists) kind = 'spark';
    else if (kind === 'spark' || (!numbers && kind !== 'text') || cells.some(Array.isArray)) kind = 'text';
    else if (!kind) {
      kind = cells.some((cell) => /^\s*[-+−]/.test(String(cell))) ? 'change' : bar ? 'number' : 'bar';
      bar ||= kind === 'bar';
    }
    if (kind === 'bar' && cells.some((cell) => readNumber(cell) < 0)) kind = 'number';
    columns.push({ key, label: text(column.label ?? key, 40), kind, ...(text(column.unit, 12) ? { unit: text(column.unit, 12) } : {}) });
  }
  if (columns.length < 2 || !columns.some((column) => column.kind === 'bar' || column.kind === 'spark')) return fail('invalid-columns');
  const data = rows.map((row) => Object.fromEntries(columns.filter((column) => row[column.key] != null).map(({ key, kind }) => [key, kind === 'spark' ? row[key].map(readNumber) : kind === 'bar' || kind === 'number' ? readNumber(row[key]) : text(row[key], 80)])));
  return { ok: true, value: { columns, data, ...highlighted(input, data.map((row) => String(row[columns[0].key] ?? ''))) } };
}

const PLAIN = { breakdown: 'donut', story: 'line', readout: 'line', linked: 'bar', smallMultiples: 'line' };
/**
 * The chart a file can hold in place of one that only makes sense on a page (it is touched, or it is made of words and cells): the same numbers as a line, bars or a ring. Any other chart
 * comes back as it is; a table with small pictures too, which a document writes as a table (`table: false`: as bars, for a slide).
 */
export function plainChart(chart, { table = true } = {}) {
  const { title, description, unit, data, series } = chart;
  const same = { ...(title ? { title } : {}), ...(description ? { description } : {}), ...(unit ? { unit } : {}) };
  if (PLAIN[chart.type]) return { ...same, type: PLAIN[chart.type], data, ...(series ? { series } : {}) };
  if (chart.type !== 'miniTable' || table) return chart;
  const [name, bar] = [chart.columns[0], chart.columns.find((column) => column.kind === 'bar')];
  return bar ? { ...same, type: 'bar', data: data.filter((row) => row[bar.key] !== undefined).map((row) => ({ label: String(row[name.key] ?? ''), value: row[bar.key] })) } : chart;
}

export const EXTENDED_CHARTS = Object.freeze({
  dumbbell: (input) => twoTimes(input, 14),
  slope: (input) => twoTimes(input, 10),
  bump,
  forecast,
  bullet,
  tilemap,
  clock: (input) => labelled(input, { min: 4, max: 48, positive: true }),
  calendar,
  beeswarm,
  likert,
  timeline,
  smallMultiples: (input) => manySets(input, { maxRows: 60, gaps: true }),
  proportional,
  breakdown,
  story,
  readout,
  linked,
  miniTable
});
