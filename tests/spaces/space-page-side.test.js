import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { spaceShareText, SPACE_SHARE_TEXTS } from '../../src/app/share-page/space-share-texts.js';
import { serveShared } from '../../src/app/share-page/space-share-page.js';
import { asksForSpace, wantsSpace } from '../../src/app/runtime/spaces/space-intent.js';
import { createSpaceClient } from '../../src/app/runtime/spaces/space-client.js';
import { createSpaceKeys } from '../../src/app/runtime/spaces/space-keys.js';
import { spaceDocument } from '../../src/app/ui/spaces/space-bridge.js';
import { announceSpaceEvent, sharedSpaceCodeOf, setOpenSpace, spaceRequest } from '../../src/app/ui/spaces/space-events.js';
import { pageLine, shownSoFar } from '../../src/app/ui/spaces/space-frame.js';
import { spaceItems, updateLine } from '../../src/app/ui/spaces/space-menu.js';
import { SPACE_TEXTS, SPACE_TEXT_KEYS, spaceText } from '../../src/app/ui/spaces/space-texts.js';

// The page's side of the spaces, without a browser: what is put into the page of a space, what is asked of the server and with which keys, and the words. The frame itself is looked at in tests/browser/spaces.e2e.js.

const LANGUAGES = ['zh-TW', 'en', 'fr', 'ru', 'es'];
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('the five languages have the same words, with the same places to fill in', () => {
  const places = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const [table, keys] of [[SPACE_TEXTS, SPACE_TEXT_KEYS], [SPACE_SHARE_TEXTS, Object.keys(SPACE_SHARE_TEXTS['zh-TW'])]]) {
    for (const language of LANGUAGES) {
      assert.deepEqual(Object.keys(table[language]).sort(), [...keys].sort(), language);
      for (const key of keys) assert.deepEqual(places(table[language][key]), places(table['zh-TW'][key]), `${language} ${key}`);
    }
  }
  assert.equal(spaceText('zh-TW', 'prefill'), '我想打造一個空間，主題是 ', 'as Allen gave it, with the space to write after');
  assert.equal(spaceShareText('en', 'by', { name: 'Ada' }), 'A space shared by Ada');
});

test('the page of a space gets its bridge before anything of its own, and nothing it holds can end the script', () => {
  const page = '<!doctype html><html><head><title>x</title></head><body></body></html>';
  const made = spaceDocument(page, { token: 't', id: 'i', name: '</script><b>', language: 'en', timeZone: 'UTC', data: { note: '</script><img src=x onerror=1>\u2028' }, preview: false, edges: { top: 1, bottom: 2 } });
  assert.ok(made.startsWith('<!doctype html><html><head><style>'));
  assert.equal(made.split('</script>').length, 2, 'one script, closed once');
  assert.ok(made.indexOf('</script>') < made.indexOf('<title>'));
  assert.doesNotThrow(() => new Function(made.slice(made.indexOf('<script>') + 8, made.indexOf('</script>'))), 'it parses');
  assert.doesNotMatch(made, /new XMLSerializer/, 'what takes a picture is only in a page that is asked for one');
  assert.match(spaceDocument(page, { token: 't', data: {}, check: true, edges: {} }), /new XMLSerializer/);
  assert.match(spaceDocument('<h1>only this</h1>', { token: 't', data: {}, edges: {} }), /^<!doctype html>/);
});

test('while it is written a page is shown without its scripts, and what was shown stays the beginning of what is shown later', () => {
  const page = '<!doctype html><html><head><style>a > b{color:red}</style><script>var a = "<p>";</script></head><body><h1>Sky</h1><script src="x"></script><p>1 < 2</p><script>run()</script></body></html>';
  let before = '';
  for (let at = 1; at <= page.length; at += 1) { const now = shownSoFar(page.slice(0, at)); assert.ok(now.startsWith(before), `at ${at}: ${now}`); before = now; }
  assert.equal(before, '<!doctype html><html><head><style>a > b{color:red}</style></head><body><h1>Sky</h1><p>1 < 2</p></body></html>');
});

test('an error in a script is told with its line in the page', () => {
  const page = '<html>\n<body>\n<script>\nlet a;\nboom();\n</script></body></html>';
  assert.equal(pageLine(page, 3), 5);
  assert.equal(pageLine(page, 0), 0);
  assert.equal(pageLine(`${page}\n<script>\n1;\n2;\n3;\n</script>`, 3), 0, 'with two scripts that could be meant it is not guessed');
});

