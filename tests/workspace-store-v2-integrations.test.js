import assert from 'node:assert/strict';
import test from 'node:test';

import { PENDING_CLOUD_LINK_KEY, completePendingCloudAccountLink, markPendingCloudAccountLink } from '../src/app/auth/account-linking.js';
import { createRuntimeAppDataPersistence } from '../src/app/runtime/kernel/app-data-persistence.js';
import { removeStoredUserWorkspace } from '../src/app/runtime/kernel/user-data-retention.js';
import { createWorkspaceStoreV2 } from '../src/app/runtime/kernel/workspace-store-v2.js';
import { setActiveWorkspaceStore } from '../src/app/runtime/kernel/workspace-store-registry.js';
import { getCloudSyncJournalKey } from '../src/app/sync/cloud-sync-journal.js';
import { repairCloudWorkspaceGeneratedImageKeys } from '../src/app/sync/cloud-workspace-image-repair.js';

const quiet = { warn() {}, error() {}, info() {} };

function createFakeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const applies = [];
  return {
    values,
    applies,
    async getItem(key) { return values.has(key) ? values.get(key) : null; },
    async readItems(keys) { return keys.map(key => (values.has(key) ? values.get(key) : null)); },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
    async setItemsAtomic(entries) { for (const { key, value } of entries) values.set(key, value); },
    async applyAtomic({ puts = [], removes = [] } = {}) {
      applies.push({ puts: puts.map(entry => entry.key), removes });
      for (const { key, value } of puts) values.set(key, value);
      for (const key of removes) values.delete(key);
    },
    async getKeys() { return [...values.keys()]; },
    async removeItemsByPrefix(prefix) { for (const key of [...values.keys()]) if (key.startsWith(prefix)) values.delete(key); }
  };
}

const image = (username, id, storageKey) => ({ generatedImage: { id, storageKey: storageKey || `generatedImage:${username}:${id}`, mediaType: 'image/png' } });
const conversation = (id, parts = [{ text: 'hi' }], extra = {}) => ({ id, title: id, createdAt: '2026-10-01T00:00:00.000Z', messages: [{ id: `${id}-1`, role: 'model', parts }], ...extra });

test('image key repair in the split store rewrites only the repaired conversations and marks the journal in the same transaction', async () => {
  const username = 'supabase:user-1';
  const storage = createFakeStorage({ [`generatedImage:old-owner:img-2`]: new Blob(['x']) });
  const store = createWorkspaceStoreV2({ storage, username, logger: quiet });
  await store.save({
    conversations: [conversation('c1'), conversation('c2', [image(username, 'img-2', 'generatedImage:old-owner:img-2')]), conversation('c3')],
    folders: [{ id: 'f1' }],
    astras: [],
    memoryState: { version: 2 }
  });
  const before = storage.applies.length;

  const result = await repairCloudWorkspaceGeneratedImageKeys({
    storage,
    username,
    appDataKey: 'unused',
    workspaceStore: store,
    withExclusive: callback => callback()
  });

  assert.equal(result.changed, true);
  assert.equal(storage.applies.length, before + 1, 'one transaction');
  assert.deepEqual(storage.applies.at(-1).puts.sort(), [getCloudSyncJournalKey(username), 'chatWS2:supabase%3Auser-1:conv:c2', 'chatWS2:supabase%3Auser-1:meta']);
  const repaired = JSON.parse(storage.values.get('chatWS2:supabase%3Auser-1:conv:c2'));
  assert.equal(repaired.messages[0].parts[0].generatedImage.storageKey, `generatedImage:${username}:img-2`);
  const journal = JSON.parse(storage.values.get(getCloudSyncJournalKey(username)));
  assert.equal(journal.dirty, true);
  assert.deepEqual(journal.dirtyEntities.conversations, ['c2']);
  assert.ok(storage.values.get(`generatedImage:${username}:img-2`), 'the image was copied to the key it is now referenced by');
});

