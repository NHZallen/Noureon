import assert from 'node:assert/strict';
import test from 'node:test';

import { clipText } from '../../src/app/runtime/utils/clip-text.js';
import { cleanTitle } from '../../server/conversation-naming.js';

const wellFormed = (text) => text === text.toWellFormed();

test('a cut never lands inside a pair of UTF-16 units', () => {
  const text = `${'a'.repeat(29)}😀tail`;
  assert.equal(text.slice(0, 30).length, 30);
  assert.equal(wellFormed(text.slice(0, 30)), false, 'the plain slice does split the pair');
  assert.equal(clipText(text, 30), 'a'.repeat(29));
  assert.equal(clipText(text, 31), `${'a'.repeat(29)}😀`);
  assert.equal(clipText('短い', 5), '短い');
  assert.equal(clipText('abc', 0), '');
  assert.equal(clipText('abc', -3), '');
  assert.equal(clipText('abc', NaN), '');
  assert.equal(clipText(undefined, 3), '');
  assert.equal(clipText(42, 3), '');
  assert.equal(clipText('😀', 1), '');
});

test('a title made by the server is cut at a whole character', () => {
  const long = `${'x'.repeat(118)}😀😀😀`;
  const title = cleanTitle(long);
  assert.ok(wellFormed(title));
  assert.ok(title.endsWith('…'));
  assert.ok(title.length <= 120);
  assert.equal(cleanTitle(`${'y'.repeat(119)}😀`), `${'y'.repeat(119)}😀`.length > 120 ? `${'y'.repeat(119)}…` : `${'y'.repeat(119)}😀`);
});