test('the frame is always a sandbox: by its own policy too, with no way to the network, and only the site itself may hold it', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const rule = vercel.headers.find((entry) => entry.source === '/space-frame.html');
  const policy = rule.headers.find((header) => header.key === 'Content-Security-Policy').value;
  const of = (name) => policy.split('; ').find((part) => part.startsWith(`${name} `) || part === name) || '';
  assert.match(of('sandbox'), /allow-scripts/);
  assert.doesNotMatch(policy, /allow-same-origin|allow-top-navigation|allow-modals/);
  assert.equal(of('default-src'), "default-src 'none'");
  assert.equal(of('connect-src'), 'connect-src data: blob: https://fonts.googleapis.com https://fonts.gstatic.com');
  assert.equal(of('img-src'), 'img-src data: blob:');
  assert.equal(of('form-action'), "form-action 'none'");
  assert.match(of('frame-ancestors'), /^frame-ancestors 'self'/);
  // The rule of the app skips it (two policies would both hold), and the app may frame its own site only for this: every other page of it refuses to be framed.
  const app = vercel.headers.find((entry) => entry.source === '/((?!space-frame\\.html).*)');
  assert.equal(new RegExp(`^${app.source}$`).test('/space-frame.html'), false);
  for (const path of ['/', '/index.html', '/assets/index.js', '/spaces/abc']) assert.equal(new RegExp(`^${app.source}$`).test(path), true, path);
  assert.match(app.headers.find((header) => header.key === 'Content-Security-Policy').value, /frame-src 'self' .*frame-ancestors 'none'|frame-ancestors 'none'.*frame-src 'self' /);
  const page = read('public/space-frame.html');
  assert.match(page, /parent === window \|\| event\.source !== parent \|\| event\.origin !== location\.origin/, 'opened by itself, or by another site, it takes nothing');
  assert.match(read('src/app/ui/spaces/space-frame.js'), /setAttribute\('sandbox', CLOSED\)/);
  assert.doesNotMatch(read('src/app/ui/spaces/space-frame.js'), /allow-same-origin/);
  assert.match(read('public/service-worker.js'), /'\/space-frame\.html'/, 'and the service worker leaves it alone');
});

test('a message that asks for a space is known in the five languages; a question about space is not one', () => {
  for (const text of ['我想打造一個空間，主題是 今晚的天空', '幫我做一個記帳的 app', 'make me a dashboard of my spending', 'Je veux créer un espace sur le thème du vin', 'Хочу создать пространство на тему кофе', 'Quiero crear un espacio sobre plantas']) assert.equal(asksForSpace(text), true, text);
  for (const text of ['空間站現在在哪', '今天天氣如何', 'how much space does an app take?']) assert.equal(asksForSpace(text), false, text);
  assert.equal(asksForSpace('改成深色', { messages: [{ metadata: { spaceUpdates: [{ id: 'x' }] } }] }), true, 'in a chat that has one, what follows is about it');
});

test('a reply is told which space is open, and its events reach whoever draws the cards', () => {
  setOpenSpace(() => ({ id: 's1', here: true }));
  assert.deepEqual({ ...spaceRequest(), timeZone: 'x' }, { timeZone: 'x', open: 's1', here: true });
  setOpenSpace(null);
  assert.deepEqual(Object.keys(spaceRequest()), ['timeZone']);
  const heard = [];
  const document = { defaultView: { CustomEvent }, dispatchEvent: (event) => heard.push(event.detail) };
  const element = { ownerDocument: document };
  announceSpaceEvent(element, { event: 'draft', id: 'd' });
  assert.deepEqual(heard, [{ event: 'draft', id: 'd', element }]);
  assert.equal(sharedSpaceCodeOf('/spaces/abcdefghijklmnop_-12'), 'abcdefghijklmnop_-12');
  assert.equal(sharedSpaceCodeOf('/spaces/short'), '');
});

test('the menus: what Allen wanted at each place, and how a space keeps itself up to date', () => {
  const space = { id: 's', name: 'Sky', pinned: false };
  assert.deepEqual(['card', 'side', 'open'].map((place) => spaceItems(space, place, 'en', () => {}).map((item) => item.name)), [['pin', 'share'], ['pin', 'rename', 'icon', 'remove'], ['share', 'rename', 'icon', 'remove']]);
  assert.equal(spaceItems({ ...space, pinned: true }, 'side', 'zh-TW', () => {})[0].label, '取消釘選');
  const job = (times, rest = {}) => ({ ...space, needs: [], ...rest, job: { times, stopped: false } });
  assert.equal(updateLine(space, 'zh-TW'), '');
  assert.equal(updateLine(job({ minutes: 60 }), 'zh-TW'), '每小時更新');
  assert.equal(updateLine(job({ minutes: 15 }), 'zh-TW'), '每 15 分鐘更新');
  assert.equal(updateLine(job({ minutes: 180 }), 'en'), 'Updates every 3 hours');
  assert.match(updateLine(job({ schedule: { freq: 'daily', time: '08:00' } }), 'zh-TW'), /^每天.*08:00 更新$/);
  assert.equal(updateLine(job({ minutes: 60 }, { needs: ['usage'] }), 'zh-TW'), '缺少金鑰，還不能自動更新');
});

