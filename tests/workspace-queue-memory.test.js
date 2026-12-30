import assert from 'node:assert/strict';
import test from 'node:test';
import v8 from 'node:v8';
import vm from 'node:vm';

import { enqueueRecoveringTask } from '../src/app/sync/cloud-sync-versioning.js';
import { createWorkspaceStorageCoordinator } from '../src/app/sync/workspace-storage-coordinator.js';

// What a queue keeps for the next operation must not hold what the last one gave: that is often the whole workspace, with every attachment (13 MB of it for ten photos).
v8.setFlagsFromString('--expose-gc');
const collect = vm.runInNewContext('gc');
const gone = async (ref) => {
  for (let turn = 0; turn < 3; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    collect();
  }
  return ref.deref() === undefined;
};

test('the storage lock lets go of what an operation gave', async () => {
  const coordinator = createWorkspaceStorageCoordinator({ lockManager: null });
  let ref;
  await coordinator.withWorkspaceStorageExclusive(async () => { const workspace = { conversations: [] }; ref = new WeakRef(workspace); return workspace; });
  assert.ok(await gone(ref));
});

test('the queue of changes from the cloud does too', async () => {
  let ref;
  let queue = Promise.resolve();
  queue = enqueueRecoveringTask(queue, async () => { const workspace = { conversations: [] }; ref = new WeakRef(workspace); return workspace; });
  await queue;
  assert.ok(await gone(ref));
  assert.ok(queue, 'the queue itself is still held');
});
