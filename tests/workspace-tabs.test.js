import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { createCloudWorkspaceLiveLifecycle } from '../src/app/runtime/features/cloud-workspace-live-lifecycle.js';
import { normalizeLoadedLegacyAppData } from '../src/app/runtime/kernel/app-data-normalization.js';
import { createRuntimeAppDataStore } from '../src/app/runtime/kernel/app-data-store.js';
import { evictInPlace, hydrateInPlace, isStub, refreezeStubs } from '../src/app/runtime/kernel/conversation-stub.js';
import { createWorkspaceStoreV2 } from '../src/app/runtime/kernel/workspace-store-v2.js';
import { createWorkspaceTabs } from '../src/app/runtime/kernel/workspace-tabs.js';
import { SERVICES, getService } from '../src/app/runtime/services.js';
import { mergeConversationVersions } from '../src/app/sync/cloud-sync-versioning.js';

// Two tabs of the app on one device keep one store. A save of one tab removed the chats the other had made (Allen, 2026-12-26: "why can there not be two tabs at the same time"). Here every tab has the real store
// and the real code that takes a change into the page; only the storage is in memory.

const quiet = { warn() {}, error() {}, info() {} };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let clock = Date.parse('2026-12-26T14:00:00Z');
const now = () => new Date(clock += 1000).toISOString();

function createStorage() {
  const values = new Map();
  return {
    values,
    getItem: async (key) => values.get(key) ?? null,
    readItems: async (keys) => keys.map((key) => values.get(key) ?? null),
    applyAtomic: async ({ puts = [], removes = [] }) => { for (const { key, value } of puts) values.set(key, value); for (const key of removes) values.delete(key); },
    getKeys: async () => [...values.keys()],
    removeItemsByPrefix: async (prefix) => { for (const key of [...values.keys()]) if (key.startsWith(prefix)) values.delete(key); }
  };
}

const chat = (id, words = 'hello') => ({ id, title: id, createdAt: now(), lastUpdatedAt: now(), messages: [{ id: `${id}-1`, role: 'user', parts: [{ text: words }] }] });

async function openTab(storage, { stubs = true } = {}) {
  const listeners = new Map();
  const window = { addEventListener: (name, listener) => listeners.set(name, listener) };
  const page = createRuntimeAppDataStore();
  const saves = [];
  const store = createWorkspaceStoreV2({ storage, username: 'ada', now, logger: quiet, stubs, mergeVersions: mergeConversationVersions, onSaved: (saved) => saves.push(saved) });
  const options = { defaultFolder: { id: 'root', name: 'root' }, defaultGenConfig: {}, normalizeCouncilConfig: (value) => value, normalizeConversationModel: (value) => value };
  let writing = null;
  createCloudWorkspaceLiveLifecycle({
    window, appDataStore: page, configAccess: { getConfig: () => ({}) }, getDefaultFolder: () => options.defaultFolder, getDefaultGenConfig: () => ({}), normalizeCouncilConfig: (value) => value,
    normalizeConversationModel: (value) => value, models: [], maxCouncilModels: 4, getCouncilTranslatorCandidates: () => [], getSingleTranslatorCandidates: () => [], applyUiTheme: () => {}, renderAll: () => {},
    renderSidebar: () => {}, renderChat: () => {}, busy: () => writing, schedule: () => 1, logger: quiet
  });
  getService(SERVICES.cloudRuntimeReady)();
  const loaded = stubs ? await store.loadStubs() : await store.load();
  store.pageLoaded(loaded);
  page.replaceAll(normalizeLoadedLegacyAppData({ rawData: loaded.workspace || { conversations: [], folders: [], astras: [], personalMemories: [] }, ...options }));
  if (stubs) refreezeStubs(page.getConversations());
  const find = (id) => page.getConversations().find((entry) => entry.id === id);
  const tab = {
    page, store, saves, find,
    ids: () => page.getConversations().map((entry) => entry.id),
    busy: (value) => { writing = value; },
    save: () => store.save(page.getSnapshot(), { ofPage: true }),
    /** What another tab stored comes into this page (as workspace-tabs.js does it). Resolves whether there was something. */
    async look() {
      const found = await store.changedElsewhere();
      if (found) listeners.get('astra:cloud-workspace-committed')({ detail: { workspace: found.workspace, tombstones: found.gone, taking: () => (held) => store.pageTook(found.versions, held) } });
      return Boolean(found);
    },
    async open(id) {
      const entry = find(id);
      const record = isStub(entry) ? (await store.readConversations([id])).found.get(id) : null;
      if (record) hydrateInPlace(entry, record);
      // (Another tab deleted it: the page says that it cannot be opened.)
      return isStub(entry) ? null : entry;
    },
    add: (entry) => page.replaceConversations([entry, ...page.getConversations()]),
    async write(id, words) { const entry = await tab.open(id); if (!entry) return false; entry.messages.push({ id: `${id}-${words}`, role: 'user', parts: [{ text: words }] }); entry.lastUpdatedAt = now(); return true; },
    rename: (id, title) => { const entry = find(id); entry.title = title; entry.lastUpdatedAt = now(); },
    remove: (id) => page.replaceConversations(page.getConversations().filter((entry) => entry.id !== id)),
    folders: () => page.getSnapshot().folders.filter((folder) => folder.id !== 'root').map((folder) => `${folder.id}:${folder.name}`),
    setFolders: (change) => page.replaceAll({ ...page.getSnapshot(), folders: change(page.getSnapshot().folders) })
  };
  return tab;
}

