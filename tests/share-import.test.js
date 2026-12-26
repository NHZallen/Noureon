import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import en from '../src/data/i18n/en.js';
import { importSharedConversation, snapshotFileBytes } from '../src/app/runtime/share/share-import.js';
import { startShares } from '../src/app/runtime/share/start-shares.js';
import { announceUser } from '../src/app/runtime/features/user-ready.js';
import { SERVICES, provideService } from '../src/app/runtime/services.js';

const CODE = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6';
const SHARE_ID = '44444444-4444-4444-8444-444444444444';
const HASH = 'c'.repeat(64);
const defaults = { model: 'm1', provider: 'p1', genConfig: { temperature: 1 }, council: { enabled: false } };
const png = Buffer.from('png-bytes');
const fetchImpl = async () => ({ ok: true, arrayBuffer: async () => png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) });
const marker = (size = 100) => ({ __astraSharedAsset: { path: `${SHARE_ID}/${HASH}`, mimeType: 'image/png', encoding: 'base64', size } });
const share = (extra = {}) => ({ mode: 'continue', ownerName: 'Ada', title: 'Trip', snapshot: { v: 1, title: 'Trip', messages: [
  { role: 'user', createdAt: '2026-10-30T00:00:00Z', parts: [{ text: 'Look' }, { inlineData: { mimeType: 'image/png', name: 'a.png', data: marker() } }] },
  { role: 'model', createdAt: '2026-10-30T00:00:01Z', parts: [{ text: 'Nice' }, { generatedImage: { id: 'g', mediaType: 'image/png', cloudAsset: { __astraSharedAsset: { path: `${SHARE_ID}/${HASH}`, mimeType: 'image/png', encoding: 'blob', size: 50 } } } }] }
] }, ...extra });
const run = (overrides = {}) => importSharedConversation({ code: CODE, read: async () => share(), fetchImpl, baseUrl: 'https://x.supabase.co', defaults, uuid: (() => { let n = 0; return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; })(), now: () => '2026-10-31T00:00:00.000Z', ...overrides });

test('the sizes of the files in a snapshot add up', () => {
  assert.equal(snapshotFileBytes(share().snapshot.messages), 150);
});

test('a share becomes a conversation with the files attached and the mark that it came from a share', async () => {
  const result = await run();
  assert.equal(result.ok, true);
  const conversation = result.conversation;
  assert.equal(conversation.title, 'Trip');
  assert.deepEqual(conversation.sharedFrom, { at: '2026-10-31T00:00:00.000Z', name: 'Ada' });
  assert.equal(conversation.isTemporary, false);
  assert.equal(conversation.model, 'm1');
  assert.equal(conversation.messages.length, 2);
  assert.equal(conversation.messages[0].parts[1].inlineData.data, png.toString('base64'));
  assert.equal(conversation.messages[1].parts[1].inlineData.data, png.toString('base64'), 'a picture a model drew is attached as a picture');
  assert.equal(conversation.messages[1].parts[1].generatedImage, undefined);
  assert.equal(result.missing, 0);
  assert.notEqual(conversation.id, SHARE_ID);
});

test('a share that is only to be read is made too (to be looked at); a share that is gone and a failing read are not', async () => {
  assert.equal((await run({ read: async () => share({ mode: 'view' }) })).ok, true);
  assert.deepEqual(await run({ read: async () => null }), { ok: false, code: 'gone' });
  assert.deepEqual(await run({ read: async () => { throw new Error('x'); } }), { ok: false, code: 'failed' });
});

