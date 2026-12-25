// The charts of NOU-256: what a model may write, what is drawn, and what they do when they are touched.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Window } from 'happy-dom';

import { getRuntimeText, SUPPORTED_RUNTIME_LANGUAGES } from '../../../src/app/runtime/i18n/runtime-texts.js';
import { attachExtendedChart, EXTENDED_RENDERERS } from '../../../src/app/ui/charts/extended/index.js';
import { sparkValues } from '../../../src/app/ui/charts/extended/spark.js';
import { applyChartMarkdownPlaceholders } from '../../../src/app/ui/charts/chart-markdown-placeholders.js';
import { hydrateChartArticle } from '../../../src/app/ui/charts/chart-renderer.js';
import { niceTicks } from '../../../src/app/ui/charts/chart-utils.js';
import { EXTENDED_CHARTS, plainChart, readNumber } from '../../../src/shared/charts/chart-schema-extended.js';
import { normalizeChartSchema } from '../../../src/shared/charts/chart-schema.js';
import { getCompactChartGuidance } from '../../../src/shared/charts/chart-selection-policy.js';
import { allTiles, findTile, findTileMap, TILE_MAP_NAMES } from '../../../src/shared/charts/tile-maps.js';
import { nativeChart } from '../../../src/shared/files/generators/pptx-charts.js';
import { EXTENDED_SAMPLES } from './fixtures/extended-chart-samples.js';
import { createChartFixture, waitForChartHydration } from './chart-test-helpers.js';

const sample = (type) => EXTENDED_SAMPLES.find((chart) => chart.type === type);
const chartOf = (input) => {
  const result = normalizeChartSchema(input);
  assert.equal(result.ok, true, `${input.type}: ${JSON.stringify(result)}`);
  return result.chart;
};
const refused = (input, reason) => assert.equal(normalizeChartSchema(input).reason, reason, `${input.type} ${reason}`);
const drawn = (type, work) => {
  const window = new Window({ url: 'https://example.test/' });
  try {
    const chart = chartOf(typeof type === 'string' ? sample(type) : type);
    const article = window.document.createElement('figure');
    article.append(EXTENDED_RENDERERS[chart.type](window.document, chart, {}));
    window.document.body.append(article);
    attachExtendedChart(article, chart);
    return work(article, chart, window);
  } finally { window.close(); }
};
const click = (window, node) => node.dispatchEvent(new window.Event('click', { bubbles: true }));

test('every type has a form, a drawing, a line in the guidance and a sample', () => {
  const types = Object.keys(EXTENDED_CHARTS);
  assert.deepEqual(Object.keys(EXTENDED_RENDERERS).sort(), [...types].sort());
  assert.deepEqual(EXTENDED_SAMPLES.map((chart) => chart.type).sort(), [...types].sort());
  for (const type of types) assert.match(getCompactChartGuidance(), new RegExp(`\\b${type}=`), type);
});

test('every sample is drawn, with a name for each part, no part without a place, and nothing that changes the numbers', () => {
  for (const { type } of EXTENDED_SAMPLES) {
    drawn(type, (article) => {
      assert.doesNotMatch(article.innerHTML, /NaN|undefined|Infinity/, type);
      assert.equal(article.querySelectorAll('input, select, textarea, [draggable="true"], [contenteditable]').length, 0, `${type}: a chart is looked at, not edited`);
      article.querySelectorAll('[data-tip]').forEach((part) => assert.ok(part.getAttribute('aria-label'), type));
    });
  }
});

test('a chart that is already normalized is taken again (a message is drawn more than once)', () => {
  for (const input of EXTENDED_SAMPLES) {
    const once = chartOf(input);
    assert.deepEqual(chartOf(once), once, input.type);
  }
});

test('numbers written as text are numbers', () => {
  assert.deepEqual(['1,200', '45%', '−3', 'NT$ 30', '1 234 567', ' 7 ', '.5'].map(readNumber), [1200, 45, -3, 30, 1234567, 7, 0.5]);
  for (const other of ['', 'n/a', '3 apples', '1,2,3', null, undefined, {}]) assert.ok(Number.isNaN(readNumber(other)), String(other));
  assert.deepEqual(chartOf({ type: 'bar', data: [{ label: 'A', value: '1,200' }] }).data, [{ label: 'A', value: 1200 }]);
});

