import assert from 'node:assert/strict';
import test from 'node:test';

import { createRemoteBaseline } from '../src/app/sync/cloud-sync-v2-baseline.js';

const moduleUrl = new URL('../src/app/sync/cloud-sync-v2-remote-state.js', import.meta.url);
const remoteStateModule = await import(moduleUrl).catch(() => null);

function subject() {
  assert.ok(remoteStateModule, 'cloud-sync-v2-remote-state module must exist');
  return remoteStateModule;
}

const userId = '11111111-1111-4111-8111-111111111111';
const username = 'alice';
const headKey = 'chatCloudCopy_v2_alice:head';

function cleanJournal(watermark = '10') {
  return {
    version: 1,
    username,
    workspaceRevision: 'revision-1',
    lastAcknowledgedRevision: 'revision-1',
    dirty: false,
    dirtySince: null,
    dirtyEntities: { unknown: false, conversations: [], folders: [], astras: [] },
    fullResyncRequired: false,
    lastRemoteWatermark: watermark,
    lastSuccessfulSyncAt: '2026-07-16T00:00:00.000Z',
    lastError: null
  };
}

function createStorageFixture(initialEntries = []) {
  const values = new Map(initialEntries);
  const atomicWrites = [];
  return {
    values,
    atomicWrites,
    storage: {
      getItem: async key => values.get(key) ?? null,
      readItems: async keys => keys.map(key => values.get(key) ?? null),
      setItem: async (key, value) => { values.set(key, value); },
      setItemsAtomic: async entries => {
        atomicWrites.push(entries);
        for (const { key, value } of entries) values.set(key, value);
      },
      removeItem: async key => { values.delete(key); }
    }
  };
}

function emptyRows() {
  return { folders: [], conversations: [], messages: [], astras: [], tombstones: [] };
}

test('a trusted empty delta returns the persisted baseline without rewriting storage', async () => {
  const { createPersistentWorkspaceRemoteReader, getCloudSyncRemoteBaselineKey } = subject();
  const baselineKey = getCloudSyncRemoteBaselineKey(username);
  const journalKey = 'chatCloudSyncJournal_v1_alice';
  const baseline = createRemoteBaseline({ userId, watermark: '10', rows: emptyRows() });
  const baselineRaw = JSON.stringify(baseline);
  const journalRaw = JSON.stringify(cleanJournal('10'));
  const fixture = createStorageFixture([
    [baselineKey, baselineRaw],
    [journalKey, journalRaw]
  ]);
  const calls = [];
  const repository = {
    fetchWorkspaceDelta: async afterSeq => {
      calls.push(['delta', afterSeq]);
      return {
        pages: [{ changes: [], next_seq: '10', has_more: false }],
        nextSeq: '10',
        rowCount: 0
      };
    },
    fetchWorkspace: async () => assert.fail('valid baselines must not fetch full workspace tables'),
    fetchTombstones: async () => assert.fail('valid baselines must not fetch full tombstone tables')
  };
  const reader = createPersistentWorkspaceRemoteReader({
    repository,
    storage: fixture.storage,
    userId,
    username,
    withLock: task => task()
  });

  const state = await reader.read();

  assert.deepEqual(calls, [['delta', '10']]);
  assert.equal(state.deltaSupported, true);
  assert.equal(state.rowCount, 0);
  assert.deepEqual(state.rows, { folders: [], conversations: [], messages: [], astras: [] });
  assert.deepEqual(state.tombstones, []);
  // (Kept as one item until 2026-12-30: it is taken apart once, and from then on nothing is written.)
  assert.equal(fixture.atomicWrites.length, 1);
  assert.equal(fixture.values.has(baselineKey), false);
  assert.equal(JSON.parse(fixture.values.get(headKey)).watermark, '10');
  assert.equal(JSON.parse(fixture.values.get(journalKey)).lastRemoteWatermark, '10');
  await reader.read();
  assert.equal(fixture.atomicWrites.length, 1);
});