test('the app takes the code that was left, once the account and the first chat are there, and shows the share without saving it', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  try {
    const conversations = [];
    const saved = []; const opened = []; const notes = [];
    const storage = new Map([['noureon:pending-share', JSON.stringify({ code: CODE, at: Date.now() })]]);
    document.body.innerHTML = '<div id="app-container" class="visible"><div id="chat-workspace"><h2 id="header-title"></h2><div id="header-actions"></div><div id="message-list"></div><div id="input-bar-container"></div></div></div><div data-startup-skeleton></div>';
    announceUser(document, { supabaseUserId: 'u1', username: 'ada' });
    const supabase = { rpc: async (name) => (name === 'get_shared_conversation' ? { data: share(), error: null } : { data: [], error: null }) };
    window.fetch = fetchImpl;
    const shares = startShares({
      document, window,
      configAccess: { getUiLanguage: () => 'en', getConfig: () => ({ defaultModel: 'x' }) },
      dataStore: { getConversations: () => conversations }, i18n: { en },
      saveAppData: async (options) => { saved.push(options ?? null); }, showNotification: (message, kind) => notes.push([message, kind]),
      showCustomConfirm: async () => true, renderSidebar: () => {}, openConversation: (id) => opened.push(id),
      client: { list: async () => ({ ok: true, items: [] }) }, supabase, quota: async () => ({ usedBytes: 0, quotaBytes: 500 * 1024 * 1024 }),
      storage: { getItem: (key) => storage.get(key) ?? null, removeItem: (key) => storage.delete(key), setItem: (key, value) => storage.set(key, value) }
    });
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(opened.length, 0, 'the loading screen is still up: the first chat of the page is not there yet');
    assert.equal(storage.has('noureon:pending-share'), true);
    document.querySelector('[data-startup-skeleton]').remove();
    for (let index = 0; index < 100 && !document.querySelector('.sv-head'); index += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(storage.has('noureon:pending-share'), false, 'the code is taken once');
    assert.equal(conversations.length, 1);
    assert.deepEqual(opened, [conversations[0].id]);
    assert.equal(conversations[0].retentionMode, 'ephemeral', 'looked at, not kept');
    assert.deepEqual(saved, []);
    assert.deepEqual(notes, []);
    assert.equal(await shares.promote(conversations[0]), true);
    assert.equal(conversations[0].retentionMode, undefined);
    assert.equal(conversations[0].sharedFrom.name, 'Ada');
    assert.equal(saved.length, 1);
  } finally {
    announceUser(document, null);
    await window.happyDOM.abort();
  }
});

test('deleting a conversation never waits for the lookup of its shares: with the list not read yet it goes on at once, with the list known the person is asked', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const make = (extra) => startShares({
    document: window.document, window, configAccess: { getUiLanguage: () => 'en', getConfig: () => ({}) }, dataStore: { getConversations: () => [] }, i18n: { en },
    saveAppData: async () => {}, showNotification: () => {}, renderSidebar: () => {}, storage: { getItem: () => null, removeItem() {}, setItem() {} }, ...extra
  });
  try {
    provideService(SERVICES.cloudSync, { getStatus: () => ({ enabled: true }), flush: async () => {} });
    let asked = 0;
    const hanging = make({ client: { list: () => new Promise(() => {}) }, showCustomConfirm: async () => { asked += 1; return false; } });
    const started = Date.now();
    assert.equal(await hanging.confirmDelete(['c1']), true, 'a list that has not come does not hold the delete');
    assert.ok(Date.now() - started < 100);
    assert.equal(asked, 0);
    const broken = make({ client: { list: async () => { throw new Error('down'); } }, showCustomConfirm: async () => { throw new Error('asked'); } });
    assert.equal(await broken.confirmDelete(['c1']), true);
    const known = make({ client: { list: async () => ({ ok: true, items: [{ id: 'a', conversationId: 'c1', code: 'x', mode: 'view', title: 'T', deleted: false }] }) }, showCustomConfirm: async () => false });
    await known.reload();
    assert.equal(await known.confirmDelete(['c1']), false, 'the person said no');
    assert.equal(await known.confirmDelete(['other']), true);
  } finally {
    provideService(SERVICES.cloudSync, null);
    await window.happyDOM.abort();
  }
});

test('a research that was not finished when shared is not copied (nobody runs it here), its finished report is', async () => {
  const done = { title: 'R', topic: 'r', text: '# R', phase: 'done', sources: [], stats: {} };
  const result = await run({ read: async () => ({ mode: 'continue', ownerName: 'Ada', title: 'T', snapshot: { v: 1, title: 'T', messages: [
    { role: 'user', parts: [{ text: 'research' }] },
    { role: 'model', parts: [{ researchPlan: { title: 'P', phase: 'researching', items: [] } }] },
    { role: 'model', parts: [{ researchReport: done }] }
  ] } }) });
  assert.equal(result.ok, true);
  assert.equal(result.conversation.messages.length, 2);
  assert.equal(result.conversation.messages[1].parts[0].researchReport.title, 'R');
});

test('what was set in the interactive panels comes into the copy, nothing else of what a message keeps', async () => {
  const uiState = { v: 1, at: 5, panels: [{ code: 'x', words: 'People: 3', at: 5 }] };
  const result = await run({ read: async () => ({ mode: 'continue', ownerName: 'Ada', title: 'T', snapshot: { v: 1, title: 'T', messages: [{ role: 'user', parts: [{ text: 'a' }] }, { role: 'model', parts: [{ text: 'b' }], metadata: { uiState, memoryUsed: ['x'] } }] } }) });
  assert.deepEqual(result.conversation.messages.map((message) => message.metadata), [undefined, { uiState }]);
});