test('what cannot be drawn is refused, so that it stays a block of code', () => {
  refused({ type: 'dumbbell', data: [{ label: 'A', from: 1 }] }, 'invalid-value');
  refused({ type: 'forecast', data: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }, { label: 'c', value: 3 }] }, 'missing-forecast');
  refused({ type: 'forecast', data: [{ label: 'a', value: 1 }, { label: 'b', value: 2 }, { label: 'c', value: 9, low: 1, high: 3 }] }, 'invalid-range');
  refused({ type: 'bullet', data: [{ label: 'A', value: 1 }] }, 'invalid-target');
  refused({ type: 'tilemap', map: 'taiwan', data: [{ label: 'Paris', value: 1 }] }, 'unknown-region');
  refused({ type: 'tilemap', map: 'taiwan', data: [{ label: '台北', value: 1 }, { label: '臺北市', value: 2 }] }, 'region-twice');
  refused({ type: 'calendar', data: [{ date: '2026-02-30', value: 1 }] }, 'invalid-date');
  refused({ type: 'story', data: sample('story').data, steps: [{ from: '1月', to: '13月', text: 'x' }, { from: '1月', text: 'y' }] }, 'invalid-step');
  refused({ type: 'linked', data: sample('linked').data, text: 'No words in brackets.' }, 'missing-links');
  refused({ type: 'miniTable', data: [{ a: 'x', b: 'y' }] }, 'invalid-columns');
});

test('every place of a map is there once, and is found by its names', () => {
  const sizes = Object.fromEntries(TILE_MAP_NAMES.map((name) => [name, allTiles(findTileMap(name)).length]));
  assert.deepEqual(sizes, { taiwan: 22, us: 51, france: 13, spain: 19, russia: 8 });
  for (const name of TILE_MAP_NAMES) {
    const map = findTileMap(name);
    const tiles = allTiles(map);
    assert.equal(new Set(tiles.map((tile) => `${tile.col}/${tile.row}`)).size, tiles.length, `${name}: two in one place`);
    tiles.forEach((tile) => assert.equal(findTile(map, tile.name)?.code, tile.code, tile.name));
  }
  const codeOf = (map, name) => findTile(findTileMap(map), name)?.code;
  assert.deepEqual([codeOf('台灣', '臺北市'), codeOf('tw', '新竹市'), codeOf('taiwan', '新竹縣'), codeOf('taiwan', 'Taipei City')], ['TPE', 'HSZ', 'HSQ', 'TPE']);
  assert.deepEqual([codeOf('us', 'CA'), codeOf('us', 'new york'), codeOf('france', 'Ile de France'), codeOf('spain', 'Cataluna'), codeOf('russia', 'Центральный федеральный округ')], ['CA', 'NY', 'IDF', 'CT', 'ЦЕ']);
});

test('a ranking takes places as they are and makes places from amounts', () => {
  const series = [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }];
  assert.deepEqual(chartOf({ type: 'bump', series, data: [{ label: '1', a: 1, b: 2 }, { label: '2', a: 2, b: 1 }] }).data[1], { label: '2', a: 2, b: 1 });
  assert.deepEqual(chartOf({ type: 'bump', series, data: [{ label: '1', a: 300, b: 200 }, { label: '2', a: 100, b: 900 }] }).data, [{ label: '1', a: 1, b: 2 }, { label: '2', a: 2, b: 1 }]);
});

test('lengths and places are true to the numbers', () => {
  drawn({ type: 'bullet', unit: '%', data: [{ label: 'A', value: 50, target: 100 }, { label: 'B', value: 100, target: 100 }] }, (article) => {
    const [half, whole] = [...article.querySelectorAll('g')].map((group) => Number(group.querySelectorAll('rect')[1].getAttribute('width')));
    assert.ok(Math.abs(whole / half - 2) < 0.02);
  });
  for (const [measure, wanted] of [['area', 2], ['diameter', 4]]) drawn({ type: 'proportional', measure, data: [{ label: 'A', value: 100 }, { label: 'B', value: 25 }] }, (article) => {
    const [large, small] = [...article.querySelectorAll('circle')].map((circle) => Number(circle.getAttribute('r')));
    assert.ok(Math.abs(large / small - wanted) < 0.05, `${measure}: ${large / small}`);
  });
  drawn('timeline', (article) => assert.deepEqual([...article.querySelectorAll('text')].map((node) => node.textContent).filter((text) => /25|41|36|44/.test(text)).map((text) => parseInt(text, 10)), [25, 41, 36, 44]));
});

