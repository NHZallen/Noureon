// The words under a chart (chart-x-labels.js): each stands under what it names, none runs into another or out of the picture.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { renderBarChart } from '../../../src/app/ui/charts/bar-chart.js';
import { renderBoxplotChart } from '../../../src/app/ui/charts/boxplot-chart.js';
import { renderBubbleChart } from '../../../src/app/ui/charts/bubble-chart.js';
import { estimateTextWidth, wrapChartLabel } from '../../../src/app/ui/charts/chart-x-labels.js';
import { renderHeatmapChart } from '../../../src/app/ui/charts/heatmap-chart.js';
import { renderHistogramChart } from '../../../src/app/ui/charts/histogram-chart.js';
import { renderLineChart } from '../../../src/app/ui/charts/line-chart.js';
import { renderStackedBarChart } from '../../../src/app/ui/charts/stacked-bar-chart.js';
import { renderWaterfallChart } from '../../../src/app/ui/charts/waterfall-chart.js';

const draw = (render, chart) => {
  const window = new Window({ url: 'https://example.test/' });
  const drawn = render(window.document, chart);
  const svg = drawn.matches?.('svg') ? drawn : drawn.querySelector('svg');
  const number = (node, name) => Number(node.getAttribute(name));
  const labels = [...svg.querySelectorAll('.ac-chart-x-tick, .ac-chart-heatmap-x-label')].map((node) => {
    const spans = [...node.querySelectorAll('tspan')];
    const lines = spans.length ? spans.map((span) => span.textContent) : [node.textContent];
    const half = Math.max(...lines.map(estimateTextWidth)) / 2;
    return { text: node.getAttribute('data-chart-axis-text'), lines, x: number(node, 'x'), left: number(node, 'x') - half, right: number(node, 'x') + half };
  });
  return { svg, labels, number };
};
const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 0.01, `${what}: ${actual} is not ${expected}`);
const apart = ({ labels }) => {
  labels.forEach((label, index) => {
    assert.ok(label.left >= 0 && label.right <= 640, `${label.text} is out of the picture`);
    if (index) assert.ok(labels[index - 1].right < label.left, `${labels[index - 1].text} runs into ${label.text}`);
  });
};

test('the labels of a bar chart stand under the middle of their bars, and long ones go on in the next line (the chart Allen sent, 2026-12-24)', () => {
  const names = ['餐飲外送', '其他（OPENCODE、HARK）', '生鮮雜貨', '零售購物', 'Google One 訂閱'];
  const drawn = draw(renderBarChart, { type: 'bar', data: names.map((label, index) => ({ label, value: [144.15, 30, 19.33, 13.74, 7.7][index] })) });
  const bars = [...drawn.svg.querySelectorAll('.ac-chart-bar')].map((bar) => Number(bar.dataset.chartBarX) + Number(bar.dataset.chartBarWidth) / 2);
  assert.deepEqual(drawn.labels.map((label) => label.text), names);
  drawn.labels.forEach((label, index) => near(label.x, bars[index], label.text));
  assert.deepEqual(drawn.labels[1].lines, ['其他', '（OPENCODE、', 'HARK）']);
  assert.deepEqual(drawn.labels[4].lines, ['Google One', '訂閱']);
  apart(drawn);
});

test('the other charts with a place for each label have them in the middle of it too', () => {
  const names = ['Продукты и напитки', 'Развлечения', 'Образование'];
  const middles = [170.3333, 347, 523.6667];
  const charts = [
    [renderStackedBarChart, { type: 'stacked-bar', series: [{ key: 'a', label: 'A' }], data: names.map((label) => ({ label, a: 3 })) }],
    [renderHistogramChart, { type: 'histogram', data: names.map((label) => ({ label, count: 3 })) }],
    [renderWaterfallChart, { type: 'waterfall', data: names.map((label) => ({ label, value: 3, kind: 'change' })) }],
    [renderBoxplotChart, { type: 'boxplot', data: names.map((label) => ({ label, min: 1, q1: 2, median: 3, q3: 4, max: 5 })) }]
  ];
  for (const [render, chart] of charts) {
    const drawn = draw(render, chart);
    assert.deepEqual(drawn.labels.map((label) => label.text), names, chart.type);
    drawn.labels.forEach((label, index) => near(label.x, middles[index], chart.type));
    apart(drawn);
  }
  apart(draw(renderHeatmapChart, { type: 'heatmap', data: ['Internationalization of everything', 'United Kingdom', 'New Zealand', 'Saudi Arabia', 'Netherlands', 'South Korea'].map((x) => ({ x, y: 'a', value: 1 })) }));
});

test('the labels of a line stand under their points, uneven ones too, and the last one stays in the picture', () => {
  const uneven = draw(renderLineChart, { type: 'line', data: [['1月', 1], ['2月', 2], ['6月', 6], ['12月', 12]].map(([label, x]) => ({ label, x, y: x })) });
  const points = [...uneven.svg.querySelectorAll('circle')].map((point) => uneven.number(point, 'cx'));
  uneven.labels.forEach((label, index) => near(label.x, points[index], label.text));
  const long = draw(renderLineChart, { type: 'line', data: ['第一季', '第二季', '第三季', '第四季（預估）'].map((label, x) => ({ label, x, y: x })) });
  assert.equal(long.labels.length, 4);
  apart(long);
  const bubbles = draw(renderBubbleChart, { type: 'bubble', data: [{ label: 'a', x: 10, y: 1, size: 5 }, { label: 'b', x: 40, y: 3, size: 2 }] });
  const middles = [...bubbles.svg.querySelectorAll('circle')].map((point) => bubbles.number(point, 'cx'));
  near(bubbles.labels[0].x, middles[0], 'the first step of the scale'); near(bubbles.labels.at(-1).x, middles[1], 'the last one');
});

test('names are all shown when they fit; when they do not, some are left out but never the last, and none run into each other', () => {
  const bars = (labels) => draw(renderBarChart, { type: 'bar', data: labels.map((label, value) => ({ label, value })) });
  const months = bars(Array.from({ length: 12 }, (_, index) => `${index + 1}月`));
  assert.equal(months.labels.length, 12);
  apart(months);
  const days = bars(Array.from({ length: 30 }, (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`));
  assert.ok(days.labels.length >= 5 && days.labels.length <= 8, String(days.labels.length));
  assert.equal(days.labels[0].text, '2026-12-01'); assert.equal(days.labels.at(-1).text, '2026-12-30');
  apart(days);
});

test('wrapping: at words first, Chinese in parts of the same length, brackets and commas not alone, and at most as many lines as there is room for', () => {
  assert.deepEqual(wrapChartLabel('United Kingdom', 61).lines, ['United', 'Kingdom']);
  assert.deepEqual(wrapChartLabel('第四季營收預估成長率', 101).lines, ['第四季營收', '預估成長率']);
  assert.deepEqual(wrapChartLabel('Café (Paris, France)', 80).lines, ['Café', '(Paris,', 'France)']);
  assert.deepEqual(wrapChartLabel('Internationalization', 61, 2), { lines: ['Interna-', 'tionali…'], whole: false });
  assert.equal(wrapChartLabel('非常'.repeat(12), 60).lines.length, 3);
  assert.match(wrapChartLabel('非常'.repeat(12), 60).lines[2], /…$/);
  assert.deepEqual(wrapChartLabel('', 60).lines, []);
  assert.ok(wrapChartLabel('A', 1).lines.length === 1 && wrapChartLabel('東京', 1).lines.length === 2, 'a place with no room does not go on for ever');
});
