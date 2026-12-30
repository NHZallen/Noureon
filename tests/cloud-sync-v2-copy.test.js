import assert from 'node:assert/strict';
import test from 'node:test';

import { createRemoteBaseline } from '../src/app/sync/cloud-sync-v2-baseline.js';
import { applyPagesToCopy, cloudCopyFromBaseline, emptyCloudCopy, isCopyMovedOn } from '../src/app/sync/cloud-sync-v2-copy.js';
import { createPersistentWorkspaceRemoteReader } from '../src/app/sync/cloud-sync-v2-remote-state.js';
import { uploadBaselineOfCopy, uploadBaselineOfRows } from '../src/app/sync/cloud-sync-v2-upload-baseline.js';

// The copy of the cloud as one record for each conversation (docs/superpowers/specs/2026-12-30-sync-plan.md §9, NOU-284).

const userId = '11111111-1111-4111-8111-111111111111';
const username = 'alice';
const prefix = 'chatCloudCopy_v2_alice:';
const journalKey = 'chatCloudSyncJournal_v1_alice';
const unappliedKey = 'chatCloudSyncRemoteUnapplied_v1_alice';
const oldKey = 'chatCloudSyncRemoteBaseline_v1_alice';
const page = (...changes) => ({ changes: changes.map(([collection, row]) => ({ collection, sync_seq: row.sync_seq, row })), next_seq: changes.at(-1)[1].sync_seq, has_more: false });

// ---- pure ----
test('pages are put in the chats they are about, a deletion takes the chat, and what was there before is left as it was', () => {
  const first = applyPagesToCopy(emptyCloudCopy(userId), [page(
    ['folders', { id: 'f1', sync_seq: 1 }], ['conversations', { id: 'a', folder_id: 'f1', sync_seq: 2 }], ['messages', { id: 'a2', conversation_id: 'a', sequence: 1, sync_seq: 3 }],
    ['messages', { id: 'a1', conversation_id: 'a', sequence: 0, sync_seq: 4 }], ['conversations', { id: 'b', sync_seq: 5 }]
  )]);
  assert.deepEqual(first.head.chats, { a: ['2', 2, 2, '7'], b: ['5', 0, 0, '0'] });
  assert.deepEqual(first.chats.get('a').messages.map(row => row.id), ['a1', 'a2']);
  const kept = structuredClone(first);
  const second = applyPagesToCopy(first, [page(['messages', { id: 'a1', conversation_id: 'a', sequence: 0, deleted_at: 'x', sync_seq: 6 }], ['tombstones', { entity_type: 'conversation', entity_id: 'b', sync_seq: 7 }], ['tombstones', { entity_type: 'folder', entity_id: 'f1', sync_seq: 8 }])], first.chats);
  assert.deepEqual(first, kept);
  assert.deepEqual(second.head.chats, { a: ['2', 2, 1, '9'] });
  assert.equal(second.chats.get('b'), null);
  assert.deepEqual(second.shared.folders, []);
  assert.deepEqual(second.shared.tombstones.map(row => row.entity_id), ['b', 'f1']);
  assert.equal(second.head.watermark, '8');
});

test('a page that cannot be right is refused', () => {
  const copy = { ...emptyCloudCopy(userId), head: { ...emptyCloudCopy(userId).head, watermark: '20' } };
  const put = given => () => applyPagesToCopy(copy, [given]);
  assert.throws(put(page(['folders', { id: 'f', sync_seq: 20 }])), /strictly increasing/);
  assert.throws(put(page(['unknown', { id: 'f', sync_seq: 21 }])), /collection/);
  assert.throws(put({ ...page(['folders', { id: 'f', sync_seq: 21 }]), next_seq: 22 }), /next_seq/);
  assert.throws(put(page(['folders', { id: 'f', user_id: 'somebody else', sync_seq: 21 }])), /another user/);
  assert.throws(put(page(['messages', { id: 'm', sync_seq: 21 }])), /identity/);
});

