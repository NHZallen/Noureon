import assert from 'node:assert/strict';
import test from 'node:test';

import { USE_THE_BROWSER, createBrowserFirst } from '../../server/browser-first.js';
import { isBrowserToolName } from '../../server/browser-tools.js';

const call = (name, args = {}) => ({ id: name, name, args });
const make = (first = true) => createBrowserFirst({ first, isBrowserTool: isBrowserToolName });

test('a task for the browser: a search, or code that fetches, waits until the browser was tried; other calls do not', () => {
  const browser = make();
  const search = call('web_search', { queries: ['X trending'] });
  const code = call('run_python', { code: 'import requests\nrequests.get("https://x.com")' });
  const sums = call('run_python', { code: 'print(1 + 1)' });
  const held = browser.heldBack([search, code, sums, call('load_skill', { name: 'a' })]);
  assert.deepEqual([...held.keys()], [search, code]);
  assert.equal(held.get(search), USE_THE_BROWSER);
  browser.tried();
  assert.equal(browser.heldBack([search]).size, 0, 'it may be busy, or not start: then the other ways are open');
});

test('it is said twice at most, not when the browser is called in the same round, and never for a message that is not for the browser', () => {
  const browser = make();
  const search = call('web_search');
  assert.equal(browser.heldBack([call('browser_open', { url: 'https://x.com' }), search]).size, 0);
  assert.equal(browser.heldBack([search]).size, 1);
  assert.equal(browser.heldBack([call('run_command', { command: 'curl https://x.com' })]).size, 1);
  assert.equal(browser.heldBack([search]).size, 0, 'a model that will not is not kept from answering');
  assert.equal(make(false).heldBack([search]).size, 0);
});