const stored = (storage) => { const meta = JSON.parse(storage.values.get('chatWS2:ada:meta')); return { order: meta.order, texts: (id) => JSON.parse(storage.values.get(`chatWS2:ada:conv:${id}`)).messages.map((message) => message.parts[0].text), of: (id) => JSON.parse(storage.values.get(`chatWS2:ada:conv:${id}`)) }; };

for (const stubs of [true, false]) {
  const kind = stubs ? 'with stubs' : 'with whole chats';

  test(`a chat made in one tab is not removed by a save of the other, and shows there (${kind})`, async () => {
    const storage = createStorage();
    const first = await openTab(storage, { stubs });
    first.add(chat('old'));
    await first.save();
    const second = await openTab(storage, { stubs });
    first.add(chat('A'));
    await first.save();
    second.add(chat('B'));
    const saved = await second.save();
    assert.deepEqual([saved.removed, saved.behind], [0, true]);
    assert.deepEqual([...stored(storage).order].sort(), ['A', 'B', 'old']);
    await first.write('A', 'more');
    await first.save();
    assert.deepEqual([...stored(storage).order].sort(), ['A', 'B', 'old']);
    assert.equal(await first.look(), true);
    assert.equal(await second.look(), true);
    assert.deepEqual([first.ids().sort(), second.ids().sort()], [['A', 'B', 'old'], ['A', 'B', 'old']]);
    assert.deepEqual([await first.look(), await second.look()], [false, false], 'nothing is left to take up');
    assert.equal((await second.open('A')).messages.length, 2);
  });

  test(`a chat deleted in one tab stays deleted; one that the other tab has gone on with comes back with it (${kind})`, async () => {
    const storage = createStorage();
    const first = await openTab(storage, { stubs });
    for (const id of ['x', 'y', 'z']) first.add(chat(id));
    await first.save();
    const second = await openTab(storage, { stubs });
    await second.open('x');
    await second.open('y');
    await second.save();
    await first.look();
    first.remove('x');
    first.remove('y');
    await first.save();
    await second.write('y', 'I go on');
    await second.save();
    assert.deepEqual([...stored(storage).order].sort(), ['y', 'z']);
    await second.look();
    assert.deepEqual(second.ids().sort(), ['y', 'z']);
    // What is deleted right after it came from the other tab is deleted too.
    first.add(chat('w'));
    await first.save();
    await second.look();
    second.remove('w');
    await second.save();
    assert.equal(stored(storage).order.includes('w'), false);
    await first.look();
    assert.equal(first.ids().includes('w'), false);
  });

  test(`a chat changed in one tab is not put back to what the other tab has; changed in both, the messages of both stay (${kind})`, async () => {
    const storage = createStorage();
    const first = await openTab(storage, { stubs });
    first.add(chat('c'));
    first.add(chat('d'));
    await first.save();
    const second = await openTab(storage, { stubs });
    await second.open('c');
    await first.write('c', 'two');
    first.rename('d', 'renamed');
    await first.save();
    second.add(chat('mine'));
    await second.save();
    assert.deepEqual(stored(storage).texts('c'), ['hello', 'two']);
    assert.equal(stored(storage).of('d').title, 'renamed');
    await second.look();
    assert.equal((await second.open('c')).messages.length, 2);
    assert.equal(second.find('d').title, 'renamed');
    // Both at once.
    await first.write('c', 'three');
    await first.write('c', 'four');
    await second.write('c', 'other');
    await first.save();
    await second.save();
    assert.deepEqual(stored(storage).texts('c'), ['hello', 'two', 'three', 'four', 'other']);
    await second.look();
    assert.deepEqual(second.find('c').messages.length, 5);
    // And after that an ordinary change goes in as always.
    second.rename('c', 'new name');
    await second.save();
    assert.equal(stored(storage).of('c').title, 'new name');
    assert.equal(stored(storage).texts('c').length, 5);
  });

  for (const opened of [false, true]) test(`a chat that is pinned and unpinned again is not pinned, though another tab or the sync changed it meanwhile (${kind}, ${opened ? 'open' : 'not opened'})`, async () => {
    const storage = createStorage();
    const first = await openTab(storage, { stubs });
    first.add({ ...chat('c'), pinned: false, archived: false });
    await first.save();
    const second = await openTab(storage, { stubs });
    if (opened) await second.open('c');
    first.rename('c', 'renamed there');
    await first.save();
    // (This page has not taken that up yet.)
    for (const pinned of [true, false, true, false]) {
      Object.assign(second.find('c'), { pinned, stateUpdatedAt: now() });
      await second.save();
      assert.deepEqual([Boolean(stored(storage).of('c').pinned), stored(storage).of('c').title], [pinned, 'renamed there']);
    }
    // Both changed the same to the same: that one is this page's as well, and is changed back from there.
    Object.assign(first.find('c'), { archived: true });
    await first.save();
    for (const archived of [true, false]) { Object.assign(second.find('c'), { archived, stateUpdatedAt: now() }); await second.save(); }
    assert.equal(Boolean(stored(storage).of('c').archived), false);
    await second.look();
    assert.deepEqual([second.find('c').title, Boolean(second.find('c').pinned), Boolean(second.find('c').archived)], ['renamed there', false, false]);
  });

  test(`folders of both tabs are kept; what one deleted or renamed is so in the other (${kind})`, async () => {
    const storage = createStorage();
    const first = await openTab(storage, { stubs });
    first.setFolders((folders) => [...folders, { id: 'f1', name: 'one' }, { id: 'f2', name: 'two' }, { id: 'f3', name: 'three' }]);
    first.add(chat('c'));
    await first.save();
    const second = await openTab(storage, { stubs });
    await second.save();
    await first.look();
    first.setFolders((folders) => [...folders.filter((folder) => folder.id !== 'f2'), { id: 'f4', name: 'four' }]);
    second.setFolders((folders) => [...folders.map((folder) => (folder.id === 'f1' ? { ...folder, name: 'uno' } : folder)), { id: 'f5', name: 'five' }]);
    await first.save();
    await second.save();
    await first.look();
    await second.look();
    await first.look();
    assert.deepEqual(first.folders().sort(), ['f1:uno', 'f3:three', 'f4:four', 'f5:five']);
    assert.deepEqual(second.folders().sort(), first.folders().sort());
  });
}

