import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { startOverWhenStorageAnswers } from '../src/app/bootstrap/storage-comes-back.js';
import { showStartupFailure, watchStartup } from '../src/app/bootstrap/mount-shell.js';
import { setStartupProgress } from '../src/app/bootstrap/startup-progress.js';
import { goOnWhenHeld } from '../src/app/runtime/kernel/go-on-when-held.js';
import { createRuntimeStorageAdapter } from '../src/app/runtime/kernel/storage-adapter.js';

// A tab that iOS froze in the middle of a transaction kept the storage of the device, and Noureon in another tab stood at "preparing the workspace" for good (Allen, 2026-12-26).

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A storage whose transactions tell what became of them. `silent`: reads never answer. */
function fakeStorage({ silent = false } = {}) {
  const transactions = [];
  const answer = (value) => { const request = {}; if (!silent) queueMicrotask(() => { request.result = value; request.onsuccess?.({ target: request }); }); return request; };
  const database = {
    close() {},
    transaction: (_store, mode) => {
      const transaction = { mode, commits: 0, asked: 0, commit() { this.commits += 1; assert.ok(this.asked > 0, 'only after it has asked'); queueMicrotask(() => this.oncomplete?.()); }, objectStore: () => Object.fromEntries(['get', 'put', 'delete', 'clear', 'getAllKeys'].map((name) => [name, () => { transaction.asked += 1; return answer(name === 'getAllKeys' ? ['a'] : { value: 'v' }); }])) };
      transactions.push(transaction);
      return transaction;
    }
  };
  return { transactions, factory: { open: () => { const request = {}; queueMicrotask(() => request.onsuccess({ target: { result: database } })); return request; } } };
}

test('every transaction of the storage is ended at once, so that a tab that is frozen holds none', async () => {
  const { factory, transactions } = fakeStorage();
  const storage = createRuntimeStorageAdapter({ indexedDBFactory: factory });
  assert.equal(await storage.getItem('a'), 'v');
  assert.deepEqual(await storage.readItems(['a', 'b']), ['v', 'v']);
  await storage.setItem('a', '1');
  await storage.applyAtomic({ puts: [{ key: 'a', value: '1' }, { key: 'b', value: '2' }], removes: ['c'] });
  await storage.removeItem('a');
  await storage.getKeys();
  await storage.clear();
  assert.equal(transactions.length, 7);
  assert.deepEqual(transactions.map((transaction) => transaction.commits), Array(7).fill(1));
});

test('a storage that opens but is held by another tab says so', async () => {
  const { factory } = fakeStorage({ silent: true });
  await assert.rejects(createRuntimeStorageAdapter({ indexedDBFactory: factory, silenceMs: 5 }).getItem('chat_lastUser'), { code: 'storage-held' });
});

test('whoever waits for a save goes on when the storage is held, and is told once; a save that fails is still told', async () => {
  let release;
  let told = 0;
  const save = goOnWhenHeld(() => new Promise((resolve) => { release = resolve; }), { ms: 10, onHeld: () => { told += 1; } });
  assert.equal(await save(), undefined);
  await save();
  assert.equal(told, 1);
  release('saved');
  await pause(1);
  await save();
  assert.equal(told, 2, 'a new time after one got through');
  release();
  assert.equal(await goOnWhenHeld(async (value) => value, { ms: 10 })('at once'), 'at once');
  await assert.rejects(goOnWhenHeld(async () => { throw new Error('full'); }, { ms: 10 })(), /full/);
});

test('the page that could not start begins again when the storage answers', async () => {
  let asked = 0;
  let reloads = 0;
  await startOverWhenStorageAnswers({ pauseMs: 1, reload: () => { reloads += 1; }, makeStorage: () => ({ getItem: async () => { asked += 1; if (asked < 3) throw new Error('silent'); return null; } }) });
  assert.deepEqual([asked, reloads], [3, 1]);
});

test('a cover that stands still says so, and one that goes forward does not', async () => {
  const { document } = new Window({ url: 'https://noureon.test/' });
  document.body.innerHTML = '<div data-startup-skeleton><div role="status"></div><p class="startup-skeleton__message">One moment</p></div>';
  const message = document.querySelector('.startup-skeleton__message');
  const end = watchStartup(document, { slowMs: 60 });
  await pause(40);
  setStartupProgress(0.5, document);
  await pause(40);
  assert.equal(message.textContent, 'One moment');
  await pause(60);
  assert.notEqual(message.textContent, 'One moment');
  end();
  showStartupFailure(Object.assign(new Error('x'), { code: 'storage-held' }), document);
  assert.doesNotMatch(message.textContent, /x$/);
  watchStartup(document, { slowMs: 5 })();
});
