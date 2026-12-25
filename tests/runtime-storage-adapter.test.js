import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createRuntimeStorageAdapter } from '../src/app/runtime/kernel/storage-adapter.js';
import { readUiSource } from './helpers/source-guards.js';

const readSource = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function createFakeIndexedDB({
  initialValues = {},
  openError = null,
  getError = null,
  transactionError = null,
  clearError = null,
  manualWrites = false,
  manualClear = false
} = {}) {
  const values = new Map(Object.entries(initialValues));
  const calls = {
    open: [],
    createObjectStore: [],
    transactions: [],
    get: [],
    getAllKeys: 0,
    put: [],
    delete: [],
    clear: 0,
    pendingTransactions: [],
    pendingClearRequests: []
  };

  const db = {
    createObjectStore(name, options) {
      calls.createObjectStore.push([name, options]);
    },
    transaction(name, mode) {
      calls.transactions.push([name, mode]);
      const transaction = {
        objectStore(storeName) {
          assert.equal(storeName, name);
          return {
            get(key) {
              calls.get.push(key);
              const request = {};
              queueMicrotask(() => {
                if (getError) {
                  request.onerror?.(getError);
                  return;
                }
                request.result = values.has(key) ? { key, value: values.get(key) } : undefined;
                request.onsuccess?.();
              });
              return request;
            },
            getAllKeys() {
              calls.getAllKeys += 1;
              const request = {};
              queueMicrotask(() => {
                request.result = Array.from(values.keys());
                request.onsuccess?.();
              });
              return request;
            },
            put(entry) {
              calls.put.push(entry);
              values.set(entry.key, entry.value);
              completeTransaction(transaction);
            },
            delete(key) {
              calls.delete.push(key);
              values.delete(key);
              completeTransaction(transaction);
            },
            clear() {
              calls.clear += 1;
              values.clear();
              const request = {};
              if (manualClear) {
                calls.pendingClearRequests.push(request);
              } else {
                queueMicrotask(() => {
                  if (clearError) request.onerror?.(clearError);
                  else request.onsuccess?.();
                });
              }
              return request;
            }
          };
        }
      };

      function completeTransaction(target) {
        if (manualWrites) {
          calls.pendingTransactions.push(target);
          return;
        }
        queueMicrotask(() => {
          if (transactionError) target.onerror?.(transactionError);
          else target.oncomplete?.();
        });
      }

      return transaction;
    }
  };

  const indexedDBFactory = {
    open(name, version) {
      calls.open.push([name, version]);
      const request = {};
      queueMicrotask(() => {
        if (openError) {
          request.onerror?.({ target: { error: openError } });
          return;
        }
        request.onupgradeneeded?.({ target: { result: db } });
        request.onsuccess?.({ target: { result: db } });
      });
      return request;
    }
  };

  return { indexedDBFactory, db, calls, values };
}

function createAtomicFakeIndexedDB(initialValues = {}) {
  const values = new Map(Object.entries(initialValues));
  const calls = {
    open: 0,
    transactions: [],
    put: [],
    delete: [],
    abort: 0
  };
  let activeTransaction = null;

  const db = {
    createObjectStore() {},
    transaction(name, mode) {
      calls.transactions.push([name, mode]);
      const pending = [];
      const transaction = {
        error: null,
        objectStore(storeName) {
          assert.equal(storeName, name);
          return {
            put(entry) {
              calls.put.push(entry);
              pending.push(entry);
            },
            delete(key) {
              calls.delete.push(key);
              pending.push({ remove: key });
            }
          };
        },
        abort() {
          calls.abort += 1;
          transaction.error ||= new Error('aborted');
          transaction.onabort?.({ target: transaction });
        }
      };
      activeTransaction = {
        complete() {
          for (const entry of pending) {
            if ('remove' in entry) values.delete(entry.remove);
            else values.set(entry.key, entry.value);
          }
          transaction.oncomplete?.();
        },
        fail(error) {
          transaction.error = error;
          transaction.onerror?.({ target: transaction });
        }
      };
      return transaction;
    }
  };
  const indexedDBFactory = {
    open() {
      calls.open += 1;
      const request = {};
      queueMicrotask(() => {
        request.onupgradeneeded?.({ target: { result: db } });
        request.onsuccess?.({ target: { result: db } });
      });
      return request;
    }
  };

  return {
    indexedDBFactory,
    calls,
    values,
    complete: () => activeTransaction.complete(),
    fail: error => activeTransaction.fail(error)
  };
}

test('storage adapter preserves schema defaults, upgrade creation, and lazy connection cache', async () => {
  const fake = createFakeIndexedDB();
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });

  const first = await adapter.openDB();
  const second = await adapter.openDB();

  assert.equal(first, fake.db);
  assert.equal(second, first);
  assert.deepEqual(fake.calls.open, [['ChatAppDB', 1]]);
  assert.deepEqual(fake.calls.createObjectStore, [['keyValue', { keyPath: 'key' }]]);
});