test('delta pages are applied completely before one baseline commit', async () => {
  const { createPersistentWorkspaceRemoteReader, getCloudSyncRemoteBaselineKey } = subject();
  const baselineKey = getCloudSyncRemoteBaselineKey(username);
  const journalKey = 'chatCloudSyncJournal_v1_alice';
  const baseline = createRemoteBaseline({ userId, watermark: '5', rows: emptyRows() });
  const fixture = createStorageFixture([
    [baselineKey, JSON.stringify(baseline)],
    [journalKey, JSON.stringify(cleanJournal('5'))]
  ]);
  const reader = createPersistentWorkspaceRemoteReader({
    repository: {
      fetchWorkspaceDelta: async () => ({
        pages: [
          {
            changes: [{
              collection: 'folders',
              sync_seq: 6,
              row: { id: 'folder-1', user_id: userId, sync_seq: 6 }
            }],
            next_seq: 6,
            has_more: true
          },
          {
            changes: [{
              collection: 'conversations',
              sync_seq: 7,
              row: { id: 'conversation-1', user_id: userId, folder_id: 'folder-1', sync_seq: 7 }
            }],
            next_seq: 7,
            has_more: false
          }
        ],
        nextSeq: '7',
        rowCount: 2
      })
    },
    storage: fixture.storage,
    userId,
    username,
    withLock: task => task()
  });

  const state = await reader.read();

  assert.equal(state.pageCount, 2);
  assert.equal(state.rows.folders[0].id, 'folder-1');
  assert.equal(state.rows.conversations[0].id, 'conversation-1');
  assert.equal(JSON.parse(fixture.values.get(headKey)).watermark, '7');
  assert.equal(fixture.atomicWrites.length, 1);
});

test('a missing or mismatched baseline rebuilds safely from sequence zero', async () => {
  const { createPersistentWorkspaceRemoteReader, getCloudSyncRemoteBaselineKey } = subject();
  const baselineKey = getCloudSyncRemoteBaselineKey(username);
  const journalKey = 'chatCloudSyncJournal_v1_alice';
  const wrongOwnerBaseline = createRemoteBaseline({
    userId: 'another-user',
    watermark: '99',
    rows: emptyRows()
  });
  const fixture = createStorageFixture([
    [baselineKey, JSON.stringify(wrongOwnerBaseline)],
    [journalKey, JSON.stringify(cleanJournal('99'))]
  ]);
  const starts = [];
  const reader = createPersistentWorkspaceRemoteReader({
    repository: {
      fetchWorkspaceDelta: async afterSeq => {
        starts.push(afterSeq);
        return {
          pages: [{ changes: [], next_seq: '0', has_more: false }],
          nextSeq: '0',
          rowCount: 0
        };
      }
    },
    storage: fixture.storage,
    userId,
    username,
    withLock: task => task()
  });

  const state = await reader.read();

  assert.deepEqual(starts, ['0']);
  assert.equal(state.baselineReset, true);
  assert.equal(JSON.parse(fixture.values.get(headKey)).userId, userId);
  assert.equal(fixture.values.has(baselineKey), false);
});

test('missing delta capability falls back once without mutating persisted cursors', async () => {
  const { createPersistentWorkspaceRemoteReader, getCloudSyncRemoteBaselineKey } = subject();
  const baselineKey = getCloudSyncRemoteBaselineKey(username);
  const journalKey = 'chatCloudSyncJournal_v1_alice';
  const baselineRaw = JSON.stringify(createRemoteBaseline({ userId, watermark: '10', rows: emptyRows() }));
  const journalRaw = JSON.stringify(cleanJournal('10'));
  const fixture = createStorageFixture([
    [baselineKey, baselineRaw],
    [journalKey, journalRaw]
  ]);
  const calls = [];
  const reader = createPersistentWorkspaceRemoteReader({
    repository: {
      fetchWorkspaceDelta: async () => {
        const error = new Error('missing');
        error.code = 'ASTRA_WORKSPACE_DELTA_UNSUPPORTED';
        throw error;
      },
      fetchTombstones: async () => { calls.push('tombstones'); return [{ entity_id: 'deleted' }]; },
      fetchWorkspace: async () => {
        calls.push('workspace');
        return { folders: [], conversations: [], messages: [], astras: [] };
      }
    },
    storage: fixture.storage,
    userId,
    username,
    withLock: task => task()
  });

  const state = await reader.read();

  assert.deepEqual(calls, ['tombstones', 'workspace']);
  assert.equal(state.deltaSupported, false);
  assert.equal(state.snapshotFallback, true);
  assert.equal(state.fallbackReason, 'delta-unsupported');
  assert.equal(fixture.values.get(baselineKey), baselineRaw);
  assert.equal(fixture.values.get(journalKey), journalRaw);
  assert.equal(fixture.atomicWrites.length, 0);
});