test('image key repair in the split store writes nothing when nothing needs repair, and does nothing without a split workspace', async () => {
  const username = 'supabase:user-1';
  const storage = createFakeStorage();
  const store = createWorkspaceStoreV2({ storage, username, logger: quiet });
  assert.deepEqual(await repairCloudWorkspaceGeneratedImageKeys({ storage, username, appDataKey: 'unused', workspaceStore: store, withExclusive: cb => cb() }), { changed: false });

  await store.save({ conversations: [conversation('c1', [image(username, 'img-1')])], folders: [], astras: [] });
  const writes = storage.applies.length;
  assert.deepEqual(await repairCloudWorkspaceGeneratedImageKeys({ storage, username, appDataKey: 'unused', workspaceStore: store, withExclusive: cb => cb() }), { changed: false });
  assert.equal(storage.applies.length, writes);
});

test('image key repair looks at a conversation once: after that only at what was stored since, and again at a picture that is not here yet', async () => {
  const username = 'supabase:user-1';
  const storage = createFakeStorage();
  const read = [];
  const { readItems, getItem } = storage;
  storage.readItems = keys => { read.push(...keys); return readItems(keys); };
  storage.getItem = key => { read.push(key); return getItem(key); };
  const store = createWorkspaceStoreV2({ storage, username, logger: quiet });
  const chats = [conversation('c1', [image(username, 'img-1')]), conversation('c2'), conversation('c3', [image(username, 'img-3', 'generatedImage:old-owner:img-3')])];
  const save = () => store.save({ conversations: chats, folders: [], astras: [], memoryState: { version: 2 } });
  const repair = async () => {
    read.length = 0;
    const { changed } = await repairCloudWorkspaceGeneratedImageKeys({ storage, username, appDataKey: 'unused', workspaceStore: store, withExclusive: cb => cb() });
    return { changed, read: read.filter(key => /:(?:conv:|shared|memory)/.test(key)).map(key => key.replace(/^.*?:(?=conv:|shared|memory)/, '')) };
  };
  await save();
  assert.deepEqual(await repair(), { changed: false, read: ['conv:c1', 'conv:c2', 'conv:c3', 'shared', 'memory'] });
  assert.deepEqual(await repair(), { changed: false, read: ['conv:c3'] }, 'the picture of c3 is not on this device yet');
  chats[1].title = 'renamed';
  chats.push(conversation('c4'));
  await save();
  assert.deepEqual((await repair()).read, ['conv:c2', 'conv:c3', 'conv:c4']);
  // Its picture came: it is repaired, looked at once more, and then left alone.
  storage.values.set('generatedImage:old-owner:img-3', new Blob(['x']));
  assert.deepEqual(await repair(), { changed: true, read: ['conv:c3'] });
  assert.deepEqual(await repair(), { changed: false, read: ['conv:c3'] });
  assert.deepEqual(await repair(), { changed: false, read: [] });
  // A note that cannot be read is no note.
  storage.values.set(`chatImageKeysChecked_v1_${username}`, '{broken');
  assert.equal((await repair()).read.length, 6);
});

test('account linking moves a split workspace to the cloud user, repairs its image keys, and removes the local user\'s records', async () => {
  const storage = createFakeStorage({ 'generatedImage:alice:img-1': new Blob(['image']) });
  const local = createWorkspaceStoreV2({ storage, username: 'alice', logger: quiet });
  await local.save({
    conversations: [conversation('c1', [image('alice', 'img-1')]), conversation('c2')],
    folders: [{ id: 'f1' }],
    astras: [],
    memoryState: { version: 2 }
  });
  await markPendingCloudAccountLink(storage, { username: 'alice' });

  const completed = await completePendingCloudAccountLink({
    storage,
    cloudUserRecord: { username: 'supabase:user-123', email: 'alice@example.com', authProvider: 'supabase' }
  });

  assert.equal(completed, true);
  const cloud = createWorkspaceStoreV2({ storage, username: 'supabase:user-123', logger: quiet });
  const loaded = await cloud.load();
  assert.equal(loaded.state, 'ready');
  assert.deepEqual(loaded.workspace.conversations.map(item => item.id), ['c1', 'c2']);
  assert.equal(loaded.workspace.conversations[0].messages[0].parts[0].generatedImage.storageKey, 'generatedImage:supabase:user-123:img-1');
  assert.deepEqual(loaded.workspace.folders, [{ id: 'f1' }]);
  assert.equal([...storage.values.keys()].some(key => key.startsWith('chatWS2:alice:')), false, 'the local user\'s records are gone');
  assert.equal(storage.values.has(PENDING_CLOUD_LINK_KEY), false);
});