test('an older version of a row does not take the place of a newer one (what differs is read again from an earlier number)', () => {
  const copy = applyPagesToCopy(emptyCloudCopy(userId), [page(['conversations', { id: 'a', title: 'new', sync_seq: 9 }])]);
  const again = applyPagesToCopy({ ...copy, head: { ...copy.head, watermark: '1' } }, [page(['conversations', { id: 'a', title: 'old', sync_seq: 3 }], ['conversations', { id: 'b', sync_seq: 9 }])], copy.chats);
  assert.equal(again.chats.get('a').row.title, 'new');
});

test('what the cloud is known to hold: a chat is read when it is asked for, and what was sent since is held', async () => {
  const asked = [];
  const row = id => ({ id, folder_id: 'gone', title: id, sync_seq: '1' });
  let baseline = uploadBaselineOfCopy({ conversations: new Map([['a', 1], ['b', 0]]), folders: [], astras: [], foldersGone: new Set(['gone']), readRows: async ids => { asked.push(ids); return { conversations: ids.map(row), messages: ids.map(id => ({ id: `${id}1`, conversation_id: id, parts: 'old' })) }; } });
  const before = await baseline.rowsFor(['a', 'new']);
  assert.deepEqual(asked, [['a']]);
  assert.equal(before.conversations[0].folder_id, null, 'a project that is gone holds nothing');
  baseline = baseline.withSent(before, { folders: [], astras: [], conversations: [{ id: 'new', title: 'new' }], messages: [{ id: 'a1', conversation_id: 'a', parts: 'sent' }] });
  assert.deepEqual([...baseline.ids], ['a', 'b', 'new']);
  const after = await baseline.rowsFor(['a', 'new']);
  assert.deepEqual(after.messages.map(entry => entry.parts), ['sent']);
  assert.deepEqual(after.conversations.map(entry => entry.title).sort(), ['a', 'new']);
  assert.equal(asked.length, 1, 'neither is read again');
  assert.deepEqual([...baseline.withoutConversations(new Set(['a'])).ids], ['b', 'new']);
  const whole = uploadBaselineOfRows({ folders: [{ id: 'f' }], conversations: [{ id: 'a', folder_id: 'f' }], messages: [] });
  const outside = await whole.withoutFolder('f').rowsFor();
  assert.deepEqual([outside.folders, outside.conversations[0].folder_id], [[], null]);
});