test('failed or stopped delta reads never persist a new baseline', async () => {
  const { createPersistentWorkspaceRemoteReader } = subject();
  const fixture = createStorageFixture();
  const networkError = new Error('offline');
  const failingReader = createPersistentWorkspaceRemoteReader({
    repository: { fetchWorkspaceDelta: async () => { throw networkError; } },
    storage: fixture.storage,
    userId,
    username,
    withLock: task => task()
  });
  await assert.rejects(() => failingReader.read(), error => error === networkError);
  assert.equal(fixture.atomicWrites.length, 0);

  const stoppedReader = createPersistentWorkspaceRemoteReader({
    repository: {
      fetchWorkspaceDelta: async () => ({
        pages: [{ changes: [], next_seq: '0', has_more: false }],
        nextSeq: '0',
        rowCount: 0
      })
    },
    storage: fixture.storage,
    userId,
    username,
    withLock: task => task()
  });
  await assert.rejects(
    () => stoppedReader.read({ assertCurrent: () => { throw new Error('stopped'); } }),
    /stopped/
  );
  assert.equal(fixture.atomicWrites.length, 0);
});

// ---- the copy of the cloud looked over against the cloud (cloud-sync-v2-check.js, NOU-284) ----
/** A cloud that numbers its rows, tells what came after a number, and says in a few numbers what it holds. `hide`: rows a reading passes over once (a write that was numbered first and finished last). */
function checkedCloud(rows, { hide = [] } = {}) {
  const hidden = new Set(hide);
  const calls = { deltas: [], summaries: 0 };
  const all = () => rows.map(({ collection, ...row }) => ({ collection, sync_seq: row.sync_seq, row: { ...row, user_id: userId } })).sort((a, b) => a.sync_seq - b.sync_seq);
  return {
    rows, calls,
    fetchWorkspaceDelta: async after => {
      calls.deltas.push(String(after));
      const changes = all().filter(change => change.sync_seq > Number(after) && !hidden.has(change.sync_seq));
      hidden.clear();
      const last = String(changes.at(-1)?.sync_seq ?? after);
      return { pages: [{ changes, next_seq: last, has_more: false }], nextSeq: last, rowCount: changes.length };
    },
    fetchSyncSummary: async () => {
      calls.summaries += 1;
      const numbers = list => [list.length, String(list.reduce((sum, row) => sum + row.sync_seq, 0)), String(Math.min(...list.map(row => row.sync_seq)))];
      return {
        seq: String(Math.max(...rows.map(row => row.sync_seq))),
        conversations: rows.filter(row => row.collection === 'conversations').map(row => {
          const messages = rows.filter(entry => entry.conversation_id === row.id);
          return [row.id, String(row.sync_seq), messages.length, String(messages.reduce((sum, entry) => sum + entry.sync_seq, 0)), String(Math.min(row.sync_seq, ...messages.map(entry => entry.sync_seq)))];
        }),
        others: Object.fromEntries(['folders', 'astras'].map(kind => [kind, rows.filter(row => row.collection === kind)]).filter(([, list]) => list.length).map(([kind, list]) => [kind, numbers(list)]))
      };
    }
  };
}
const chatRow = (id, sync_seq) => ({ collection: 'conversations', id, sync_seq });
const messageRow = (id, conversation_id, sync_seq) => ({ collection: 'messages', id, conversation_id, sync_seq });

/** A device that read this cloud once (without what is hidden), and its reader. */
async function deviceOf(cloud, { now = () => 1_000_000_000_000 } = {}) {
  const { createPersistentWorkspaceRemoteReader } = subject();
  const fixture = createStorageFixture([['chatCloudSyncJournal_v1_alice', JSON.stringify(cleanJournal('0'))]]);
  const clock = { now };
  const reader = createPersistentWorkspaceRemoteReader({ repository: cloud, storage: fixture.storage, userId, username, withLock: task => task(), now: () => clock.now(), logger: { warn() {} } });
  await reader.read();
  await (await reader.read()).markApplied();
  return { reader, fixture, clock };
}
const idsOf = state => state.rows.messages.map(row => row.id).sort();

