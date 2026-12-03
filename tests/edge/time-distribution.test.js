import assert from 'node:assert/strict';
import test from 'node:test';

import { buildTimeDistributionChartData } from '../../src/app/runtime/features/time-distribution-chart-data.js';

const at = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour).toISOString();

test('a message without a readable date is not a year called NaN', () => {
  const data = buildTimeDistributionChartData({ messages: [{ createdAt: at(2026, 3, 4) }, { createdAt: undefined }, { createdAt: null }, { createdAt: '' }, { createdAt: 'yesterday' }, null, { createdAt: at(2025, 1, 1) }] });
  assert.deepEqual(data.labels, ['2025', '2026']);
  assert.deepEqual(data.data, [1, 1]);
});

test('a year, a month and a day count the messages of that period, at the ends of a month and of a leap year', () => {
  const messages = [{ createdAt: at(2028, 2, 29, 23) }, { createdAt: at(2028, 2, 1, 0) }, { createdAt: at(2028, 3, 1, 0) }, { createdAt: at(2027, 12, 31, 23) }];
  const february = buildTimeDistributionChartData({ messages, year: 2028, month: 2 });
  assert.equal(february.data.length, 29);
  assert.equal(february.data[0], 1);
  assert.equal(february.data[28], 1);
  assert.equal(buildTimeDistributionChartData({ messages, year: 2027, month: 2 }).data.length, 28);
  const day = buildTimeDistributionChartData({ messages, year: 2028, month: 2, day: 29 });
  assert.equal(day.data[23], 1);
  assert.equal(day.data.reduce((sum, count) => sum + count, 0), 1);
  const year = buildTimeDistributionChartData({ messages, year: 2028 });
  assert.deepEqual([year.data[1], year.data[2]], [2, 1]);
  assert.deepEqual(buildTimeDistributionChartData({ messages: [] }).labels, []);
  assert.deepEqual(buildTimeDistributionChartData({ messages: 'nope' }).labels, []);
});