// ---- in the storage ----
/** A cloud of rows, and devices that read it. */
function world() {
  let number = 0;
  const rows = new Map();
  const put = (collection, row) => { rows.set(`${collection}:${row.id ?? row.entity_id}`, { collection, row: { ...row, sync_seq: String(++number) } }); };
  const cloud = {
    chat: (id, title = id) => put('conversations', { id, title }),
    message: (id, chat, text = id) => put('messages', { id, conversation_id: chat, sequence: number, parts: [{ text }] }),
    folder: (id, name = id) => put('folders', { id, name }),
    remove: id => { for (const [key, { row }] of rows) if (key === `conversations:${id}` || row.conversation_id === id) rows.delete(key); put('tombstones', { entity_type: 'conversation', entity_id: id }); },
    rows: collection => [...rows.values()].filter(entry => entry.collection === collection).map(entry => entry.row).sort((left, right) => left.sync_seq - right.sync_seq),
    asked: 0,
    fetchWorkspaceDelta: async after => {
      cloud.asked += 1;
      const changes = [...rows.values()].filter(({ row }) => Number(row.sync_seq) > Number(after)).sort((left, right) => left.row.sync_seq - right.row.sync_seq).map(({ collection, row }) => ({ collection, sync_seq: row.sync_seq, row: structuredClone(row) }));
      const next = changes.at(-1)?.sync_seq ?? String(after);
      return { pages: [{ changes, next_seq: next, has_more: false }], nextSeq: next };
    }
  };
  return cloud;
}
function createStore({ atomic = true } = {}) {
  const values = new Map([[journalKey, JSON.stringify({ version: 1, username, workspaceRevision: 'r', lastAcknowledgedRevision: 'r', dirty: false, dirtySince: null, dirtyEntities: { unknown: false, conversations: [], folders: [], astras: [] }, fullResyncRequired: false, lastRemoteWatermark: null, lastSuccessfulSyncAt: null, lastError: null })]]);
  const seen = { read: [], written: [], removed: [] };
  let steps = Infinity;
  const step = () => { if (steps-- <= 0) throw new Error('the page is closed'); };
  const get = key => { seen.read.push(key); return values.get(key) ?? null; };
  const set = (key, value) => { seen.written.push(key); values.set(key, value); };
  const remove = key => { seen.removed.push(key); values.delete(key); };
  return {
    values, seen,
    forget: () => { seen.read = []; seen.written = []; seen.removed = []; },
    closeAfter: count => { steps = count; },
    storage: {
      getItem: async key => { step(); return get(key); },
      setItem: async (key, value) => { step(); set(key, value); },
      removeItem: async key => { step(); remove(key); },
      getKeys: async () => { step(); return [...values.keys()]; },
      ...(atomic ? {
        readItems: async keys => { step(); return keys.map(get); },
        applyAtomic: async ({ puts = [], removes = [] }) => { step(); for (const { key, value } of puts) set(key, value); for (const key of removes) remove(key); }
      } : {})
    }
  };
}
const lock = () => { let last = Promise.resolve(); return task => { const run = last.then(task, task); last = run.catch(() => {}); return run; }; };
const readerOf = (cloud, store, withLock = lock()) => createPersistentWorkspaceRemoteReader({ repository: cloud, storage: store.storage, userId, username, withLock, logger: { warn() {} } });
const sorted = rows => [...rows].sort((left, right) => left.sync_seq - right.sync_seq);
/** What is stored is what the cloud holds, record by record. */
async function assertSame(cloud, store) {
  const state = await readerOf(cloud, store).read({ whole: true });
  for (const collection of ['conversations', 'messages', 'folders']) assert.deepEqual(sorted(state.rows[collection]), cloud.rows(collection), collection);
  assert.deepEqual(state.tombstones, cloud.rows('tombstones'));
  const records = [...store.values.keys()].filter(key => key.startsWith(`${prefix}chat:`)).map(key => key.slice(`${prefix}chat:`.length)).sort();
  assert.deepEqual(records, cloud.rows('conversations').map(row => row.id).sort(), 'no record is left behind');
}
const full = () => { const cloud = world(); cloud.folder('f1'); for (const id of ['a', 'b', 'c']) { cloud.chat(id); cloud.message(`${id}1`, id); } return cloud; };

test('a change in one conversation reads and writes that one, and none of the others; nothing new reads and writes no conversation', async () => {
  const cloud = full();
  const store = createStore();
  const reader = readerOf(cloud, store);
  const first = await reader.read();
  assert.equal(first.touchedConversationIds, null, 'the first time it is all of them');
  await first.markApplied();
  store.forget();
  const nothing = await reader.read();
  assert.deepEqual([nothing.unchanged, nothing.rows.conversations, nothing.rows.folders.length], [true, [], 1]);
  assert.deepEqual(store.seen, { read: [`${prefix}head`, `${prefix}shared`, journalKey, unappliedKey], written: [], removed: [] });
  cloud.message('b2', 'b');
  store.forget();
  const state = await reader.read();
  assert.deepEqual([state.unchanged, state.touchedConversationIds, state.rows.messages.map(row => row.id)], [false, ['b'], ['b1', 'b2']]);
  assert.deepEqual([...state.copy.conversations], [['a', 1], ['b', 2], ['c', 1]]);
  assert.deepEqual(store.seen.read.filter(key => key.includes(':chat:')), [`${prefix}chat:b`]);
  assert.deepEqual(store.seen.written, [`${prefix}head`, `${prefix}chat:b`, journalKey, unappliedKey]);
  assert.deepEqual((await state.copy.readRows(['c'])).messages.map(row => row.id), ['c1']);
  await assertSame(cloud, store);
});

