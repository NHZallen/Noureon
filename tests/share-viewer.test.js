import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { handShareToApp, isShareRoute, shareCodeOf } from '../src/app/share-page/share-route.js';
import { hydrateSharedSnapshot, sharedAssetUrl } from '../src/app/share-page/share-assets.js';
import { SHARE_PAGE_TEXTS } from '../src/app/share-page/share-texts.js';
import { initializeSharePage, markPageAsPrivate } from '../src/app/share-page/share-page.js';

const CODE = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6';
const SHARE_ID = '33333333-3333-4333-8333-333333333333';
const HASH = 'a'.repeat(64);
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

test('only /s/<code> opens the viewer, and a code that cannot be one is not read', () => {
  assert.equal(isShareRoute(`/s/${CODE}`), true);
  assert.equal(isShareRoute(`/s/${CODE}/`), true);
  assert.equal(isShareRoute('/s'), false);
  assert.equal(isShareRoute('/settings'), false);
  assert.equal(shareCodeOf(`/s/${CODE}`), CODE);
  assert.equal(shareCodeOf('/s/short'), '');
  assert.equal(shareCodeOf('/s/has space or ../dots'), '');
});

test('the address of a file is made only from a path that names a share and a hash', () => {
  assert.equal(sharedAssetUrl('https://x.supabase.co/', `${SHARE_ID}/${HASH}`), `https://x.supabase.co/storage/v1/object/public/shared-assets/${SHARE_ID}/${HASH}`);
  assert.equal(sharedAssetUrl('https://x.supabase.co', '../secret'), '');
  assert.equal(sharedAssetUrl('https://x.supabase.co', `${SHARE_ID}/..%2f${HASH}`), '');
});

test('the files come back into the parts, a picture keeps only its address, and a missing file is counted', async () => {
  const bytes = Buffer.from('hello');
  const requested = [];
  const fetchImpl = async (url) => { requested.push(url); return url.endsWith(HASH) ? { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) } : { ok: false }; };
  const snapshot = { messages: [{ role: 'user', parts: [
    { inlineData: { mimeType: 'text/plain', name: 'a.txt', data: { __astraSharedAsset: { path: `${SHARE_ID}/${HASH}`, mimeType: 'text/plain', encoding: 'base64' } } } },
    { inlineData: { mimeType: 'image/png', data: { __astraSharedAsset: { path: `${SHARE_ID}/${'b'.repeat(64)}`, mimeType: 'image/png', encoding: 'data-url' } } } },
    { inlineData: { mimeType: 'image/png', data: { __astraSharedAsset: { missing: true } } } },
    { generatedImage: { id: 'g', cloudAsset: { __astraSharedAsset: { path: `${SHARE_ID}/${HASH}`, mimeType: 'image/png', encoding: 'blob' } } } },
    { text: 'hi' }
  ] }] };
  const { snapshot: out, missing } = await hydrateSharedSnapshot(snapshot, { baseUrl: 'https://x.supabase.co', fetchImpl });
  const parts = out.messages[0].parts;
  assert.equal(parts[0].inlineData.data, bytes.toString('base64'));
  assert.equal(parts[1].inlineData.data, '');
  assert.equal(parts[2].inlineData.data, '');
  assert.equal(missing, 2);
  assert.equal(parts[3].generatedImage.cloudAsset.url, `https://x.supabase.co/storage/v1/object/public/shared-assets/${SHARE_ID}/${HASH}`);
  assert.equal(parts[4].text, 'hi');
  assert.equal(requested.some((url) => url.includes('/b'.repeat(1))), true);
  assert.equal(requested.length, 2, 'a picture a model drew is not downloaded');
});

test('the page tells search engines to keep away and sends no referrer', async () => {
  const window = new Window({ url: `https://noureon.test/s/${CODE}` });
  try {
    window.document.head.innerHTML = '<link rel="canonical" href="https://noureon.com/"><meta property="og:url" content="https://noureon.com/">';
    markPageAsPrivate(window.document);
    assert.equal(window.document.querySelector('meta[name="robots"]').content, 'noindex, nofollow, noarchive');
    assert.equal(window.document.querySelector('meta[name="referrer"]').content, 'no-referrer');
    assert.equal(window.document.querySelector('link[rel="canonical"]'), null);
    markPageAsPrivate(window.document);
    assert.equal(window.document.querySelectorAll('meta[name="robots"]').length, 1);
  } finally { await window.happyDOM.abort(); }
});

test('every language of the viewer has the same words', () => {
  const keys = Object.keys(SHARE_PAGE_TEXTS.en).sort();
  for (const [language, table] of Object.entries(SHARE_PAGE_TEXTS)) assert.deepEqual(Object.keys(table).sort(), keys, language);
});

