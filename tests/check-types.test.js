import assert from 'node:assert/strict';
import test from 'node:test';

import { compareToBaseline, countErrors } from '../scripts/check-types.mjs';

test('the errors of the type checker are counted for each file', () => {
  const output = [
    'server/a.js(1,2): error TS2554: Expected 0 arguments, but got 2.',
    '  Types of property are incompatible.',
    'server/a.js(5,1): error TS2339: Property x does not exist.',
    'src/b.js(9,9): error TS2322: nope'
  ].join('\n');
  assert.deepEqual(countErrors(output), { 'server/a.js': 2, 'src/b.js': 1 });
  assert.deepEqual(countErrors(''), {});
});

test('a file may have fewer errors than its line, never more; a new file starts at none', () => {
  const baseline = { 'a.js': 3, 'b.js': 1 };
  assert.deepEqual(compareToBaseline({ 'a.js': 3, 'b.js': 1 }, baseline), { problems: [], better: [] });
  assert.deepEqual(compareToBaseline({ 'a.js': 2 }, baseline).better, ['a.js: 2 (was 3)', 'b.js: 0 (was 1)']);
  assert.equal(compareToBaseline({ 'a.js': 4, 'b.js': 1 }, baseline).problems.length, 1);
  assert.equal(compareToBaseline({ 'a.js': 3, 'c.js': 1 }, baseline).problems.length, 1);
});