test('storage adapter getItem preserves readonly lookup and null fallback', async () => {
  const fake = createFakeIndexedDB({ initialValues: { saved: 'value' } });
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });

  assert.equal(await adapter.getItem('saved'), 'value');
  assert.equal(await adapter.getItem('missing'), null);
  assert.deepEqual(fake.calls.transactions, [
    ['keyValue', 'readonly'],
    ['keyValue', 'readonly']
  ]);
  assert.deepEqual(fake.calls.get, ['saved', 'missing']);
});

test('storage adapter reads related values from one readonly transaction snapshot', async () => {
  const fake = createFakeIndexedDB({
    initialValues: { workspace: 'workspace-v1', journal: 'journal-v1' }
  });
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });

  assert.deepEqual(
    await adapter.readItems(['workspace', 'journal', 'missing']),
    ['workspace-v1', 'journal-v1', null]
  );
  assert.deepEqual(fake.calls.transactions, [['keyValue', 'readonly']]);
  assert.deepEqual(fake.calls.get, ['workspace', 'journal', 'missing']);
  await assert.rejects(() => adapter.readItems(null), /array of strings/i);
});

test('storage adapter setItem and removeItem wait for transaction completion', async () => {
  const fake = createFakeIndexedDB({ manualWrites: true });
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });
  await adapter.openDB();

  let setSettled = false;
  const setPromise = adapter.setItem('item', 'payload').then(() => {
    setSettled = true;
  });
  await Promise.resolve();
  assert.equal(setSettled, false);
  assert.deepEqual(fake.calls.put, [{ key: 'item', value: 'payload' }]);
  fake.calls.pendingTransactions.shift().oncomplete();
  await setPromise;
  assert.equal(setSettled, true);

  let removeSettled = false;
  const removePromise = adapter.removeItem('item').then(() => {
    removeSettled = true;
  });
  await Promise.resolve();
  assert.equal(removeSettled, false);
  assert.deepEqual(fake.calls.delete, ['item']);
  fake.calls.pendingTransactions.shift().oncomplete();
  await removePromise;
  assert.equal(removeSettled, true);
  assert.deepEqual(fake.calls.transactions.slice(-2), [
    ['keyValue', 'readwrite'],
    ['keyValue', 'readwrite']
  ]);
});

test('storage adapter writes multiple items in one atomic readwrite transaction', async () => {
  const fake = createAtomicFakeIndexedDB({ existing: 'kept' });
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });

  let settled = false;
  const saving = adapter.setItemsAtomic([
    { key: 'workspace', value: '{"conversations":[]}' },
    { key: 'journal', value: '{"dirty":true}' }
  ]).then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(settled, false);
  assert.deepEqual(fake.calls.transactions, [['keyValue', 'readwrite']]);
  assert.deepEqual(fake.calls.put, [
    { key: 'workspace', value: '{"conversations":[]}' },
    { key: 'journal', value: '{"dirty":true}' }
  ]);
  assert.equal(fake.values.has('workspace'), false);
  assert.equal(fake.values.has('journal'), false);

  fake.complete();
  await saving;
  assert.equal(settled, true);
  assert.equal(fake.values.get('existing'), 'kept');
  assert.equal(fake.values.get('workspace'), '{"conversations":[]}');
  assert.equal(fake.values.get('journal'), '{"dirty":true}');
});

test('storage adapter atomic transaction failure leaves every item unchanged', async () => {
  const fake = createAtomicFakeIndexedDB({ workspace: 'old-workspace', journal: 'old-journal' });
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });
  const transactionError = new Error('atomic transaction failed');

  const saving = adapter.setItemsAtomic([
    { key: 'workspace', value: 'new-workspace' },
    { key: 'journal', value: 'new-journal' }
  ]);
  await new Promise(resolve => setImmediate(resolve));
  fake.fail(transactionError);

  await assert.rejects(saving, transactionError);
  assert.equal(fake.values.get('workspace'), 'old-workspace');
  assert.equal(fake.values.get('journal'), 'old-journal');
  assert.deepEqual(fake.calls.transactions, [['keyValue', 'readwrite']]);
});

test('storage adapter validates atomic entries before opening IndexedDB', async () => {
  const fake = createAtomicFakeIndexedDB();
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });

  await adapter.setItemsAtomic([]);
  await assert.rejects(() => adapter.setItemsAtomic(null), /must be an array/i);
  await assert.rejects(() => adapter.setItemsAtomic([{ value: 'missing-key' }]), /include a key/i);
  assert.equal(fake.calls.open, 0);
  assert.deepEqual(fake.calls.transactions, []);
});