const open = async (path, { rpc, localStorage } = {}) => {
  const window = new Window({ url: `https://noureon.test${path}` });
  window.document.body.innerHTML = '<div id="app"></div>';
  window.document.head.innerHTML = '<title>x</title>';
  if (localStorage) Object.defineProperty(window, 'localStorage', { value: localStorage });
  const supabase = { rpc: async (name, args) => rpc(name, args) };
  const result = await initializeSharePage({ window, document: window.document, supabase, fetchImpl: async () => ({ ok: false }), baseUrl: 'https://x.supabase.co', renderMarkdown: (text) => `<p>${text.replace(/</g, '&lt;')}</p>` });
  return { window, result };
};

const pick = (window, id) => {
  window.document.querySelector('.sm-more').click();
  return window.document.querySelector(`.sm-item[data-item="${id}"]`);
};

test('a share that exists is drawn like a chat: the logo, the title, who shared it, the messages, and the report behind the dots', async () => {
  const calls = [];
  const { window } = await open(`/s/${CODE}`, { rpc: async (name, args) => {
    calls.push([name, args]);
    if (name === 'report_shared_conversation') return { data: true, error: null };
    return { data: { title: 'Trip <plan>', mode: 'view', ownerName: 'Ada', createdAt: '2026-10-30T00:00:00Z', updatedAt: '2026-10-31T00:00:00Z', snapshot: { v: 1, title: 'Trip <plan>', modelName: 'Some Model', messages: [{ role: 'user', parts: [{ text: 'Where?' }] }, { role: 'model', parts: [{ text: 'Lisbon <b>' }] }] } }, error: null };
  } });
  try {
    const { document } = window;
    assert.deepEqual(calls[0], ['get_shared_conversation', { p_code: CODE }]);
    assert.equal(document.querySelector('.sp-header .sp-mark').getAttribute('src'), '/icon-192.png');
    assert.equal(document.querySelector('.sp-header .sp-name').textContent, 'Noureon');
    assert.equal(document.querySelector('.sp-header .sp-title').textContent, 'Trip <plan>');
    assert.equal(document.querySelector('.sp-title b'), null);
    assert.match(document.querySelector('.sp-meta').textContent, /Ada/);
    assert.equal(document.querySelectorAll('#sp-messages .user-message, #sp-messages .model-message').length, 2);
    assert.equal(document.querySelector('.sp-continue'), null, 'a read only share cannot be continued');
    assert.match(document.querySelector('.sp-readonly').textContent, /\S/);
    assert.equal(document.querySelector('meta[name="robots"]').content.startsWith('noindex'), true);
    pick(window, 'report').click();
    document.querySelector('.sm-report textarea').value = 'spam';
    document.querySelector('.sm-report').dispatchEvent(new window.Event('submit', { cancelable: true }));
    await tick();
    assert.deepEqual(calls[1], ['report_shared_conversation', { p_code: CODE, p_reason: 'spam' }]);
    assert.match(document.querySelector('.sm-report-note').textContent, /\S/);
  } finally { await window.happyDOM.abort(); }
});

test('a share that can be continued has the box to go on, which leaves the code for the app and goes to sign in', async () => {
  const stored = {};
  const { window } = await open(`/s/${CODE}`, {
    localStorage: { setItem: (key, value) => { stored[key] = value; }, getItem: () => null, removeItem: () => {} },
    rpc: async () => ({ data: { title: 'T', mode: 'continue', ownerName: '', createdAt: '2026-10-30T00:00:00Z', updatedAt: '2026-10-30T00:00:00Z', snapshot: { v: 1, title: 'T', messages: [{ role: 'user', parts: [{ text: 'q' }] }] } }, error: null })
  });
  try {
    const button = window.document.querySelector('.sp-bar .sp-continue');
    assert.ok(button);
    assert.equal(window.document.querySelector('.sp-meta').textContent.includes('Ada'), false);
    let went = '';
    window.location.assign = (to) => { went = to; };
    button.click();
    assert.equal(JSON.parse(stored['noureon:pending-share']).code, CODE);
    assert.equal(went, '/#login-section');
  } finally { await window.happyDOM.abort(); }
});