test('until it is in the workspace a change is not called nothing new, a project\'s name too', async () => {
  const cloud = full();
  const store = createStore();
  const reader = readerOf(cloud, store);
  await (await reader.read()).markApplied();
  cloud.folder('f1', 'renamed');
  assert.equal((await reader.read()).unchanged, false);
  const again = await reader.read();
  assert.deepEqual([again.unchanged, again.touchedConversationIds, again.rowCount], [false, [], 0]);
  await again.markApplied();
  assert.equal((await reader.read()).unchanged, true);
});

test('the copy kept as one item is taken apart once, without reading the cloud again, and goes in the same step', async () => {
  const cloud = full();
  const rows = Object.fromEntries(['folders', 'conversations', 'messages', 'astras', 'tombstones'].map(kind => [kind, cloud.rows(kind)]));
  const old = store => {
    store.values.set(oldKey, JSON.stringify(createRemoteBaseline({ userId, watermark: '7', rows })));
    store.values.set(journalKey, JSON.stringify({ ...JSON.parse(store.values.get(journalKey)), lastRemoteWatermark: '7' }));
    store.values.set(unappliedKey, JSON.stringify({ watermark: '7', ids: [] }));
    return store;
  };
  for (const closes of [0, 1, 2, 3, 4, 5]) {
    const store = old(createStore());
    store.closeAfter(closes);
    await readerOf(cloud, store).read().catch(() => {});
    store.closeAfter(Infinity);
    // (Closed anywhere: either the old item is whole, or the records are.)
    assert.notEqual(store.values.has(oldKey), store.values.has(`${prefix}head`), `closed after ${closes} steps`);
    const state = await readerOf(cloud, store).read();
    assert.deepEqual([state.baselineReset, state.rowCount, state.touchedConversationIds], [false, 0, []], `closed after ${closes} steps`);
    assert.equal(store.values.has(oldKey), false);
    await assertSame(cloud, store);
  }
});

test('back to an older version of the page and forth again: its own copy is the one that is right then', async () => {
  const cloud = full();
  const store = createStore();
  await readerOf(cloud, store).read();
  cloud.remove('c');
  cloud.message('a2', 'a');
  const rows = Object.fromEntries(['folders', 'conversations', 'messages', 'astras', 'tombstones'].map(kind => [kind, cloud.rows(kind)]));
  const watermark = rows.messages.at(-1).sync_seq;
  store.values.set(oldKey, JSON.stringify(createRemoteBaseline({ userId, watermark, rows })));
  store.values.set(journalKey, JSON.stringify({ ...JSON.parse(store.values.get(journalKey)), lastRemoteWatermark: watermark }));
  const state = await readerOf(cloud, store).read();
  assert.deepEqual([state.baselineReset, state.rowCount], [false, 0]);
  await assertSame(cloud, store);
});

for (const [name, spoil] of [
  ['a record is gone', values => values.delete(`${prefix}chat:a`)],
  ['a record cannot be read', values => values.set(`${prefix}chat:a`, '{"row"')],
  ['a record is an older one', (values, before) => values.set(`${prefix}chat:a`, before)],
  ['the head cannot be read', values => values.set(`${prefix}head`, '{')],
  ['the shared record is gone', values => values.delete(`${prefix}shared`)],
  ['the head is somebody else\'s', values => values.set(`${prefix}head`, JSON.stringify({ ...JSON.parse(values.get(`${prefix}head`)), userId: 'x' }))]
]) {
  test(`when ${name}, all of it is read from the cloud, and every conversation is put together again`, async () => {
    const cloud = full();
    const store = createStore();
    const reader = readerOf(cloud, store);
    await (await reader.read()).markApplied();
    const before = store.values.get(`${prefix}chat:a`);
    cloud.message('a2', 'a');
    await (await reader.read()).markApplied();
    cloud.remove('c');
    cloud.message('a3', 'a');
    spoil(store.values, before);
    const state = await reader.read();
    assert.deepEqual([state.baselineReset, state.touchedConversationIds, state.rows.messages.map(row => row.id).sort()], [true, null, ['a1', 'a2', 'a3', 'b1']]);
    await assertSame(cloud, store);
  });
}

