import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeKeywords, countOccurrences } from '../src/app/runtime/reply/search-keywords.js';
import { highlightText } from '../src/app/runtime/reply/search-text-formatting.js';

test('keywords from a model are cleaned: empty ones go, bad weights are made usable, a keyword is kept once', () => {
  assert.deepEqual(normalizeKeywords(null), []);
  assert.deepEqual(normalizeKeywords([{ keyword: '' }, { keyword: '  ', weight: 5 }, null, 7, { weight: 3 }]), []);
  assert.deepEqual(normalizeKeywords([{ keyword: ' C++ ', weight: 'x' }, { keyword: 'c++', weight: 50 }, { keyword: 'go', weight: -4 }]), [{ keyword: 'c++', weight: 10 }, { keyword: 'go', weight: 1 }]);
});

test('occurrences are counted as plain text, so a keyword with pattern characters is safe', () => {
  assert.equal(countOccurrences('c++ and c++ again', 'c++'), 2);
  assert.equal(countOccurrences('what (is) (this', '('), 2);
  assert.equal(countOccurrences('aaaa', 'aa'), 2);
  assert.equal(countOccurrences('abc', ''), 0);
  assert.equal(countOccurrences(undefined, 'a'), 0);
});

test('highlight marks every keyword of a list, longest first, and a list of nothing marks nothing', () => {
  assert.equal(highlightText('red apple pie', ['apple', 'red']), '<mark class="conversation-search-match">red</mark> <mark class="conversation-search-match">apple</mark> pie');
  assert.equal(highlightText('a <b> c', ['', null]), 'a &lt;b&gt; c');
  assert.equal(highlightText('x (y) x', ['(y)']), 'x <mark class="conversation-search-match">(y)</mark> x');
  assert.equal(highlightText('Apple', 'apple'), '<mark class="conversation-search-match">Apple</mark>');
});
