import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { bindEntry, rememberEarlyPresses } from '../../src/app/ui/pages/early-press.js';

// The entries of the left menu whose part is loaded after the page (src/app/ui/pages/early-press.js).

test('a press that comes before the part is there is done when it is, once; one that was followed by another press is not', () => {
  const { document } = new Window();
  document.body.innerHTML = '<button id="one" class="cli-sidebar-entry"><span>One</span></button><button id="two" class="cli-sidebar-entry"></button><button id="else"></button>';
  const $ = (id) => document.getElementById(id);
  rememberEarlyPresses(document);
  const log = [];
  $('one').querySelector('span').click();
  bindEntry($('two'), () => log.push('two'));
  assert.deepEqual(log, []);
  bindEntry($('one'), () => log.push('one'));
  assert.deepEqual(log, ['one']);
  bindEntry($('one'), () => log.push('again'));
  $('one').click();
  assert.deepEqual(log, ['one', 'one']);

  document.body.innerHTML += '<button id="three" class="cli-sidebar-entry"></button>';
  $('three').click();
  $('else').click();
  bindEntry($('three'), () => log.push('three'));
  assert.deepEqual(log, ['one', 'one'], 'something else was pressed since');
});