test('a storage that cannot write several records in one step ends up right too, closed anywhere', async () => {
  for (let closes = 0; closes < 30; closes += 1) {
    const cloud = full();
    const store = createStore({ atomic: false });
    await (await readerOf(cloud, store).read()).markApplied();
    cloud.message('a2', 'a');
    cloud.remove('b');
    store.closeAfter(closes);
    await readerOf(cloud, store).read().catch(() => {});
    store.closeAfter(Infinity);
    const state = await readerOf(cloud, store).read();
    for (const id of ['a']) assert.ok(!state.touchedConversationIds || state.touchedConversationIds.includes(id), `closed after ${closes}: the change is still to be brought in`);
    const whole = await readerOf(cloud, store).read({ whole: true });
    assert.deepEqual(sorted(whole.rows.messages), cloud.rows('messages'), `closed after ${closes}`);
  }
});

test('two tabs that read at once leave one copy that is right, and no change is forgotten', async () => {
  let seed = 5;
  const random = below => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 7) % below; };
  let overtaken = 0;
  for (let turn = 0; turn < 300; turn += 1) {
    const cloud = full();
    const wait = async () => { for (let count = random(12); count > 0; count -= 1) await null; };
    const store = createStore();
    for (const name of ['readItems', 'getItem', 'applyAtomic']) { const does = store.storage[name]; store.storage[name] = async (...args) => { await wait(); return does(...args); }; }
    const between = lock();
    const answer = cloud.fetchWorkspaceDelta;
    const slow = { ...cloud, fetchWorkspaceDelta: async after => { await wait(); const given = await answer(after); await wait(); return given; } };
    const tabs = [readerOf(slow, store, between), readerOf(slow, store, between)];
    await (await tabs[0].read()).markApplied();
    const brought = new Set();
    const run = async tab => {
      for (let count = 0; count < 3; count += 1) {
        const state = await tab.read();
        for (let count = random(6); count > 0; count -= 1) await wait();
        try {
          const rows = await state.copy.readRows(['a', 'b']);
          assert.ok(rows.messages.length >= 2);
        } catch (error) { assert.ok(isCopyMovedOn(error)); overtaken += 1; continue; }
        for (const id of state.touchedConversationIds || ['a', 'b', 'c', 'd']) brought.add(id);
        await state.markApplied();
      }
    };
    const writes = (async () => { await wait(); cloud.message('a2', 'a'); await wait(); cloud.chat('d'); await wait(); cloud.message('b2', 'b'); })();
    await Promise.all([run(tabs[0]), run(tabs[1]), writes]);
    const last = await tabs[0].read();
    for (const id of last.touchedConversationIds || ['a', 'b', 'd']) brought.add(id);
    assert.deepEqual([...brought].sort(), ['a', 'b', 'd'], `turn ${turn}`);
    await assertSame(cloud, store);
  }
  assert.ok(overtaken > 5, `the two came between one another: ${overtaken}`);
});

test('the numbers of the old item\'s rows are those of the records', () => {
  const rows = { folders: [], astras: [], tombstones: [], conversations: [{ id: 'a', sync_seq: '5' }], messages: [{ id: 'm', conversation_id: 'a', sync_seq: '4', deleted_at: 'x' }, { id: 'n', conversation_id: 'a', sync_seq: '3' }] };
  assert.deepEqual(cloudCopyFromBaseline({ userId, watermark: '5', rows }).head.chats, { a: ['5', 2, 1, '7'] });
});