test('while an answer is written in a tab nothing is changed under it; it takes the rest up afterwards', async () => {
  const storage = createStorage();
  const first = await openTab(storage);
  first.add(chat('c'));
  await first.save();
  const second = await openTab(storage);
  second.busy(second.find('c'));
  first.add(chat('n'));
  await first.save();
  assert.equal(await second.look(), true);
  assert.deepEqual(second.ids(), ['c']);
  await second.save();
  assert.deepEqual(stored(storage).order, ['n', 'c'], 'and it is not removed meanwhile');
  second.busy(null);
  assert.equal(await second.look(), true, 'still to be taken up');
  assert.deepEqual(second.ids().sort(), ['c', 'n']);
});

test('a page that never said what it holds saves as before: its picture is the whole of it', async () => {
  const storage = createStorage();
  const store = createWorkspaceStoreV2({ storage, username: 'ada', now, logger: quiet });
  await store.save({ conversations: [chat('a'), chat('b')], folders: [] }, { ofPage: true });
  await store.save({ conversations: [chat('a')], folders: [] }, { ofPage: true });
  assert.deepEqual(stored(storage).order, ['a']);
  assert.equal(await store.changedElsewhere(), null);
});

// Thousands of steps in three tabs in any order: at the end all show the same, and nothing that nobody deleted is missing.
test('three tabs doing whatever comes to mind end with the same workspace, and lose nothing', async () => {
  let seed = 20261226;
  const random = (count) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * count); };
  for (let round = 0; round < 40; round += 1) {
    const storage = createStorage();
    const tabs = [await openTab(storage, { stubs: true }), await openTab(storage, { stubs: true }), await openTab(storage, { stubs: round % 2 === 0 })];
    const made = new Map(); // id -> the tabs that wrote in it, and what
    const deleted = new Set();
    let count = 0;
    for (let step = 0; step < 60; step += 1) {
      const at = random(3);
      const tab = tabs[at];
      const ids = tab.ids();
      const id = ids[random(ids.length || 1)];
      const what = random(10);
      if (what < 3 || !id) { count += 1; const made1 = `r${round}c${count}`; tab.add(chat(made1)); made.set(made1, { by: new Set([at]), words: ['hello'] }); }
      else if (what < 6) { const words = `w${step}`; if (await tab.write(id, words)) { made.get(id).by.add(at); made.get(id).words.push(words); } }
      else if (what === 6) tab.rename(id, `t${step}`);
      else if (what === 7) { tab.remove(id); deleted.add(id); }
      else if (what === 8) { const entry = tab.find(id); if (!isStub(entry) && await tab.store.isUnchanged(entry)) evictInPlace(entry); }
      if (random(10) < 7) await tab.save();
      if (random(10) < 4) await tabs[random(3)].look();
    }
    for (let pass = 0; pass < 4; pass += 1) for (const tab of tabs) { await tab.save(); await tab.look(); }
    const { order, texts } = stored(storage);
    for (const tab of tabs) {
      assert.equal(await tab.look(), false, `round ${round}: a tab still has something to take up`);
      assert.deepEqual(tab.ids().sort(), [...order].sort(), `round ${round}: a tab shows something else than what is stored`);
    }
    for (const [id, { by, words }] of made) {
      if (deleted.has(id)) continue;
      assert.ok(order.includes(id), `round ${round}: ${id} is lost`);
      if (by.size === 1) assert.deepEqual(texts(id), words, `round ${round}: messages of ${id} are lost`);
    }
    assert.deepEqual((await tabs[0].store.checkIntegrity()).state, 'ok');
  }
});

