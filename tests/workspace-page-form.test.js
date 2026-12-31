import assert from 'node:assert/strict';
import test from 'node:test';

import { conversationsAlike } from '../src/app/runtime/kernel/conversation-alike.js';
import { createConversationLoader } from '../src/app/runtime/kernel/conversation-loader.js';
import { isStub, refreezeStubs } from '../src/app/runtime/kernel/conversation-stub.js';
import { normalizeConversationRecord } from '../src/app/runtime/kernel/app-data-normalization.js';
import { createWorkspaceStoreV2 } from '../src/app/runtime/kernel/workspace-store-v2.js';
import { pageHabits } from './helpers/sync-devices.js';

// The page has a chat in its own way (what is missing filled in, a model it knows for one it does not); what is stored, and sent, is only what the person changed
// (docs/superpowers/specs/2026-12-30-sync-plan.md §10, NOU-284).

const at = '2026-12-30T10:00:00.000Z';
const stored = (id, more = {}) => ({ id, title: id, model: 'new', provider: 'p', genConfig: null, council: null, createdAt: at, lastUpdatedAt: at, messages: [{ id: `${id}1`, role: 'user', parts: [{ text: 'hi' }], createdAt: at, status: 'complete', deletedAt: null }], ...more });

function createStorage() {
  const values = new Map();
  const seen = { read: [], written: [] };
  const get = (key) => { seen.read.push(key); return values.get(key) ?? null; };
  return {
    values, seen,
    getItem: async (key) => get(key),
    readItems: async (keys) => keys.map(get),
    getKeys: async () => [...values.keys()],
    applyAtomic: async ({ puts = [], removes = [] }) => { for (const { key, value } of puts) { seen.written.push(key); values.set(key, value); } for (const key of removes) values.delete(key); }
  };
}
const of = (list, kind) => list.filter((key) => key.includes(`:${kind}:`)).map((key) => key.split(':').at(-1));

/** A page that knows the model 'old' only, with these chats as stubs. */
async function openPage(storage) {
  const store = createWorkspaceStoreV2({ storage, username: 'ada', stubs: true, logger: { warn() {} } });
  const habits = pageHabits(['old']);
  const normalizeRecord = (record) => normalizeConversationRecord(record, habits);
  const loaded = await store.loadStubs();
  const chats = refreezeStubs(loaded.workspace.conversations.map(normalizeRecord));
  store.pageLoaded(loaded, chats);
  const loader = createConversationLoader({ getStore: () => store, getConversations: () => chats, normalizeRecord, keep: 0 });
  return { store, chats, loader, find: (id) => chats.find((chat) => chat.id === id), save: () => store.save({ conversations: chats, folders: [] }, { ofPage: true }) };
}
async function withChats(...chats) {
  const storage = createStorage();
  await createWorkspaceStoreV2({ storage, username: 'ada', stubs: true }).save({ conversations: chats, folders: [] });
  storage.seen.written = [];
  return storage;
}
const kept = (storage, id) => JSON.parse(storage.values.get(`chatWS2:ada:conv:${id}`));

test('what the page adds to a chat is not written: not when it is loaded, not when it is opened, not when another one is changed', async () => {
  const storage = await withChats(stored('a'), stored('b'));
  const page = await openPage(storage);
  assert.equal(page.find('a').model, 'old', 'the page shows one it knows');
  await page.save();
  await page.loader.ensureLoaded(['a']);
  await page.save();
  assert.deepEqual(storage.seen.written, []);
  page.find('b').title = 'renamed';
  await page.save();
  assert.deepEqual(of(storage.seen.written, 'conv'), ['b']);
  assert.deepEqual(kept(storage, 'b'), { ...stored('b'), title: 'renamed' }, 'and of that one the name alone');
  assert.deepEqual(kept(storage, 'a'), stored('a'));
  // One that is open too.
  page.find('a').pinned = true;
  await page.save();
  assert.deepEqual(kept(storage, 'a'), { ...stored('a'), pinned: true });
});