test('a change that was missed is found, read again from just before it, and named as one to put in the workspace', async () => {
  const cloud = checkedCloud([chatRow('a', 1), chatRow('b', 2), messageRow('a1', 'a', 3), messageRow('b1', 'b', 4), messageRow('b2', 'b', 5)], { hide: [4] });
  const { reader } = await deviceOf(cloud);
  const without = await reader.read({ whole: true });
  assert.deepEqual(idsOf(without), ['a1', 'b2'], 'nobody noticed it before');
  const state = await reader.read({ check: 'due', whole: true });
  assert.deepEqual(idsOf(state), ['a1', 'b1', 'b2']);
  assert.deepEqual([...state.touchedConversationIds].sort(), ['a', 'b']);
  assert.equal(cloud.calls.deltas.at(-1), '1', 'only from before the lowest number of the chat that differs');
  // It is stored: the next start has it too, and asks no more.
  assert.deepEqual(idsOf(await reader.read({ whole: true })), ['a1', 'b1', 'b2']);
});

test('the copy is looked over once a day, or when it is asked for; and a copy that is right costs one small question', async () => {
  const cloud = checkedCloud([chatRow('a', 1), messageRow('a1', 'a', 2)]);
  const { reader, clock } = await deviceOf(cloud);
  await reader.read({ check: 'due' });
  await reader.read({ check: 'due' });
  assert.equal(cloud.calls.summaries, 1);
  const deltas = cloud.calls.deltas.length;
  await reader.read({ check: 'now' });
  assert.equal(cloud.calls.summaries, 2);
  assert.equal(cloud.calls.deltas.length, deltas + 1, 'nothing was read again');
  const later = clock.now() + 25 * 60 * 60 * 1000;
  clock.now = () => later;
  await reader.read({ check: 'due' });
  assert.equal(cloud.calls.summaries, 3);
});

test('a copy that holds what the cloud does not have is thrown away and read whole, and every conversation is put together again', async () => {
  const cloud = checkedCloud([chatRow('a', 1), chatRow('b', 2), messageRow('a1', 'a', 3), messageRow('b1', 'b', 4)]);
  const { reader } = await deviceOf(cloud);
  cloud.rows.splice(1, 1);
  cloud.rows.splice(cloud.rows.findIndex(row => row.id === 'b1'), 1, messageRow('a2', 'a', 4));
  const state = await reader.read({ check: 'now' });
  assert.deepEqual(idsOf(state), ['a1', 'a2']);
  assert.deepEqual(state.rows.conversations.map(row => row.id), ['a']);
  assert.equal(state.touchedConversationIds, null);
});

test('numbers that stay different are not believed: the copy is kept, and the look is left alone for a week', async () => {
  const cloud = checkedCloud([chatRow('a', 1), messageRow('a1', 'a', 2)]);
  const { reader, clock } = await deviceOf(cloud);
  const told = cloud.fetchSyncSummary;
  cloud.fetchSyncSummary = async () => { const summary = await told(); summary.conversations[0][2] += 1; return summary; };
  assert.deepEqual(idsOf(await reader.read({ check: 'due', whole: true })), ['a1']);
  const asked = cloud.calls.summaries;
  const start = clock.now();
  clock.now = () => start + 3 * 24 * 60 * 60 * 1000;
  await reader.read({ check: 'due' });
  assert.equal(cloud.calls.summaries, asked);
  clock.now = () => start + 8 * 24 * 60 * 60 * 1000;
  await reader.read({ check: 'due' });
  assert.ok(cloud.calls.summaries > asked);
});

test('a look that fails, a database without the function, and a cloud that was written in meanwhile stop nothing', async () => {
  const cloud = checkedCloud([chatRow('a', 1), messageRow('a1', 'a', 2)]);
  const { reader, fixture } = await deviceOf(cloud);
  const told = cloud.fetchSyncSummary;
  for (const answer of [async () => { throw new Error('offline'); }, async () => null, async () => ({ ...await told(), seq: '99' })]) {
    cloud.fetchSyncSummary = answer;
    assert.deepEqual(idsOf(await reader.read({ check: 'due', whole: true })), ['a1']);
    assert.equal(fixture.values.has('chatCloudSyncChecked_v1_alice'), false, 'it is made again at the next read');
  }
});
