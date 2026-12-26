import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { createSharedViews } from '../src/app/runtime/share/shared-view.js';

const CODE = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6';
const HASH = 'c'.repeat(64);
const share = (extra = {}) => ({ mode: 'continue', ownerName: 'Ada', title: 'Trip', updatedAt: '2026-10-31T00:00:00Z', snapshot: { v: 1, title: 'Trip', messages: [
  { role: 'user', parts: [{ text: 'Look' }, { inlineData: { mimeType: 'image/png', name: 'a.png', data: { __astraSharedAsset: { path: `44444444-4444-4444-8444-444444444444/${HASH}`, mimeType: 'image/png', encoding: 'base64', size: 100 } } } }] },
  { role: 'model', parts: [{ text: 'Nice' }] }
] }, ...extra });

const setup = async ({ data = share(), error = null, mine = [], conversations = [], quota = async () => ({ usedBytes: 0, quotaBytes: 1000 }) } = {}) => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  document.body.innerHTML = '<div id="chat-workspace"><h2 id="header-title"></h2><div id="header-actions"></div><div id="message-list"></div><div id="input-bar-container"></div></div>';
  const calls = { opened: [], saved: 0, notes: [], sidebar: 0, rpc: [] };
  const views = createSharedViews({
    document, window, dataStore: { getConversations: () => conversations }, saveAppData: async () => { calls.saved += 1; }, showNotification: (message, kind) => calls.notes.push([message, kind]),
    renderSidebar: () => { calls.sidebar += 1; }, openConversation: async (id) => { calls.opened.push(id); }, getLanguage: () => 'en', getTexts: (key) => key,
    defaults: () => ({ model: 'm1', provider: 'p1', genConfig: {}, council: { enabled: false } }),
    database: { rpc: async (name, args) => { calls.rpc.push([name, args]); return { data, error }; } }, listMine: async () => mine, quota,
    fetchImpl: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }), baseUrl: 'https://x.supabase.co', now: () => '2026-11-01T00:00:00.000Z'
  });
  return { window, document, views, calls, conversations, done: () => window.happyDOM.abort() };
};

test('a share is shown in the app as a chat that is not kept: who shared it over the messages, and the box says it will be saved', async () => {
  const page = await setup();
  try {
    assert.equal((await page.views.open(CODE)).ok, true);
    const [conversation] = page.conversations;
    assert.deepEqual(page.calls.opened, [conversation.id]);
    assert.equal(conversation.retentionMode, 'ephemeral');
    assert.equal(conversation.isTemporary, true);
    assert.equal(conversation.memoryAccessEnabled, false);
    assert.equal(conversation.sharedFrom, undefined, 'it is not the reader\'s yet');
    assert.equal(conversation.sharedView.mode, 'continue');
    assert.match(conversation.sharedView.hint, /\S/);
    assert.equal(page.document.querySelector('.sv-title').textContent, 'Trip');
    assert.match(page.document.querySelector('.sv-meta').textContent, /Ada/);
    assert.ok(page.document.querySelector('#header-actions .sm-more'));
    assert.ok(page.document.querySelector('#chat-workspace.is-shared-view'));
    assert.equal(page.document.querySelector('.sv-readonly'), null);
    assert.equal(page.calls.saved, 0);
  } finally { await page.done(); }
});

test('the first message makes it the reader\'s own: kept, marked as from a share, nothing of it learned, and the page as for any chat', async () => {
  const page = await setup();
  try {
    await page.views.open(CODE);
    const [conversation] = page.conversations;
    const twice = [page.views.promote(conversation), page.views.promote(conversation)];
    assert.deepEqual(await Promise.all(twice), [true, false], 'send pressed twice goes once');
    assert.equal(conversation.retentionMode, undefined);
    assert.equal(conversation.memoryAccessEnabled, undefined);
    assert.equal(conversation.sharedView, undefined);
    assert.equal(conversation.isTemporary, false);
    assert.deepEqual(conversation.sharedFrom, { at: '2026-11-01T00:00:00.000Z', name: 'Ada' });
    assert.equal(conversation.memoryCaptureStartIndex, 2);
    assert.equal(conversation.messages[0].parts.length, 2, 'the picture is kept');
    assert.equal(page.calls.saved, 1);
    assert.equal(page.calls.sidebar, 1);
    assert.equal(page.document.querySelector('.sv-head'), null);
    assert.equal(page.document.querySelector('.sm-more'), null);
    assert.equal(page.document.querySelector('.is-shared-view'), null);
    assert.equal(await page.views.promote(conversation), true, 'an ordinary chat is left alone');
    assert.equal(page.calls.saved, 1);
  } finally { await page.done(); }
});

test('when the reader\'s cloud has no room for the files, the words are kept and the reader is told', async () => {
  const page = await setup({ quota: async () => ({ usedBytes: 950, quotaBytes: 1000 }) });
  try {
    await page.views.open(CODE);
    const [conversation] = page.conversations;
    assert.equal(await page.views.promote(conversation), true);
    assert.deepEqual(conversation.messages.map((message) => message.parts), [[{ text: 'Look' }], [{ text: 'Nice' }]]);
    assert.deepEqual(page.calls.notes, [['csImportTextOnly', 'error']]);
  } finally { await page.done(); }
});

test('a share that is only to be read has no box, and nothing can be sent in it', async () => {
  const page = await setup({ data: share({ mode: 'view' }) });
  try {
    await page.views.open(CODE);
    const [conversation] = page.conversations;
    assert.ok(page.document.querySelector('#chat-workspace.is-shared-readonly'));
    assert.match(page.document.querySelector('#input-bar-container .sv-readonly').textContent, /\S/);
    assert.equal(await page.views.promote(conversation), false);
    assert.equal(conversation.retentionMode, 'ephemeral');
    assert.equal(page.calls.saved, 0);
    assert.equal(page.calls.notes.length, 1);
  } finally { await page.done(); }
});

test('going to another chat takes away what was added', async () => {
  const page = await setup();
  try {
    await page.views.open(CODE);
    page.document.dispatchEvent(new page.window.Event('noureon:chat-changed'));
    assert.equal(page.document.querySelector('.sv-head'), null);
    assert.equal(page.document.querySelector('.sm-more'), null);
    assert.equal(page.document.querySelector('.is-shared-view'), null);
  } finally { await page.done(); }
});

test('the sharer opening their own link gets their own conversation', async () => {
  const conversations = [{ id: 'c1', messages: [] }];
  const page = await setup({ mine: [{ code: CODE, conversationId: 'c1' }], conversations });
  try {
    assert.deepEqual(await page.views.open(CODE), { ok: true, own: true });
    assert.deepEqual(page.calls.opened, ['c1']);
    assert.equal(conversations.length, 1);
    assert.deepEqual(page.calls.rpc, []);
  } finally { await page.done(); }
});

test('a link that is gone, paused or cannot be read is told, and nothing is added', async () => {
  for (const [setting, words] of [[{ data: null }, /./], [{ data: { status: 'suspended' } }, /review/i], [{ data: null, error: { message: 'x' } }, /./]]) {
    const page = await setup(setting);
    try {
      assert.deepEqual(await page.views.open(CODE), { ok: false });
      assert.equal(page.calls.notes.length, 1);
      assert.match(page.calls.notes[0][0], words);
      assert.equal(page.conversations.length, 0);
    } finally { await page.done(); }
  }
});
