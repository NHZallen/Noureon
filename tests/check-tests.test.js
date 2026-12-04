import assert from 'node:assert/strict';
import test from 'node:test';

import { compare, countSourceReads } from '../scripts/check-tests.mjs';

// (The lines under test are built from pieces, so that this file does not read as one of them.)
const read = (call, path) => `const text = ${call}('${path}');`;

test('a line that reads the text of a source file of src or server is counted; other reads are not', () => {
  const source = [
    read('readSource', 'src/app/x.js'),
    read('readFileSync', '../server/app.js'),
    read('projectFile', 'src/app/y.mjs'),
    read('readSource', 'src/styles/tokens.css'),
    read('readFileSync', 'tests/fixtures/deck.json'),
    "import { thing } from '../src/app/z.js';"
  ].join('\n');
  assert.equal(countSourceReads(source), 3);
  assert.equal(countSourceReads(''), 0);
});

test('a test file may read the text of source fewer times than before, never more, and a new file starts at none', () => {
  const baseline = { 'tests/a.test.js': 2 };
  assert.deepEqual(compare({ 'tests/a.test.js': 2 }, baseline), { problems: [], better: [] });
  assert.deepEqual(compare({ 'tests/a.test.js': 1 }, baseline).better, ['tests/a.test.js: 1 (was 2)']);
  assert.equal(compare({ 'tests/a.test.js': 3 }, baseline).problems.length, 1);
  assert.equal(compare({ 'tests/a.test.js': 2, 'tests/b.test.js': 1 }, baseline).problems.length, 1);
});
