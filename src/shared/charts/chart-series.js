// More than one set of values in one chart (two lines, bars side by side). However a model writes them, a chart has them in one form:
// `series: [{ key, label }]` and rows that hold a number under each key. Used by the page and by the server.

export const SERIES_TYPES = new Set(['bar', 'line', 'area']);
const MAX_SERIES = 12;
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const isNumeric = (value) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value));
const FIELDS_OF_A_ROW = new Set(['label', 'value', 'x', 'y', 'category', 'forecast', 'color', 'unit', 'group', 'note', 'id', 'index']);

const seriesKey = (index) => `series${index + 1}`;

/** Chart.js's `labels` and `datasets` as series and rows. */
export function seriesFromDatasets(labels, datasets) {
  return {
    series: datasets.map((dataset, index) => ({ key: seriesKey(index), label: dataset.label ?? dataset.name ?? `Series ${index + 1}` })),
    data: labels.map((label, row) => ({ label, ...Object.fromEntries(datasets.map((dataset, index) => [seriesKey(index), Array.isArray(dataset.data) ? dataset.data[row] : undefined])) }))
  };
}

// One row for each value, the set named in `category`: the same label comes once for each set.
function seriesFromCategories(rows) {
  const names = [...new Set(rows.map((row) => row.category).filter((name) => name != null && String(name).trim() !== '').map(String))];
  if (names.length < 2 || names.length > MAX_SERIES || rows.some((row) => row.category == null)) return null;
  const labelOf = (row) => String(row.label ?? row.x ?? '');
  const perLabel = new Map();
  for (const row of rows) {
    const sets = perLabel.get(labelOf(row)) || new Map();
    if (sets.has(String(row.category))) return null;
    perLabel.set(labelOf(row), sets.set(String(row.category), row));
  }
  // Each label once: the category is a note on the row, not a second set.
  if (perLabel.size === rows.length) return null;
  return {
    series: names.map((name, index) => ({ key: seriesKey(index), label: name })),
    data: [...perLabel].map(([label, sets]) => {
      const first = [...sets.values()][0];
      return {
        label,
        ...(isNumeric(first.x) ? { x: first.x } : {}),
        ...([...sets.values()].some((row) => row.forecast === true) ? { forecast: true } : {}),
        ...Object.fromEntries(names.map((name, index) => [seriesKey(index), sets.get(name)?.value ?? sets.get(name)?.y]))
      };
    })
  };
}

// Rows with a number under a name of its own ({ label: 'Jan', north: 3, south: 5 }) and nothing that says which are the series.
function seriesFromKeys(rows) {
  if (rows.some((row) => row.value != null || row.y != null)) return null;
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((key) => !FIELDS_OF_A_ROW.has(key) && rows.some((row) => isNumeric(row[key])) && rows.every((row) => row[key] == null || isNumeric(row[key])));
  return keys.length && keys.length <= MAX_SERIES ? { series: keys.map((key) => ({ key, label: key })), data: rows } : null;
}

/** The sets in these rows, however they are written: { series, data }, or null when there is only one value for each row. */
export function toSeries(rows, declared) {
  const items = Array.isArray(declared) ? declared : [];
  const named = items
    .map((item) => (isRecord(item) ? { ...item, key: item.key ?? item.name ?? item.label, label: item.label ?? item.name ?? item.key } : { key: item, label: item }))
    .filter((item) => item.key != null && rows.some((row) => row[item.key] != null));
  if (named.length) return { series: named, data: rows };
  // Sets that carry their own numbers, next to the names of the rows: series: [{ name, data: [1, 2] }].
  const carried = items.filter((item) => isRecord(item) && Array.isArray(item.data));
  return carried.length ? seriesFromDatasets(rows.map((row) => row.label ?? row.x), carried) : seriesFromCategories(rows) || seriesFromKeys(rows);
}

/**
 * The chart with its sets of values as `series` and rows, or the chart as it is when it has one set. One series alone becomes plain rows with a `value`.
 */
export function withSeries(chart) {
  const stacked = chart?.type === 'stackedBar';
  if (!(stacked || SERIES_TYPES.has(chart?.type)) || !Array.isArray(chart.data) || !chart.data.length || !chart.data.every(isRecord)) return chart;
  const { series: declared, ...rest } = chart;
  if (stacked && Array.isArray(declared) && declared.length && declared.every((item) => isRecord(item) && item.key != null)) return chart;
  const found = toSeries(chart.data, declared);
  if (!found) return stacked ? chart : rest;
  if (stacked || found.series.length > 1) return { ...rest, ...found };
  const [only] = found.series;
  return { ...rest, ...(rest.yLabel || only.label === only.key ? {} : { yLabel: only.label }), data: found.data.map((row) => ({ ...row, value: row[only.key] })) };
}

/** The sets of a normalized chart: [{ key, label, values }], one for a chart without `series`. */
export function seriesOf(chart) {
  if (chart.series?.length) return chart.series.map(({ key, label }) => ({ key, label, values: chart.data.map((row) => row[key] ?? null) }));
  return [{ key: null, label: chart.title || '', values: chart.data.map((row) => row.value ?? row.y ?? null) }];
}