test('a chat that was written in has the model it was written with; the messages before stay as they are stored', async () => {
  const storage = await withChats(stored('a'));
  const page = await openPage(storage);
  await page.loader.ensureLoaded(['a']);
  const chat = page.find('a');
  chat.messages.push({ id: 'a2', role: 'user', parts: [{ text: 'more' }], createdAt: at });
  await page.save();
  const now = kept(storage, 'a');
  assert.deepEqual([now.model, now.provider, now.council, now.messages[0]], ['old', 'fallback', null, stored('a').messages[0]]);
  storage.seen.written = [];
  await page.save();
  assert.deepEqual(storage.seen.written, []);
});

test('a chat that was only opened is let go of again, though the page has it in its own way; one with a change that is not saved is not', async () => {
  const storage = await withChats(stored('a'), stored('b'));
  const page = await openPage(storage);
  await page.loader.ensureLoaded(['a', 'b']);
  page.find('b').title = 'not saved';
  assert.deepEqual(await page.loader.trim(), ['a']);
  assert.deepEqual([isStub(page.find('a')), isStub(page.find('b'))], [true, false]);
  storage.seen.written = [];
  await page.save();
  assert.deepEqual(of(storage.seen.written, 'conv'), ['b']);
});

test('a chat that is renamed and opened before it is saved keeps the new name', async () => {
  const storage = await withChats(stored('a'));
  const page = await openPage(storage);
  page.find('a').title = 'renamed';
  await page.loader.ensureLoaded(['a']);
  assert.deepEqual([page.find('a').title, page.find('a').messages.length], ['renamed', 1]);
  await page.save();
  assert.deepEqual(kept(storage, 'a'), { ...stored('a'), title: 'renamed' });
});

test('the list of the chats is read once: after that only the one another tab wrote, and whoever is given it has it alone', async () => {
  const storage = await withChats(stored('a'), stored('b'), stored('c'));
  const store = createWorkspaceStoreV2({ storage, username: 'ada', stubs: true });
  const first = (await store.loadStubs()).workspace.conversations;
  assert.deepEqual(of(storage.seen.read, 'stub'), ['a', 'b', 'c']);
  first[0].title = 'changed by whoever took it';
  first[0].messages = null;
  storage.seen.read = [];
  assert.deepEqual((await store.loadStubs()).workspace.conversations.map((chat) => [chat.title, isStub(chat)]), [['a', true], ['b', true], ['c', true]]);
  assert.deepEqual(of(storage.seen.read, 'stub'), []);
  const other = createWorkspaceStoreV2({ storage, username: 'ada', stubs: true });
  await other.save({ conversations: [stored('a'), stored('b', { title: 'by another tab' })], folders: [] });
  storage.seen.read = [];
  assert.deepEqual((await store.loadStubs()).workspace.conversations.map((chat) => chat.title), ['a', 'by another tab']);
  assert.deepEqual(of(storage.seen.read, 'stub'), ['b']);
});

test('alike: an empty field however it is written, a message without a status; not a word, an id, an error or a level that differs', () => {
  const [left, right] = [stored('a'), stored('a', { genConfig: undefined, archived: false, stateUpdatedAt: at, messages: [{ id: 'a1', role: 'user', parts: [{ text: 'hi' }], createdAt: at }] })];
  assert.equal(conversationsAlike(left, right), true);
  for (const more of [{ title: 'b' }, { council: { enabled: true } }, { stateUpdatedAt: '2026-12-31T00:00:00.000Z' }, { messages: [] }, { messages: [{ ...right.messages[0], status: 'error' }] }, { messages: [{ ...right.messages[0], id: undefined }] }, { messages: [{ ...right.messages[0], parts: [{ text: 'ho' }] }] }]) {
    assert.equal(conversationsAlike(left, { ...right, ...more }), false, JSON.stringify(more));
  }
});