test('storage adapter clear preserves request success completion semantics', async () => {
  const fake = createFakeIndexedDB({
    initialValues: { first: 'one', second: 'two' },
    manualClear: true
  });
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });
  await adapter.openDB();

  let settled = false;
  const clearPromise = adapter.clear().then(() => {
    settled = true;
  });
  await Promise.resolve();
  assert.equal(settled, false);
  assert.equal(fake.calls.clear, 1);
  assert.equal(fake.values.size, 0);
  fake.calls.pendingClearRequests.shift().onsuccess();
  await clearPromise;
  assert.equal(settled, true);
  assert.deepEqual(fake.calls.transactions.slice(-1), [['keyValue', 'readwrite']]);
});

test('storage adapter removes records by key prefix', async () => {
  const fake = createFakeIndexedDB({
    initialValues: {
      'generatedImage:alice:1': 'one',
      'generatedImage:alice:2': 'two',
      'generatedImage:bob:1': 'three',
      saved: 'value'
    }
  });
  const adapter = createRuntimeStorageAdapter({
    indexedDBFactory: fake.indexedDBFactory
  });

  await adapter.removeItemsByPrefix('generatedImage:alice:');

  assert.equal(fake.calls.getAllKeys, 1);
  assert.equal(fake.values.has('generatedImage:alice:1'), false);
  assert.equal(fake.values.has('generatedImage:alice:2'), false);
  assert.equal(fake.values.get('generatedImage:bob:1'), 'three');
  assert.equal(fake.values.get('saved'), 'value');
});

test('storage adapter propagates open, request, transaction, and clear failures', async () => {
  const openError = new Error('open failed');
  const getError = new Error('get failed');
  const transactionError = new Error('transaction failed');
  const clearError = new Error('clear failed');

  await assert.rejects(
    createRuntimeStorageAdapter({
      indexedDBFactory: createFakeIndexedDB({ openError }).indexedDBFactory
    }).openDB(),
    openError
  );
  await assert.rejects(
    createRuntimeStorageAdapter({
      indexedDBFactory: createFakeIndexedDB({ getError }).indexedDBFactory
    }).getItem('key'),
    getError
  );

  const transactionAdapter = createRuntimeStorageAdapter({
    indexedDBFactory: createFakeIndexedDB({ transactionError }).indexedDBFactory
  });
  await assert.rejects(transactionAdapter.setItem('key', 'value'), transactionError);
  await assert.rejects(transactionAdapter.removeItem('key'), transactionError);

  await assert.rejects(
    createRuntimeStorageAdapter({
      indexedDBFactory: createFakeIndexedDB({ clearError }).indexedDBFactory
    }).clear(),
    clearError
  );
});

test('storage adapter instances keep independent cached connections', async () => {
  const firstFake = createFakeIndexedDB();
  const secondFake = createFakeIndexedDB();
  const first = createRuntimeStorageAdapter({
    indexedDBFactory: firstFake.indexedDBFactory
  });
  const second = createRuntimeStorageAdapter({
    indexedDBFactory: secondFake.indexedDBFactory
  });

  assert.notEqual(await first.openDB(), await second.openDB());
  assert.equal(firstFake.calls.open.length, 1);
  assert.equal(secondFake.calls.open.length, 1);
});

// Boundary: only the adapter opens IndexedDB. The persistence modules get their storage functions injected, the composition root and
// the settings take the adapter, and the old inline openDB and STORE_NAME of the fragments do not come back.
test('IndexedDB is opened only by the storage adapter', () => {
  const retiredInlineStorage = /async\s+function\s+(?:openDB|getItem|setItem|removeItem)\b|\bSTORE_NAME\b|\bopenDB\(\)/;
  for (const path of [
    'src/app/runtime/shell/shell.js',
    'src/app/runtime/settings/settings-auth-actions-helper.js'
  ]) {
    assert.doesNotMatch(readSource(path), retiredInlineStorage, path);
  }
  assert.doesNotMatch(readUiSource('src/app/runtime/settings/settings-auth-provider-lifecycle.js'), retiredInlineStorage);
  for (const path of [
    'src/app/runtime/kernel/config-persistence.js',
    'src/app/runtime/kernel/app-data-persistence.js'
  ]) {
    assert.doesNotMatch(readSource(path), /storage-adapter|\bindexedDB\b|\bopenDB\b/, path);
  }
});

// Boundary: the adapter is storage only; it knows nothing of users, settings loading or the page.
test('storage adapter knows nothing of users, loading, or rendering', () => {
  assert.doesNotMatch(
    readSource('src/app/runtime/kernel/storage-adapter.js'),
    /currentUser|loadConfig|loadAppData|showNotification|renderAll/
  );
});

