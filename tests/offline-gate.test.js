import assert from 'node:assert/strict';
import test from 'node:test';

import { heldOffline } from '../src/app/runtime/features/offline-gate.js';

test('with no connection nothing is sent and the person is told, in their language; with one (or when the browser does not say) it goes on', () => {
  const told = [];
  const notify = (...args) => told.push(args);
  assert.equal(heldOffline(notify, { online: true, language: 'en' }), false);
  assert.equal(heldOffline(notify, { online: undefined, language: 'en' }), false);
  assert.equal(told.length, 0);
  for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) assert.equal(heldOffline(notify, { online: false, language }), true);
  assert.equal(new Set(told.map(([text]) => text)).size, 5);
  assert.deepEqual([...new Set(told.map(([, kind]) => kind))], ['warning']);
});