test('someone signed in to a cloud account is handed to the app with the code; everyone else reads the page', async () => {
  const run = async ({ path = `/s/${CODE}`, mode = 'cloud', fails = false } = {}) => {
    const stored = {};
    const replaced = [];
    const url = new URL(`https://noureon.test${path}`);
    const window = { location: { pathname: url.pathname, search: url.search }, localStorage: { setItem: (key, value) => { stored[key] = value; } }, history: { replaceState: (...args) => replaced.push(args[2]) } };
    const handed = await handShareToApp(window, { resolveIdentity: async () => { if (fails) throw new Error('x'); return { mode }; }, now: () => 5 });
    return { handed, stored, replaced };
  };
  const signedIn = await run();
  assert.equal(signedIn.handed, true);
  assert.deepEqual(JSON.parse(signedIn.stored['noureon:pending-share']), { code: CODE, at: 5 });
  assert.deepEqual(signedIn.replaced, ['/']);
  assert.equal((await run({ mode: 'cloud-pending' })).handed, true);
  for (const other of [{ mode: 'anonymous' }, { mode: 'local' }, { mode: 'auth-required' }, { fails: true }, { path: '/s/nope' }, { path: `/s/${CODE}?review=1` }]) {
    const result = await run(other);
    assert.equal(result.handed, false, JSON.stringify(other));
    assert.deepEqual(result.stored, {});
    assert.deepEqual(result.replaced, []);
  }
});

test('a share that is gone, a code that cannot be one, and a failing database each say so', async () => {
  const gone = await open(`/s/${CODE}`, { rpc: async () => ({ data: null, error: null }) });
  const wrong = await open('/s/nope', { rpc: async () => { throw new Error('not asked'); } });
  const broken = await open(`/s/${CODE}`, { rpc: async () => ({ data: null, error: { message: 'x' } }) });
  try {
    assert.ok(gone.window.document.querySelector('.sp-notice'));
    assert.equal(gone.window.document.querySelector('.sp-messages'), null);
    assert.ok(wrong.window.document.querySelector('.sp-notice'));
    assert.ok(broken.window.document.querySelector('.sp-notice .sp-btn'), 'a failure offers to try again');
    assert.equal(gone.window.document.querySelector('.sm-more'), null, 'nothing to report when there is no conversation');
  } finally { for (const { window } of [gone, wrong, broken]) await window.happyDOM.abort(); }
});

test('?review=1 reads a share through the administrator function, and falls back to the ordinary read for anyone else', async () => {
  const snapshot = { v: 1, title: 'T', messages: [{ role: 'user', parts: [{ text: 'q' }] }] };
  const calls = [];
  const admin = await open(`/s/${CODE}?review=1`, { rpc: async (name) => { calls.push(name); return name === 'admin_get_shared_conversation' ? { data: { title: 'T', mode: 'view', status: 'suspended', createdAt: '2026-10-30T00:00:00Z', updatedAt: '2026-10-30T00:00:00Z', snapshot }, error: null } : { data: null, error: null }; } });
  try {
    assert.deepEqual(calls, ['admin_get_shared_conversation']);
    assert.match(admin.window.document.querySelector('.sp-banner').textContent, /paused|已暫停/);
    assert.ok(admin.window.document.querySelector('#sp-messages'));
  } finally { await admin.window.happyDOM.abort(); }
  const otherCalls = [];
  const other = await open(`/s/${CODE}?review=1`, { rpc: async (name) => { otherCalls.push(name); return name === 'admin_get_shared_conversation' ? { data: null, error: { message: 'Not allowed' } } : { data: null, error: null }; } });
  try {
    assert.deepEqual(otherCalls, ['admin_get_shared_conversation', 'get_shared_conversation']);
    assert.equal(other.window.document.querySelector('.sp-banner'), null);
    assert.ok(other.window.document.querySelector('.sp-notice'), 'a paused share is not there for anyone else');
  } finally { await other.window.happyDOM.abort(); }
  const plain = await open(`/s/${CODE}`, { rpc: async (name) => { assert.equal(name, 'get_shared_conversation', 'no review without ?review=1'); return { data: null, error: null }; } });
  await plain.window.happyDOM.abort();
});

test('the database client answers with something that can be waited for but has no catch: the review read still works', async () => {
  const snapshot = { v: 1, title: 'T', messages: [{ role: 'user', parts: [{ text: 'q' }] }] };
  const window = new Window({ url: `https://noureon.test/s/${CODE}?review=1` });
  window.document.body.innerHTML = '<div id="app"></div>';
  const thenable = (value) => ({ then: (resolve, reject) => Promise.resolve(value).then(resolve, reject) });
  const supabase = { rpc: (name) => thenable(name === 'admin_get_shared_conversation' ? { data: { title: 'T', mode: 'view', status: 'suspended', createdAt: '2026-10-30T00:00:00Z', updatedAt: '2026-10-30T00:00:00Z', snapshot }, error: null } : { data: null, error: null }) };
  try {
    await initializeSharePage({ window, document: window.document, supabase, fetchImpl: async () => ({ ok: false }), baseUrl: 'https://x.supabase.co', renderMarkdown: (text) => `<p>${text}</p>` });
    assert.ok(window.document.querySelector('#sp-messages'), 'the share is drawn');
    assert.equal(window.document.querySelector('.sp-notice'), null);
  } finally { await window.happyDOM.abort(); }
});