test('storage adapter applies writes and deletions in one atomic transaction', async () => {
  const fake = createAtomicFakeIndexedDB({ keep: 'kept', gone: 'old', other: 'old' });
  const adapter = createRuntimeStorageAdapter({ indexedDBFactory: fake.indexedDBFactory });

  const applying = adapter.applyAtomic({
    puts: [{ key: 'new', value: 'v' }, { key: 'other', value: 'new' }],
    removes: ['gone']
  });
  await new Promise(resolve => setImmediate(resolve));

  assert.deepEqual(fake.calls.transactions, [['keyValue', 'readwrite']]);
  assert.equal(fake.values.has('gone'), true, 'nothing is applied before the transaction completes');
  fake.complete();
  await applying;
  assert.equal(fake.values.has('gone'), false);
  assert.equal(fake.values.get('new'), 'v');
  assert.equal(fake.values.get('other'), 'new');
  assert.equal(fake.values.get('keep'), 'kept');
});

test('a failed atomic transaction keeps every write and every deletion from happening', async () => {
  const fake = createAtomicFakeIndexedDB({ gone: 'old', other: 'old' });
  const adapter = createRuntimeStorageAdapter({ indexedDBFactory: fake.indexedDBFactory });
  const failure = new Error('quota');

  const applying = adapter.applyAtomic({ puts: [{ key: 'other', value: 'new' }], removes: ['gone'] });
  await new Promise(resolve => setImmediate(resolve));
  fake.fail(failure);

  await assert.rejects(applying, failure);
  assert.equal(fake.values.get('gone'), 'old');
  assert.equal(fake.values.get('other'), 'old');
});

test('applyAtomic validates its input before opening IndexedDB and ignores an empty request', async () => {
  const fake = createAtomicFakeIndexedDB();
  const adapter = createRuntimeStorageAdapter({ indexedDBFactory: fake.indexedDBFactory });

  await adapter.applyAtomic({});
  await adapter.applyAtomic({ puts: [], removes: [] });
  await assert.rejects(() => adapter.applyAtomic({ puts: null }), /must be an array/i);
  await assert.rejects(() => adapter.applyAtomic({ puts: [{ value: 'x' }] }), /include a key/i);
  await assert.rejects(() => adapter.applyAtomic({ removes: [1] }), /array of strings/i);
  assert.equal(fake.calls.open, 0);
});

// After an iPhone had ended the page and loaded it again, `indexedDB.open` told neither success nor error, and the page stood at "preparing the workspace" for good (2026-12-25).
const quiet = ({ silentOpens = 0, silentReads = 0, value = 'someone' } = {}) => {
  const calls = { opens: 0, reads: 0, closed: 0, poked: 0 };
  const database = () => ({
    close: () => { calls.closed += 1; },
    transaction: () => ({ objectStore: () => ({ get: () => { const request = {}; calls.reads += 1; if (calls.reads > silentReads) queueMicrotask(() => { request.result = { value }; request.onsuccess(); }); return request; } }) })
  });
  return {
    calls,
    factory: {
      databases: async () => { calls.poked += 1; return []; },
      open: () => { const request = {}; calls.opens += 1; if (calls.opens > silentOpens) queueMicrotask(() => request.onsuccess({ target: { result: database() } })); return request; }
    }
  };
};

test('a storage that does not answer is asked again, whether it is silent when it is opened or at the first thing read', async () => {
  const opening = quiet({ silentOpens: 2 });
  assert.equal(await createRuntimeStorageAdapter({ indexedDBFactory: opening.factory, silenceMs: 15 }).getItem('chat_lastUser'), 'someone');
  assert.deepEqual([opening.calls.opens, opening.calls.poked], [3, 2]);
  const reading = quiet({ silentReads: 1 });
  assert.equal(await createRuntimeStorageAdapter({ indexedDBFactory: reading.factory, silenceMs: 15 }).getItem('chat_lastUser'), 'someone');
  assert.deepEqual([reading.calls.opens, reading.calls.closed], [2, 1]);
});

test('one that never answers is an error that says so, not a page that waits for good; many who ask at once open it once', async () => {
  const dead = quiet({ silentOpens: Infinity });
  await assert.rejects(createRuntimeStorageAdapter({ indexedDBFactory: dead.factory, silenceMs: 5 }).getItem('chat_lastUser'), { code: 'storage-silent' });
  const fine = quiet();
  const storage = createRuntimeStorageAdapter({ indexedDBFactory: fine.factory, silenceMs: 50 });
  await Promise.all(['a', 'b', 'c'].map((key) => storage.getItem(key)));
  assert.equal(fine.calls.opens, 1);
});