const HASH = 'a'.repeat(64);
const server = (answers = {}) => {
  const asked = [];
  const request = async (method, path, options = {}) => { const body = options.body ? JSON.parse(options.body) : undefined; asked.push([method, path, body]); const answer = answers[`${method} ${path}`]; return typeof answer === 'function' ? answer(body) : answer || { ok: true, status: 200, data: { value: true } }; };
  return { asked, request };
};
const ok = (data) => ({ ok: true, status: 200, data });

test('the client: the list is there at once the next time, for the same person only; a change is shown at once and taken back when it was refused', async () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  const { request } = server({ 'GET /v1/spaces': ok({ spaces: [{ id: 's1', name: 'Sky', icon: '', pinned: false }] }), 'PUT /v1/spaces/s1': { ok: false, status: 500, data: {} }, 'DELETE /v1/spaces/s1': { ok: false, status: 0 } });
  const client = createSpaceClient({ request, storage, userId: () => 'ada' });
  await client.list();
  const again = createSpaceClient({ request, storage, userId: () => 'ada' });
  again.recall();
  assert.deepEqual(again.known.map((space) => space.name), ['Sky']);
  const seen = [];
  again.onChange((list) => seen.push(list?.map((space) => space.name)));
  assert.deepEqual(await again.set('s1', { name: 'Night' }), { ok: false, reason: 'failed' });
  assert.deepEqual(seen, [['Night'], ['Sky']]);
  assert.deepEqual(await again.remove('s1'), { ok: false, reason: 'offline' });
  assert.deepEqual(seen.slice(2), [[], ['Sky']]);
  const bob = createSpaceClient({ request, storage, userId: () => 'bob' });
  bob.recall();
  assert.equal(bob.known, null);
  assert.equal(store.has('noureon-spaces'), false, 'what somebody else had is let go of');
});

test('a slider that writes on every move is sent once at a time, the last value last; keys go only with what needs them; pictures have an address of their own', async () => {
  let open = [];
  const { request, asked } = server({ 'POST /v1/spaces/s1/call': () => new Promise((resolve) => open.push(() => resolve(ok({ value: 'fine' })))), [`GET /v1/spaces/s1/files/${HASH}?side=300`]: { ok: true, status: 200, data: new ArrayBuffer(3), type: 'image/png' } });
  const client = createSpaceClient({ request, getKey: (provider) => ({ openrouter: 'k-model', tavily: 'k-search' })[provider] || '', userId: () => 'ada' });
  const saves = [1, 2, 3, 4].map((value) => client.serve('s1', 'save', { key: 'level', value }));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(asked.length, 1);
  while (open.length) { open.shift()(); await new Promise((resolve) => setTimeout(resolve, 5)); }
  await Promise.all(saves);
  assert.deepEqual(asked.map(([, , body]) => body.args.value), [1, 4]);
  assert.equal(asked.every(([, , body]) => body.secrets === undefined), true);
  asked.length = 0;
  const wanted = [client.serve('s1', 'ask', { question: '?' }, { provider: 'openrouter' }), client.serve('s1', 'usage', {}), client.serve('s1', 'chats.list', {})];
  await new Promise((resolve) => setTimeout(resolve, 5));
  while (open.length) { open.shift()(); await new Promise((resolve) => setTimeout(resolve, 2)); }
  await Promise.all(wanted);
  assert.deepEqual(asked.map(([, , body]) => body.secrets), [{ providerKey: 'k-model', searchKey: 'k-search' }, { usageKeys: { openrouter: 'k-model' } }, undefined]);
  const picture = await client.serve('s1', 'files.picture', { id: HASH, side: 300 });
  assert.deepEqual([picture.type, picture.bytes.byteLength], ['image/png', 3]);
});

test('what the server refuses is told to the page of the space in its words', async () => {
  const { request } = server({ 'POST /v1/spaces/s1/call': { ok: false, status: 400, data: { error: { message: 'The space may not read example.org.' } } } });
  await assert.rejects(createSpaceClient({ request }).serve('s1', 'fetch', { url: 'https://example.org' }), /may not read example\.org/);
});