test('the tabs tell each other of a save; one that is not seen looks when it is, and one that is behind looks by itself', async () => {
  const channels = [];
  const makeChannel = () => { const mine = { listeners: [], addEventListener: (_type, listen) => mine.listeners.push(listen), postMessage: (data) => channels.filter((other) => other !== mine).forEach((other) => other.listeners.forEach((listen) => listen({ data }))), close() {} }; channels.push(mine); return mine; };
  const open = (username, found) => {
    const window = new Window({ url: 'https://noureon.test/' });
    let hidden = false;
    Object.defineProperty(window.document, 'hidden', { get: () => hidden });
    const seen = [];
    let took = 0;
    window.addEventListener('astra:cloud-workspace-committed', (event) => { seen.push(event.detail); event.detail.taking()(); });
    const store = { looks: 0, changedElsewhere: async () => { store.looks += 1; return took ? null : found; }, pageTook: () => { took += 1; } };
    const tabs = createWorkspaceTabs({ window, username, store: () => store, exclusive: (operation) => operation(), channel: makeChannel(), logger: quiet });
    return { tabs, store, seen, hide: (value) => { hidden = value; window.document.dispatchEvent(new window.Event('visibilitychange')); } };
  };
  const found = { workspace: { conversations: [] }, gone: { conversationIds: ['x'] }, versions: {} };
  const one = open('ada', found);
  const two = open('ada', found);
  const other = open('bob', found);
  two.hide(true);
  one.tabs.saved({ wrote: true, behind: false });
  await pause(180);
  assert.deepEqual([one.store.looks, two.store.looks, other.store.looks], [0, 0, 0]);
  two.hide(false);
  await pause(180);
  assert.equal(two.store.looks, 1);
  assert.deepEqual(two.seen[0].tombstones, { conversationIds: ['x'] });
  one.tabs.saved({ wrote: false, behind: true });
  await pause(180);
  assert.equal(one.store.looks, 1);
  for (const { tabs } of [one, two, other]) tabs.stop();
});