test('a paused link says the conversation is under review, and the review view says why it failed', async () => {
  const paused = await open(`/s/${CODE}`, { rpc: async () => ({ data: { status: 'suspended' }, error: null }) });
  try {
    assert.ok(paused.window.document.querySelector('.sp-notice'));
    assert.match(paused.window.document.querySelector('.sp-notice h2').textContent, /under review|審查中/);
    assert.equal(paused.window.document.querySelector('.sp-messages'), null);
  } finally { await paused.window.happyDOM.abort(); }
  const failed = await open(`/s/${CODE}?review=1`, { rpc: async (name) => (name === 'admin_get_shared_conversation' ? { data: null, error: { message: 'boom: something' } } : { data: null, error: null }) });
  try {
    assert.match(failed.window.document.querySelector('.sp-notice').textContent, /boom: something/);
    assert.ok(failed.window.document.querySelector('.sp-notice .sp-btn'), 'it can be tried again');
  } finally { await failed.window.happyDOM.abort(); }
});

test('a share taken down after review says so', async () => {
  const removed = await open(`/s/${CODE}`, { rpc: async () => ({ data: { status: 'removed' }, error: null }) });
  try {
    assert.match(removed.window.document.querySelector('.sp-notice h2').textContent, /taken down|下架/);
    assert.equal(removed.window.document.querySelector('.sp-messages'), null);
  } finally { await removed.window.happyDOM.abort(); }
});

const REPORT = { title: 'Heat pumps', topic: 'heat pumps', text: '# Heat pumps\n\nThey move heat [1].', finishedAt: 1, stats: { ms: 1000, searches: 2, citations: 1 }, sources: [{ n: 1, url: 'https://example.org/a', title: 'A', site: 'example.org', snippet: '' }], toc: [], activity: [], items: [], phase: 'done' };

test('a deep research report is drawn as a card that can be read, copied and exported but not added to a project; an unfinished research only says so', async () => {
  const { window } = await open(`/s/${CODE}`, { rpc: async () => ({ data: { title: 'T', mode: 'view', ownerName: 'Ada', createdAt: '2026-10-30T00:00:00Z', updatedAt: '2026-10-31T00:00:00Z', snapshot: { v: 1, title: 'T', modelName: 'M', messages: [
    { role: 'user', parts: [{ text: 'Research heat pumps' }] },
    { role: 'model', parts: [{ researchReport: REPORT }] },
    { role: 'model', parts: [{ researchPlan: { title: 'Plan', topic: 'x', items: [{ id: 'a', text: 'Item one', state: 'active' }], phase: 'researching', stats: {}, clock: 1 } }] }
  ] } }, error: null }) });
  try {
    const { document } = window;
    for (let index = 0; index < 20 && document.querySelectorAll('.rc').length < 2; index += 1) await tick();
    const cards = [...document.querySelectorAll('#sp-messages .research-card-host')];
    assert.equal(cards.length, 2, 'both research messages are drawn');
    assert.match(cards[0].textContent, /Heat pumps/);
    assert.equal(cards[0].querySelector('.rc-chip[data-act="expand"]') !== null, true);
    cards[0].querySelector('[data-act="download-menu"]').click();
    const items = [...cards[0].querySelectorAll('.rc-menu [data-act]')].map((node) => node.dataset.act);
    assert.deepEqual(items, ['copy', 'export-md', 'export-docx', 'export-pdf']);
    assert.equal(cards[1].querySelector('[data-act="start"], [data-act="stop"], [data-act="pause"]'), null, 'a plan has no controls here');
    assert.match(cards[1].querySelector('.rc-status-end')?.textContent || '', /\S/, 'it says the research was not finished');
    assert.equal(cards[1].querySelector('.rc-bullet-active'), null);
  } finally { await window.happyDOM.abort(); }
});

test('the messages are drawn with the markup of the app, each with its place, and the buttons of the author are only in the markup (the style hides them)', async () => {
  const { window } = await open(`/s/${CODE}`, { rpc: async () => ({ data: { title: 'T', mode: 'view', ownerName: 'Ada', createdAt: '2026-10-30T00:00:00Z', updatedAt: '2026-10-31T00:00:00Z', snapshot: { v: 1, title: 'T', modelName: 'M', messages: [
    { role: 'user', parts: [{ text: 'hi' }] },
    { role: 'model', parts: [{ text: 'Made it.' }] }
  ] } }, error: null }) });
  try {
    const { document } = window;
    const items = [...document.querySelectorAll('#sp-messages .message-item')];
    assert.deepEqual(items.map((item) => item.dataset.messageIndex), ['0', '1']);
    assert.equal(items[1].querySelector('.copy-content-btn') !== null, true, 'a reply can be copied');
    assert.equal(items[0].querySelector('.user-message-actions') !== null, true);
  } finally { await window.happyDOM.abort(); }
});