test('another view shows the same parts, and only what is asked for', () => drawn('breakdown', (article, chart, window) => {
  const values = () => [...article.querySelectorAll('.acx-part-value')].map((node) => node.textContent);
  assert.equal(values()[0], '8.5 小時');
  const [, share, stack] = article.querySelectorAll('.acx-view');
  click(window, share);
  assert.deepEqual(values().map(parseFloat), [35.4, 29.2, 16.7, 12.5, 6.3]);
  assert.equal(share.getAttribute('aria-pressed'), 'true');
  assert.equal(stack.textContent, '一整天', 'the model may name a view');
  click(window, stack);
  assert.equal(values()[0], '8.5 小時');
}));

test('a story goes forward and back and stops at its ends', () => drawn('story', (article, chart, window) => {
  const [back, next] = article.querySelectorAll('[data-go]');
  const shown = () => article.querySelector('.acx-step-text.is-on').textContent;
  assert.equal(back.disabled, true);
  for (let step = 1; step < chart.steps.length; step += 1) click(window, next);
  assert.equal(shown(), chart.steps.at(-1).text);
  assert.equal(next.disabled, true);
  click(window, back);
  assert.equal(shown(), chart.steps.at(-2).text);
  assert.equal(article.querySelectorAll('.acx-svg').length, 1);
}));

test('the readout follows the arrow keys and says the change from the first value', () => drawn('readout', (article, chart, window) => {
  const area = article.querySelector('.acx-readout-area');
  const press = (key) => area.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }));
  assert.match(article.querySelector('.acx-big').textContent, /^151/);
  assert.match(article.querySelector('.acx-readout-at').textContent, /12\/1 → 12\/30.*\+48%/);
  press('Home');
  press('ArrowRight');
  assert.match(article.querySelector('.acx-big').textContent, /^104/);
}));

test('the words of a sentence light up their bars, and a name in a ranking its line', () => {
  drawn('linked', (article, chart, window) => {
    const lit = () => [...article.querySelectorAll('.acx-linked-bar')].map((bar, index) => (bar.classList.contains('is-on') ? chart.data[index].label : '')).join('');
    assert.equal(lit(), '六日');
    click(window, article.querySelectorAll('.acx-word')[1]);
    assert.equal(lit(), '二');
    assert.equal(article.querySelector('.acx-sentence').textContent, '這週賣了 516 杯，週末就佔了四成二。週二最冷清，週五開始回升。');
  });
  drawn('bump', (article, chart, window) => {
    click(window, article.querySelector('[data-acx-pick="綠茶"]'));
    assert.deepEqual([...article.querySelectorAll('.acx-line.is-on')].map((line) => line.dataset.acxPick), ['綠茶']);
  });
});

test('a figure that comes back as HTML answers again', async () => {
  const fixture = createChartFixture(chartOf(sample('story')));
  try {
    await waitForChartHydration(fixture, { selector: '.acx-story' });
    const box = fixture.document.createElement('div');
    box.innerHTML = fixture.article.outerHTML;
    const copy = box.firstElementChild;
    fixture.article.replaceWith(copy);
    assert.equal(hydrateChartArticle(copy), true);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    click(fixture.window, copy.querySelector('[data-go="1"]'));
    assert.equal(copy.querySelector('.acx-step-count').textContent, '2 / 4');
  } finally { fixture.window.close(); }
});

test('inline code of numbers becomes a small line, anything else stays code', () => {
  assert.deepEqual(sparkValues('spark:6.2,6.5,-7.1'), [6.2, 6.5, -7.1]);
  for (const other of ['spark:1', 'spark: a,b', 'spark submit --x 1,2', '1,2,3', `spark:${Array(80).fill(1).join(',')}`]) assert.equal(sparkValues(other), null, other);
  const window = new Window();
  try {
    const { document } = window;
    const draw = (messageRole) => {
      const root = document.createElement('div');
      root.innerHTML = '<p>Sleep <code>spark:6,7,8</code> and <code>npm test</code></p><pre><code>spark:1,2,3</code></pre>';
      applyChartMarkdownPlaceholders({ document, root, messageRole });
      return [root.querySelectorAll('svg.acx-spark').length, root.querySelectorAll('code').length];
    };
    assert.deepEqual(draw('assistant'), [1, 2]);
    assert.deepEqual(draw('user'), [0, 3], 'what a person wrote stays as it was written');
  } finally { window.close(); }
});