test('the keys of the background programs follow the ones of the person: told once, told again when they change, and let go of when one was taken away', async () => {
  const keys = { openrouter: 'one' };
  const given = [];
  const store = new Map();
  const client = { known: [{ id: 'a', job: {}, uses: ['usage'], needs: [], provider: 'openrouter' }, { id: 'b', job: null, uses: ['usage'], needs: [] }, { id: 'c', job: {}, uses: ['files'], needs: [] }], giveKeys: async (space, options) => { given.push([space.id, options.only]); return { ok: true }; } };
  const watch = createSpaceKeys({ client, getKey: (provider) => keys[provider] || '', userId: () => 'ada', storage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) } });
  assert.equal(await watch.check(), 1);
  assert.equal(await watch.check(), 0, 'nothing changed');
  keys.openrouter = 'two';
  assert.equal(await watch.check(), 1);
  keys.openrouter = '';
  assert.equal(await watch.check(), 1);
  assert.deepEqual(given, [['a', false], ['a', false], ['a', true]]);
  assert.doesNotMatch([...store.values()].join(), /one|two/);
});

test('a visitor: what they do stays in the page, the web is read by the server, files come from the copy, and what needs an account says so', async () => {
  const asked = [];
  const found = { data: { n: 1 }, files: [{ id: HASH, name: 'Tea.png', type: 'image/png', kind: 'image', source: 'sent', note: 'a cup' }, { id: 'b'.repeat(64), name: 'pot.jpg', type: 'image/jpeg', kind: 'image', source: 'space', note: '' }] };
  const serve = serveShared({ found, ask: async (name, args) => { asked.push([name, args.url]); return { text: 'x' }; }, file: async (one) => ({ type: one.type, bytes: new ArrayBuffer(1) }), t: (key) => key });
  await serve('save', { key: 'n', value: 2 });
  await serve('append', { key: 'list', items: [1, 2, 3], max: 2 });
  assert.deepEqual(found.data, { n: 2, list: [2, 3] });
  await serve('fetch', { url: 'https://a.example' });
  assert.deepEqual(asked, [['fetch', 'https://a.example']]);
  assert.deepEqual((await serve('files.find', { words: 'cup' })).map((one) => one.name), ['Tea.png']);
  assert.equal((await serve('files.picture', { id: 'pot.jpg' })).name, 'pot.jpg', 'one that was put into the space, by its name');
  await assert.rejects(serve('files.picture', { id: 'Tea.png' }), /noFile/);
  for (const name of ['ask', 'chats.list', 'connectors.call', 'constructor']) await assert.rejects(serve(name, {}), /addFirst/, name);
});

test('the words that ask for a space: how people really say it, and what only means room', () => {
  // (The first two are Allen's own, 2026-12-27: the first was answered with two minutes of searching.)
  for (const text of ['創一個空間讓我可以看一下我剩餘的雲端儲存空間還有多少', '一個有我上傳的所有附加的空間 要分類照片跟檔案', '來一個記錄喝水的空間', '想要一個看股票的空間']) assert.equal(wantsSpace(text), true, text);
  for (const text of ['我的雲端空間還剩多少', '儲存空間不足怎麼辦', '這個房間的空間裡放得下沙發嗎', 'how do I free disk space', '改一下這段文字']) assert.equal(wantsSpace(text), false, text);
  const asked = { messages: [{ role: 'user', parts: [{ text: '創一個空間讓我可以看一下我剩餘的雲端儲存空間還有多少' }] }, { role: 'model', parts: [{ text: '' }] }] };
  assert.equal(wantsSpace('我是說noureon的空間', asked), true, 'a short message goes on with the wish before it');
  assert.equal(wantsSpace('我是說noureon的空間'), false);
  const made = { messages: [{ role: 'user', parts: [{ text: '創一個空間' }] }, { role: 'model', metadata: { spaceUpdates: [{ id: 'x', name: 'x' }] } }] };
  assert.equal(wantsSpace('改成深色', made), true);
  assert.equal(wantsSpace('謝謝', made), false, 'not everything in a chat with a space is about it');
});

test('what is left of the OpenCode Go plan is asked with the key as it is really kept', async () => {
  const sent = [];
  const client = createSpaceClient({ request: async (method, path, options) => { sent.push(JSON.parse(options.body || '{}')); return { ok: true, status: 200, data: { value: null } }; }, getKey: (provider) => ({ 'opencode-go': 'key-go', openrouter: 'key-or' })[provider] || '' });
  await client.serve('00000000-0000-4000-8000-000000000001', 'usage', {}, {});
  assert.deepEqual(sent.at(-1).secrets.usageKeys, { opencode: 'key-go', openrouter: 'key-or' });
});
