import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WORKSPACE_STORAGE_LOCK_NAME,
  createWorkspaceStorageCoordinator
} from '../src/app/sync/workspace-storage-coordinator.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createSharedLockManager() {
  let queue = Promise.resolve();
  const calls = [];
  return {
    calls,
    request(name, options, operation) {
      calls.push({ name, options });
      const result = queue.catch(() => {}).then(operation);
      queue = result.catch(() => {});
      return result;
    }
  };
}

test('separate page coordinators serialize through one exclusive Web Lock', async () => {
  const lockManager = createSharedLockManager();
  const pageA = createWorkspaceStorageCoordinator({ lockManager });
  const pageB = createWorkspaceStorageCoordinator({ lockManager });
  const releaseA = deferred();
  const enteredA = deferred();
  const order = [];

  const operationA = pageA.withWorkspaceStorageExclusive(async () => {
    order.push('a:start');
    enteredA.resolve();
    await releaseA.promise;
    order.push('a:end');
  });
  await enteredA.promise;
  const operationB = pageB.withWorkspaceStorageExclusive(async () => {
    order.push('b');
  });
  await Promise.resolve();

  assert.deepEqual(order, ['a:start']);
  releaseA.resolve();
  await Promise.all([operationA, operationB]);

  assert.deepEqual(order, ['a:start', 'a:end', 'b']);
  assert.deepEqual(lockManager.calls, [
    { name: WORKSPACE_STORAGE_LOCK_NAME, options: { mode: 'exclusive' } },
    { name: WORKSPACE_STORAGE_LOCK_NAME, options: { mode: 'exclusive' } }
  ]);
});

test('same-page fallback remains serialized when Web Locks are unavailable', async () => {
  const coordinator = createWorkspaceStorageCoordinator({ lockManager: null });
  const firstRelease = deferred();
  const firstEntered = deferred();
  const order = [];

  const first = coordinator.withWorkspaceStorageExclusive(async () => {
    order.push('first:start');
    firstEntered.resolve();
    await firstRelease.promise;
    order.push('first:end');
  });
  const second = coordinator.withWorkspaceStorageExclusive(async () => {
    order.push('second');
  });
  await firstEntered.promise;

  assert.deepEqual(order, ['first:start']);
  firstRelease.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['first:start', 'first:end', 'second']);
});

test('a failed operation does not poison the following workspace lock', async () => {
  const lockManager = createSharedLockManager();
  const coordinator = createWorkspaceStorageCoordinator({ lockManager });

  await assert.rejects(
    coordinator.withWorkspaceStorageExclusive(async () => {
      throw new Error('write failed');
    }),
    /write failed/
  );

  assert.equal(
    await coordinator.withWorkspaceStorageExclusive(async () => 'recovered'),
    'recovered'
  );
});

test('invalid workspace operations reject before requesting a lock', async () => {
  const lockManager = createSharedLockManager();
  const coordinator = createWorkspaceStorageCoordinator({ lockManager });

  await assert.rejects(
    coordinator.withWorkspaceStorageExclusive(null),
    /must be a function/
  );
  assert.equal(lockManager.calls.length, 0);
});

// A tab that iOS froze keeps its lock (Allen, 2026-12-26): the others ask whether it is still there, and take over when nobody answers.
function createTabs() {
  const listeners = new Set();
  const makeChannel = () => {
    const mine = new Set();
    listeners.add(mine);
    return { mine, addEventListener: (_type, listen) => mine.add(listen), postMessage: (data) => { for (const other of listeners) if (other !== mine) for (const listen of other) queueMicrotask(() => listen({ data })); } };
  };
  let held = null;
  const queue = [];
  const next = () => {
    if (held || !queue.length) return;
    const entry = queue.shift();
    held = entry;
    Promise.resolve(entry.operation()).then(entry.resolve, entry.reject).finally(() => { if (held === entry) { held = null; next(); } });
  };
  const lockManager = {
    request: (_name, options, operation) => new Promise((resolve, reject) => {
      const entry = { operation, resolve, reject };
      if (options.steal) { held?.reject(new Error('stolen')); held = null; queue.unshift(entry); } else queue.push(entry);
      next();
    })
  };
  return { listeners, tab: (options = {}) => createWorkspaceStorageCoordinator({ lockManager, makeChannel, patienceMs: 20, answerMs: 20, ...options }) };
}

test('the lock of a tab that is frozen is taken over; what that tab had begun still ends for its caller', async () => {
  const tabs = createTabs();
  const frozen = tabs.tab();
  const wakes = deferred();
  const begun = frozen.withWorkspaceStorageExclusive(() => wakes.promise);
  await new Promise((resolve) => setTimeout(resolve, 5));
  tabs.listeners.forEach((mine) => mine.clear());
  const other = tabs.tab();
  let runs = 0;
  assert.equal(await other.withWorkspaceStorageExclusive(async () => { runs += 1; return 'saved'; }), 'saved');
  assert.equal(await other.withWorkspaceStorageExclusive(async () => 'again'), 'again');
  assert.equal(runs, 1, 'its first place in the queue does not run it a second time');
  wakes.resolve('done late');
  assert.equal(await begun, 'done late');
});

test('a tab that is only slow keeps its lock: it answers, and the other one waits', async () => {
  const tabs = createTabs();
  const slow = tabs.tab();
  const ends = deferred();
  const order = [];
  const first = slow.withWorkspaceStorageExclusive(async () => { await ends.promise; order.push('slow'); });
  await new Promise((resolve) => setTimeout(resolve, 5));
  const second = tabs.tab().withWorkspaceStorageExclusive(async () => { order.push('other'); });
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.deepEqual(order, []);
  ends.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['slow', 'other']);
});
