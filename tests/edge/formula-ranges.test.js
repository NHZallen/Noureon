import assert from 'node:assert/strict';
import test from 'node:test';

import { parseSpreadsheet, SHEET_LIMITS } from '../../src/app/ui/files/generators/spreadsheet-spec.js';
import { evaluateWorkbook } from '../../src/app/ui/files/generators/formula-engine.js';

const book = (sheets) => parseSpreadsheet(JSON.stringify({ sheets })).workbook;

test('a range the size of a whole sheet is left to the program that opens the file, at once', () => {
  const workbook = book([{ name: 'Data', rows: [['a', 'b'], [1, 2], [3, 4]] }, { name: 'Sum', rows: [['t'], [{ formula: 'SUM(Data!A1:XFD1048576)' }], [{ formula: 'SUM(Data!A1:B3)' }]] }]);
  const began = Date.now();
  const values = evaluateWorkbook(workbook);
  assert.ok(Date.now() - began < 2000, 'no walk over 17 billion cells');
  assert.equal(values.get('1:1:0'), undefined, 'no cached value for the whole-sheet range');
  assert.equal(values.get('1:2:0'), 10, 'a range of the sheet itself is worked out');
});

test('MIN and MAX of a very long column are numbers, not #VALUE!', () => {
  const rows = Array.from({ length: Math.min(SHEET_LIMITS.rows, 9000) }, (_, index) => [index - 4000]);
  const workbook = book([{ name: 'D', rows: [['n'], ...rows] }, { name: 'S', rows: [['t'], [{ formula: `MIN(D!A2:A${rows.length + 1})` }, { formula: `MAX(D!A2:A${rows.length + 1})` }], [{ formula: 'MIN(D!B2:B3)' }, { formula: 'MAX(D!B2:B3)' }]] }]);
  const values = evaluateWorkbook(workbook);
  assert.equal(values.get('1:1:0'), -4000);
  assert.equal(values.get('1:1:1'), rows.length - 1 - 4000);
  assert.equal(values.get('1:2:0'), 0, 'MIN of nothing is 0, as it was');
  assert.equal(values.get('1:2:1'), 0);
});