test('account linking still works for a local user that never had a split workspace', async () => {
  const storage = createFakeStorage({ 'chatAppData_v8.6_alice': JSON.stringify({ conversations: [] }) });
  await markPendingCloudAccountLink(storage, { username: 'alice' });
  assert.equal(await completePendingCloudAccountLink({ storage, cloudUserRecord: { username: 'supabase:user-9', authProvider: 'supabase' } }), true);
  assert.equal(storage.values.has('chatAppData_v8.6_supabase:user-9'), true);
  assert.equal([...storage.values.keys()].some(key => key.startsWith('chatWS2:')), false);
});

test('removing a user\'s stored workspace removes the split records of that user only', async () => {
  const storage = createFakeStorage();
  await createWorkspaceStoreV2({ storage, username: 'a', logger: quiet }).save({ conversations: [conversation('c1')] });
  await createWorkspaceStoreV2({ storage, username: 'a_b', logger: quiet }).save({ conversations: [conversation('c2')] });
  await removeStoredUserWorkspace({ username: 'a', removeItem: key => storage.removeItem(key), storageAdapter: storage });
  assert.deepEqual([...storage.values.keys()].filter(key => key.startsWith('chatWS2:')).every(key => key.startsWith('chatWS2:a_b:')), true);
  assert.ok(storage.values.has('chatWS2:a_b:meta'));
});

test('persistence finds the split store of the signed-in user in the registry when it is not given one', async () => {
  const storage = createFakeStorage();
  const store = createWorkspaceStoreV2({ storage, username: 'alice', logger: quiet });
  setActiveWorkspaceStore('alice', store);
  try {
    const persistence = createRuntimeAppDataPersistence({
      getCurrentUser: () => ({ username: 'alice', authProvider: 'local' }),
      getAppData: () => ({ conversations: [conversation('c1')], folders: [], astras: [], personalMemories: [] }),
      getAppDataKey: () => 'chatAppData_v8.6_alice',
      setItem: async () => assert.fail('the old item must not be written for a split workspace'),
      logger: quiet
    });
    await persistence.saveAppData();
    assert.ok(storage.values.has('chatWS2:alice:conv:c1'));

    setActiveWorkspaceStore('alice', null);
    const written = [];
    const plain = createRuntimeAppDataPersistence({
      getCurrentUser: () => ({ username: 'alice', authProvider: 'local' }),
      getAppData: () => ({ conversations: [], folders: [], astras: [], personalMemories: [] }),
      getAppDataKey: () => 'chatAppData_v8.6_alice',
      setItem: async key => written.push(key),
      logger: quiet
    });
    await plain.saveAppData();
    assert.deepEqual(written, ['chatAppData_v8.6_alice']);
  } finally {
    setActiveWorkspaceStore('alice', null);
  }
});

test('reading for the words only leaves the files where they are', async () => {
  const username = 'supabase:user-1';
  const storage = createFakeStorage();
  const store = createWorkspaceStoreV2({ storage, username, logger: quiet });
  const data = 'QUJD'.repeat(50_000);
  await store.save({ conversations: [conversation('c1', [{ text: 'about the picture' }, { inlineData: { mimeType: 'image/png', data } }])], folders: [], astras: [] });
  const asked = [];
  const { getItem, readItems } = storage;
  storage.getItem = (key) => { asked.push(key); return getItem.call(storage, key); };
  storage.readItems = (names) => { asked.push(...names); return readItems.call(storage, names); };
  const reopened = createWorkspaceStoreV2({ storage, username, logger: quiet });

  const words = (await reopened.readConversations(['c1'], { withFiles: false })).found.get('c1');
  assert.equal(words.messages[0].parts[0].text, 'about the picture');
  assert.ok(words.messages[0].parts[1].inlineData.data !== data, 'a marker stands for the file');
  assert.equal(asked.filter((key) => key.includes(':att:')).length, 0, 'no file is read');

  const whole = (await reopened.readConversations(['c1'])).found.get('c1');
  assert.ok(whole.messages[0].parts[1].inlineData.data === data);
});
