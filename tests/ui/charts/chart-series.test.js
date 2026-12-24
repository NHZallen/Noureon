// Several sets of values in one chart, and values below zero (NOU-255).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Window } from 'happy-dom';

import { normalizeChartSchema } from '../../../src/shared/charts/chart-schema.js';
import { nativeChart } from '../../../src/shared/files/generators/pptx-charts.js';
import { renderAreaChart } from '../../../src/app/ui/charts/area-chart.js';
import { renderBarChart } from '../../../src/app/ui/charts/bar-chart.js';
import { renderStackedBarChart } from '../../../src/app/ui/charts/stacked-bar-chart.js';
import { getPlotBox } from '../../../src/app/ui/charts/chart-utils.js';
import { convertEChartsOptionToChartSchema } from '../../../src/app/ui/charts/echarts-option-adapter.js';
import { createChartFixture, dispatchChartPointer } from './chart-test-helpers.js';

const chartOf = (input) => {
  const result = normalizeChartSchema(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.chart;
};
const withDocument = (work) => {
  const window = new Window({ url: 'https://example.test/' });
  try { return work(window.document); } finally { window.close(); }
};
const TWO = { series: [{ key: 'a', label: 'North' }, { key: 'b', label: 'South' }], data: [{ label: 'Jan', a: 1, b: 5 }, { label: 'Feb', a: 2, b: 4 }] };

test('every way a model writes two sets of values ends in the same form', () => {
  const values = (chart) => [chart.series.map((item) => item.label), chart.data.map((row) => [row.label, ...chart.series.map((item) => row[item.key])])];
  const expected = [['North', 'South'], [['Jan', 1, 5], ['Feb', 2, 4]]];
  const forms = {
    'series and rows': TWO,
    'Chart.js datasets': { data: { labels: ['Jan', 'Feb'], datasets: [{ label: 'North', data: [1, 2] }, { label: 'South', data: [5, 4] }] } },
    'series that carry their numbers': { series: [{ name: 'North', data: [1, 2] }, { name: 'South', data: [5, 4] }], data: [{ label: 'Jan' }, { label: 'Feb' }] },
    'one row for each value': { data: [['Jan', 'North', 1], ['Jan', 'South', 5], ['Feb', 'North', 2], ['Feb', 'South', 4]].map(([label, category, value]) => ({ label, category, value })) },
    'names as keys': { data: [{ label: 'Jan', North: 1, South: 5 }, { label: 'Feb', North: 2, South: 4 }] }
  };
  for (const type of ['line', 'area', 'bar']) for (const [name, form] of Object.entries(forms)) assert.deepEqual(values(chartOf({ type, ...form })), expected, `${type}: ${name}`);
});

test('one set stays plain rows, and a category that is only a note is no second set', () => {
  assert.deepEqual(chartOf({ type: 'line', series: [{ key: 'a', label: 'North' }], data: [{ label: 'Jan', a: 1 }, { label: 'Feb', a: 2 }] }).data, [{ label: 'Jan', value: 1 }, { label: 'Feb', value: 2 }]);
  const noted = chartOf({ type: 'bar', data: [{ label: 'A', value: 1, category: 'x' }, { label: 'B', value: 2, category: 'y' }] });
  assert.equal(noted.series, undefined);
  assert.deepEqual(noted.data[1], { label: 'B', value: 2, category: 'y' });
  assert.equal(chartOf({ type: 'donut', series: [{ key: 'a' }], data: [{ label: 'A', value: 1 }] }).series, undefined, 'only the charts that can show them');
});

test('a line that starts later has a gap, and a set without any number is refused', () => {
  const chart = chartOf({ type: 'line', ...TWO, data: [{ label: 'Jan', a: 1, b: null }, { label: 'Feb', a: 2, b: 4 }] });
  assert.equal('b' in chart.data[0], false);
  assert.equal(normalizeChartSchema({ type: 'stackedBar', ...TWO, data: [{ label: 'Jan', a: 1 }] }).ok, false);
});

test('both lines are drawn, each in a colour of its own, with their names below and both numbers at the pointer', () => {
  const { window, article } = createChartFixture(chartOf({ type: 'line', ...TWO }));
  try {
    const lines = [...article.querySelectorAll('.ac-chart-line-past')];
    assert.equal(lines.length, 2);
    assert.notEqual(lines[0].style.stroke, lines[1].style.stroke);
    assert.deepEqual([...article.querySelectorAll('.ac-chart-legend-label')].map((node) => node.textContent), ['North', 'South']);
    const last = article.querySelector('.ac-chart-line-point[data-chart-index="1"]');
    dispatchChartPointer(window, article.querySelector('.ac-chart-line-hit-area'), 'pointermove', { x: Number(last.getAttribute('cx')), y: 60 });
    assert.match(article.querySelector('.ac-chart-tooltip').textContent, /Feb.*North.*2.*South.*4/);
    assert.equal(article.querySelectorAll('.ac-chart-line-point.is-active').length, 2);
  } finally { window.close(); }
});

test('the name of a line shows that line and steps the others back; once more shows all', () => {
  const { window, article } = createChartFixture(chartOf({ type: 'area', ...TWO }));
  try {
    const name = article.querySelectorAll('.ac-chart-series-legend-item')[1];
    const other = () => [...article.querySelectorAll('.ac-chart-area-line.is-other-series')].map((node) => node.dataset.chartSeriesIndex);
    name.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.deepEqual([...new Set(other())], ['0']);
    assert.equal(name.getAttribute('aria-pressed'), 'true');
    name.dispatchEvent(new window.Event('click', { bubbles: true }));
    assert.deepEqual(other(), []);
  } finally { window.close(); }
});

test('bars of several sets stand side by side and do not cover each other', () => withDocument((document) => {
  const drawn = renderBarChart(document, chartOf({ type: 'bar', ...TWO }));
  const bars = [...drawn.querySelectorAll('.ac-chart-bar')].map((bar) => [Number(bar.dataset.chartBarX), Number(bar.dataset.chartBarWidth)]);
  assert.equal(bars.length, 4);
  for (let index = 1; index < bars.length; index += 1) assert.ok(bars[index][0] >= bars[index - 1][0] + bars[index - 1][1], `bar ${index} starts after the one before`);
}));

test('a bar below zero hangs from the zero line, as long as its value, with its number under it', () => withDocument((document) => {
  const svg = renderBarChart(document, chartOf({ type: 'bar', data: [{ label: 'Q1', value: 40 }, { label: 'Q2', value: -20 }] }));
  const zero = Number(svg.querySelector('.ac-chart-zero-line').getAttribute('y1'));
  const [up, down] = [...svg.querySelectorAll('.ac-chart-bar')].map(({ dataset }) => ({ top: Number(dataset.chartBarY), height: Number(dataset.chartBarHeight), shape: dataset.chartShape }));
  assert.ok(Math.abs(up.top + up.height - zero) < 0.01);
  assert.ok(Math.abs(down.top - zero) < 0.01);
  assert.ok(Math.abs(up.height / down.height - 2) < 0.01, 'to one scale');
  assert.equal(down.shape, 'bottom-rounded');
  const label = Number(svg.querySelectorAll('.ac-chart-bar-value')[1].getAttribute('y'));
  assert.ok(label > down.top + down.height && label <= getPlotBox().bottom);
}));

test('only values below zero: the bars start at the top, at zero', () => withDocument((document) => {
  const svg = renderBarChart(document, chartOf({ type: 'bar', data: [{ label: 'A', value: -3 }, { label: 'B', value: -9 }] }));
  assert.ok(Math.abs(Number(svg.querySelector('.ac-chart-zero-line').getAttribute('y1')) - getPlotBox().y) < 0.01);
}));

test('a stacked bar takes values below zero and stacks them downwards', () => withDocument((document) => {
  const drawn = renderStackedBarChart(document, chartOf({ type: 'stackedBar', ...TWO, data: [{ label: 'Jan', a: 10, b: -4 }] }));
  const zero = Number(drawn.querySelector('.ac-chart-zero-line').getAttribute('y1'));
  const [up, down] = [...drawn.querySelectorAll('.ac-chart-stacked-segment')].map((part) => ({ y: Number(part.getAttribute('y')), height: Number(part.getAttribute('height')) }));
  assert.ok(Math.abs(up.y + up.height - zero) < 0.01);
  assert.ok(Math.abs(down.y - zero) < 0.01);
}));

test('an area with values below zero ends at zero, not at the bottom of the chart', () => withDocument((document) => {
  const svg = renderAreaChart(document, chartOf({ type: 'area', data: [{ label: 'A', value: 5 }, { label: 'B', value: -5 }] }));
  assert.match(svg.querySelector('.ac-chart-area-fill').getAttribute('d'), new RegExp(`L [\\d.]+ ${svg.querySelector('.ac-chart-zero-line').getAttribute('y1')} Z$`));
}));

test('an ECharts option keeps all its sets, and numbers below zero are no waterfall unless they add up', () => {
  const xAxis = { data: ['Jan', 'Feb', 'Mar'] };
  const lines = chartOf(convertEChartsOptionToChartSchema({ xAxis, series: [{ type: 'line', name: 'North', data: [1, 2, 3] }, { type: 'line', name: 'South', data: [3, 2, 1] }] }));
  assert.deepEqual([lines.type, lines.series.map((item) => item.label)], ['line', ['North', 'South']]);
  assert.equal(convertEChartsOptionToChartSchema({ xAxis, series: [{ type: 'bar', data: [40, -20, 35] }] }).type, 'bar');
  assert.equal(convertEChartsOptionToChartSchema({ xAxis, series: [{ type: 'bar', data: [40, -20, 20] }] }).type, 'waterfall');
});

test('a slide gets every set of a chart as a native series', () => {
  const colors = { text: '#000', muted: '#666', line: '#ddd', background: '#fff', series: ['#111', '#222'] };
  for (const type of ['bar', 'line', 'area']) {
    const { data, options } = nativeChart({ chart: chartOf({ type, ...TWO }), colors, style: 'mono' }, { fontFace: 'x' });
    assert.deepEqual(data.map(({ name, values }) => [name, values]), [['North', [1, 2]], ['South', [5, 4]]], type);
    assert.equal(options.showLegend, true);
  }
});

test('the figure does not carry the name of its own parts, so their rules cannot reach it', () => {
  const css = readFileSync(new URL('../../../src/styles/charts.css', import.meta.url), 'utf8');
  for (const chart of [{ type: 'bar', data: [{ label: 'A', value: 1 }] }, { type: 'line', data: [{ label: 'A', value: 1 }, { label: 'B', value: 2 }] }]) {
    const { window, article } = createChartFixture(chart);
    try {
      for (const name of article.classList) if (name !== 'ac-chart') assert.doesNotMatch(css, new RegExp(`\\.${name}(?![\\w-])`), name);
    } finally { window.close(); }
  }
  assert.doesNotMatch(/\.model-message \.ac-chart-bar \{[^}]*\}/g.exec(css)[0], /opacity/, 'a bar has the accent as it is');
});