test('a file gets the same numbers in a chart it can hold', () => {
  assert.equal(plainChart(chartOf(sample('breakdown'))).type, 'donut');
  for (const type of ['breakdown', 'story', 'readout', 'linked', 'smallMultiples']) chartOf(plainChart(chartOf(sample(type))));
  const colors = { text: '#000', muted: '#666', line: '#ddd', background: '#fff', series: ['#111', '#222'] };
  const slide = nativeChart({ chart: chartOf(sample('miniTable')), colors, style: 'mono' }, { fontFace: 'x' });
  assert.deepEqual([slide.type, slide.data[0].values], ['bar', [420, 310, 265, 120]]);
});

test('the numbers on an axis are round', () => {
  assert.deepEqual(niceTicks(0, 161.45), [0, 50, 100, 150]);
  assert.deepEqual(niceTicks(-15, 20), [-10, 0, 10, 20]);
  for (const [min, max] of [[0, 1], [0.12, 0.13], [98, 103], [1200000, 2300000], [-5, 8], [0, 7]]) {
    const ticks = niceTicks(min, max);
    assert.ok(ticks.length >= 3 && ticks.length <= 7, `${min}–${max}: ${ticks}`);
    assert.ok(ticks.every((tick) => tick >= min - 1e-9 && tick <= max + 1e-9 && String(tick).length < 9), String(ticks));
  }
});

test('the words of the charts are there in every language', () => {
  for (const key of ['chartViewCompare', 'chartViewShare', 'chartViewStack', 'chartStepBack', 'chartStepNext']) {
    assert.equal(new Set(SUPPORTED_RUNTIME_LANGUAGES.map((language) => getRuntimeText(language, key))).size, SUPPORTED_RUNTIME_LANGUAGES.length, key);
  }
});

test('the accent is drawn as it is: never mixed with a grey and never see-through', () => {
  for (const file of ['charts.css', 'charts-extended.css']) {
    const css = readFileSync(new URL(`../../../src/styles/${file}`, import.meta.url), 'utf8');
    const mixed = [...css.matchAll(/(fill|stroke|background(?:-color)?)\s*:[^;]*color-mix\([^;]*(?:--ac-chart-primary|--button-primary-bg)[^;]*;/g)].map((match) => match[0]);
    assert.deepEqual(mixed, [], file);
    assert.doesNotMatch(css, /border-left:\s*\d/, `${file}: no coloured stripe at the side of a card`);
  }
});

// The replies fill the column of the message box since 25 December 2026: the chart is drawn as wide as its place, with the words as large as on a phone, and never made larger than that.
test('a chart is drawn as wide as the reply it stands in, and keeps that width when it is drawn again', () => {
  const { document } = new Window({ url: 'https://example.test/' });
  const widthOf = (node) => (node.matches('svg') ? node : node.querySelector('svg.acx-svg')).getAttribute('viewBox').split(' ')[2];
  const draw = (type, room) => EXTENDED_RENDERERS[type](document, chartOf(sample(type)), { room });
  for (const type of ['dumbbell', 'forecast', 'readout', 'linked']) assert.deepEqual([undefined, 361, 768].map((room) => widthOf(draw(type, room))), ['340', '340', '593'], type);
  assert.match(draw('slope', 768).getAttribute('style'), /max-width: 767px/);
  const article = document.createElement('div');
  article.append(draw('story', 768));
  attachExtendedChart(article, chartOf(sample('story')));
  draw('slope', 361);
  article.querySelector('[data-go="1"]').click();
  assert.equal(widthOf(article), '593', 'whatever was drawn meanwhile');
});

test('the places of a chart that can be pointed at have no frame', () => {
  const css = readFileSync(new URL('../../../src/styles/charts-extended.css', import.meta.url), 'utf8');
  assert.match(css, /\.acx-svg \{[^}]*stroke: none/);
});
