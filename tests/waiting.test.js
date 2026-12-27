import assert from 'node:assert/strict';
import test from 'node:test';

import { createWaitingChart, tellChart, textAt } from '../src/app/ui/waiting/waiting-chart.js';
import { createWaitingLine, tellStep } from '../src/app/ui/waiting/waiting-line.js';
import { createWaitingShape, shapeAt } from '../src/app/ui/waiting/waiting-shape.js';
import { createWaitingTable, tellTable, wholeRows } from '../src/app/ui/waiting/waiting-table.js';
import { createDom } from './behaviours/helpers/create-dom.js';

const onPage = (run) => () => {
  const { document, cleanup } = createDom('<div id="target"></div>');
  try { run(document); } finally { cleanup(); }
};

test('the title of a chart is known as soon as it is written, and only its own', () => {
  assert.equal(textAt('{"type":"bar","ti', 'title'), '');
  assert.equal(textAt('{"type":"bar","title":"Rev', 'title'), 'Rev');
  assert.equal(textAt('{"items":[{"title":"One"}],"title":"All \\"of\\" it\\u4e00","data":[', 'title'), 'All "of" it一');
  assert.equal(textAt('{"items":[{"title":"One"}]', 'title'), '');
  assert.equal(textAt('{"title":"ends in \\', 'title'), 'ends in ');
});

test('a chart that is being written shows the shape, and words about it only until its title is there', onPage((document) => {
  const chart = createWaitingChart(document, 'Generating chart');
  tellChart(chart, '{"type":"kpi",');
  assert.equal(chart.querySelector('.waiting-line').getAttribute('aria-label'), 'Generating chart');
  tellChart(chart, '{"type":"kpi","title":"June","description":"in euros"');
  assert.equal(chart.querySelector('.waiting-chart-title').textContent, 'June');
  assert.equal(chart.querySelector('.waiting-chart-note').textContent, 'in euros');
  assert.equal(chart.dataset.type, 'kpi');
  assert.ok(chart.querySelector('.waiting-chart-place .waiting-shape path').getAttribute('d').endsWith('Z'));
  assert.ok(!chart.querySelector('.waiting-line'), 'the title says enough');
}));

test('the shape is always one closed outline of a like size', onPage((document) => {
  assert.equal(createWaitingShape(document).getAttribute('aria-hidden'), 'true');
  for (let ms = 0; ms < 7000; ms += 90) {
    const points = shapeAt(ms).slice(1, -1).split('L').map((point) => Math.hypot(...point.split(' ').map(Number)));
    assert.equal(points.length, 96);
    assert.ok(Math.min(...points) > 16 && Math.max(...points) < 36, `${ms}: ${Math.min(...points)} to ${Math.max(...points)}`);
  }
}));

test('the words stand under the light that goes over everything that waits, and a new step takes the place of the one before', onPage((document) => {
  const line = createWaitingLine(document, '圖表生成中');
  assert.equal(line.querySelector('.waiting-words').textContent, '圖表生成中');
  assert.equal(line.getAttribute('role'), 'status');
  tellStep(line, 'one');
  tellStep(line, 'one');
  assert.equal(line.querySelectorAll('.waiting-steps > span').length, 1);
  tellStep(line, 'two');
  tellStep(line, 'three');
  assert.deepEqual([...line.querySelectorAll('.waiting-steps > span')].map((node) => [node.textContent, node.className]), [['two', 'is-over'], ['three', '']]);
}));

test('a table grows by whole rows, and the rows that are there stay the same nodes', onPage((document) => {
  assert.equal(wholeRows('| A |\n| --- |\n| 1 |\n| 2'), '| A |\n| --- |\n| 1 |\n');
  const html = (rows, mark = '') => `<div class="table-scroll-container"><table><thead><tr><th>A</th></tr></thead>${rows.length ? `<tbody>${rows.map((row) => `<tr><td${mark}>${row}</td></tr>`).join('')}</tbody>` : ''}</table></div>`;
  const table = createWaitingTable(document, 'Generating table');
  tellTable(table, '<p>| A |</p>');
  assert.equal(table.children.length, 1, 'no signs of the text are shown');
  assert.ok(table.querySelector('.waiting-line'));
  tellTable(table, html([]));
  assert.ok(!table.querySelector('.waiting-line'), 'the head is there: no words any more');
  tellTable(table, html(['x']));
  const [box, first] = [table.querySelector('.table-scroll-container'), table.querySelector('tbody tr')];
  tellTable(table, html(['x', 'y']));
  assert.ok(table.querySelector('.table-scroll-container') === box);
  assert.ok(table.querySelector('tbody tr') === first);
  assert.equal(table.querySelectorAll('tbody tr').length, 2);
  // A column that turns out to be numbers is lined up from the first row on: then the markup is what the finished answer has.
  tellTable(table, html(['x', 'y', 'z'], ' class="ac-table-number"'));
  assert.equal(box.outerHTML, html(['x', 'y', 'z'], ' class="ac-table-number"'));
}));
