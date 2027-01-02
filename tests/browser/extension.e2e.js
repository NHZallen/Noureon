// The extension in a real Chromium, from the server to the page and back (docs/superpowers/specs/2027-01-02-browser-extension-design.md): the routes of the server, the panel with the real link of the page in
// it, the background page, and the loader a reply uses. Only the sign-in service and the model are made up.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';

import { LoginError } from '../../server/browser-logins.js';
import { buildExtension } from '../../scripts/build-extension.mjs';
import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { createLogger } from '../../server/log.js';
import { createComputerLinks } from '../../server/computers/links.js';
import { createComputerLoader } from '../../server/computers/reply-browser.js';
import { createComputerStore } from '../../server/computers/store.js';
import { findChromium } from '../helpers/browser/launch.js';

const USER = '123e4567-e89b-12d3-a456-426614174000';
// (The token of somebody who signed in just now; the server asks the sign-in service whether it is genuine, `fetchImpl`.)
const TOKEN = `good.${Buffer.from(JSON.stringify({ session_id: '11111111-1111-4111-8111-111111111111', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] })).toString('base64url')}.token`;
const SHOP = `<title>Shop</title><h1>Fruit</h1><p><button onclick="document.getElementById('cart').textContent='In the cart: ' + (event.isTrusted ? 'pears' : 'nothing')">Add pears</button> <span id="cart"></span>
<p><label>Your name <input></label><p><label>Card <input autocomplete="cc-number" value="4111222233334444" id="card"></label><p><button onclick="document.title='deleted'">Delete all</button><p><a href="/more" target="_blank">More fruit</a><div style="height:2000px"></div>`;
const FORM = '<title>Form</title><h1>Send a file</h1><p><label>Your file <input type="file" id="file" onchange="this.files[0].text().then((text) => { document.getElementById(\'got\').textContent = this.files[0].name + \': \' + text; })"></label> <span id="got"></span><p><a href="/report.csv">Get the report</a>';
const PAGES = { '/form': FORM, '/shop': SHOP, '/more': '<title>More</title><h1>Plums</h1><p>3 left', '/mine': '<title>Mine</title><p>Something private' };

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const html = (response, body) => { response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); response.end(`<!doctype html><meta charset="utf-8">${body}`); };

// The table of the computers, in memory.
function computersTable() {
  const rows = [];
  const holds = (row, filters) => Object.entries(filters).every(([column, condition]) => (condition === 'is.null' ? row[column] == null : `eq.${row[column]}` === condition));
  return {
    async select(_table, { filters }) { return rows.filter((row) => holds(row, filters)).map((row) => ({ ...row })); },
    async upsert(_table, values) { const row = rows.find((one) => one.device === values.device); if (row) Object.assign(row, values); else rows.push({ name: '', disconnected_at: null, ...values }); },
    async remove() {}
  };
}

// A password manager of somebody else: beside a field that has the keyboard it puts a window of its own, in a closed shadow root.
async function otherExtension(folder) {
  await mkdir(folder, { recursive: true });
  await writeFile(path.join(folder, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Keys', version: '1', content_scripts: [{ matches: ['<all_urls>'], js: ['page.js'] }], web_accessible_resources: [{ resources: ['menu.html'], matches: ['<all_urls>'] }] }));
  await writeFile(path.join(folder, 'menu.html'), '<!doctype html><p>Your logins');
  await writeFile(path.join(folder, 'page.js'), `
    let host = null;
    // (On one page it has its place ready, closed and empty, long before a field is pressed.)
    if (location.hostname === 'login.test') { host = document.createElement('keys-menu'); document.documentElement.append(host); addEventListener('focusin', () => { if (!host.dataset.shown) fill(host); }); }
    addEventListener('focusin', (event) => {
      if (event.target.localName !== 'input' || host?.isConnected) return;
      host = document.createElement('div');
      host.id = 'keys-menu';
      document.documentElement.append(host);
      const late = Number(event.target.dataset.late || 0);
      if (late) setTimeout(() => fill(host), late); else fill(host);
    });
    function fill(host) {
      const root = host.attachShadow({ mode: 'closed' });
      const menu = document.createElement('iframe');
      menu.src = chrome.runtime.getURL('menu.html');
      root.append(menu);
      setInterval(() => { host.dataset.shown = menu.isConnected; }, 30);
    }`);
  return folder;
}

async function withExtension(run, { beside = false } = {}) {
  const links = createComputerLinks({ rejoinMs: 3000 });
  const config = loadConfig({ SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon', SOURCE_COMMIT: 'abc123' });
  const fetchImpl = async (_url, options) => (options.headers.Authorization === `Bearer ${TOKEN}` ? new Response(JSON.stringify({ id: USER }), { status: 200 }) : new Response('{}', { status: 401 }));
  const api = createServer(createApp({ config, fetchImpl, log: createLogger(() => {}), browser: { computers: links, computerStore: createComputerStore({ db: computersTable() }), mayUse: async () => true } }));
  const apiPort = await listen(api);
  // The site: a page in the panel that does what the app does there, with the same modules.
  let apiUrl = '';
  const site = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://local');
    if (pathname === '/panel') {
      return html(response, `<title>Panel</title><script type="module">
        import { createPanelLink } from '/src/app/runtime/side-panel/panel-link.js';
        const ask = (what, body) => fetch('/computer/' + what, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}) }).then((answer) => answer.json());
        window.ask = ask;
        window.quotes = [];
        window.link = createPanelLink({
          askTicket: async (device) => { const given = await ask('ticket', { device, name: 'Chrome · Test' }); return given.ticket ? { server: '${apiUrl}', ticket: given.ticket } : given; },
          cutOff: (device) => ask('disconnect', { device })
        });
        window.link.onQuote((quote) => window.quotes.push(quote));
        window.link.drawn();</script>`);
    }
    if (pathname === '/report.csv') { response.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="report.csv"' }); return response.end('bowl,1280\n杯,520'); }
    // (The page's own line to the server, with the login of the person.)
    if (pathname.startsWith('/computer/')) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const answer = await fetch(`${apiUrl}/v1${pathname}`, { method: request.method, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, ...(request.method === 'POST' ? { body: Buffer.concat(chunks) } : {}) });
      response.writeHead(answer.status, { 'Content-Type': 'application/json' });
      return response.end(await answer.text());
    }
    if (pathname.startsWith('/src/app/runtime/side-panel/')) { response.writeHead(200, { 'Content-Type': 'text/javascript' }); return response.end(await readFile(path.join(process.cwd(), pathname))); }
    return html(response, PAGES[pathname] || '<title>None</title>');
  });
  const sitePort = await listen(site);
  apiUrl = `http://127.0.0.1:${apiPort}`;
  const base = `http://site.localhost:${sitePort}`;
  const folder = await mkdtemp(path.join(os.tmpdir(), 'noureon-extension-'));
  const out = await buildExtension({ site: base, api: apiUrl, out: path.join(folder, 'built'), forTests: true });
  const loaded = [out, ...(beside ? [await otherExtension(path.join(folder, 'other'))] : [])].join(',');
  const context = await chromium.launchPersistentContext(path.join(folder, 'profile'), { executablePath: findChromium(), headless: false, viewport: null, args: ['--headless=new', '--no-sandbox', '--force-device-scale-factor=1.25', `--disable-extensions-except=${loaded}`, `--load-extension=${loaded}`] });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const shop = context.pages()[0] || await context.newPage();
    await shop.goto(`${base}/shop`);
    const mine = await context.newPage();
    await mine.goto(`${base}/mine`);
    // (A side panel opens only for a person's press: here it is a window beside the one it belongs to.)
    await shop.bringToFront();
    const windowId = await worker.evaluate(async () => (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id);
    const [panel] = await Promise.all([context.waitForEvent('page'), worker.evaluate((id) => { void chrome.windows.create({ url: `panel.html#${id}`, type: 'popup', width: 440, height: 700 }); }, windowId)]);
    const app = panel.frameLocator('#app');
    await app.locator('html').waitFor({ state: 'attached' });
    const frame = () => panel.frames().find((entry) => entry.url().endsWith('/panel'));
    await assert.doesNotReject(panel.waitForFunction(() => document.getElementById('away').hidden));
    for (let waited = 0; waited < 100 && !(await frame()?.evaluate(() => Boolean(window.link)).catch(() => false)); waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    // The person signs in to the extension (auth/panel-login-page.js): before that there is no computer.
    await frame().waitForFunction(() => window.link.held);
    assert.equal(await frame().evaluate(() => window.link.forReply()), null);
    await frame().evaluate(async () => { await window.ask('connect', { device: window.link.device, name: 'Chrome · Test' }); await window.link.again(); });
    const computer = await frame().evaluate(() => window.link.forReply({ conversationId: 'c1' }));
    await run({ base, links, worker, context, shop, mine, panel, computer, frame, windowId });
  } finally {
    await context.close();
    await Promise.all([api, site].map((server) => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); }));
    await rm(folder, { recursive: true, force: true });
  }
}

test('a reply asked for in the panel works in the page beside it, in the browser of the person', { timeout: 60_000 }, () => withExtension(async ({ base, links, worker, context, shop, computer, frame }) => {
  assert.match(computer.id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(computer.page, { title: 'Shop', url: `${base}/shop` });
  const events = [];
  const asked = [];
  const loader = createComputerLoader({
    links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', emit: (event) => events.push(event),
    ask: async (kind, info) => { asked.push({ kind, ...info }); return { decision: 'cancel' }; }
  });
  loader.prewarm();
  assert.match(loader.instruction, /Shop/);
  assert.equal(loader.tools.some((tool) => /lend|close/.test(tool.name)), false);
  const groups = () => worker.evaluate(async () => chrome.tabGroups.query({}));
  assert.deepEqual((await groups()).map((group) => group.title), ['Noureon'], 'the group is there as soon as the panel is open');
  const before = (await groups())[0].id;
  // (Everything Chrome is told about a picture: asked for a part of the page or another size, it draws the page so in front of the person for a moment.)
  await worker.evaluate(() => { const real = chrome.debugger.sendCommand.bind(chrome.debugger); globalThis.pictures = []; chrome.debugger.sendCommand = (to, method, params) => { if (method === 'Page.captureScreenshot') pictures.push(params); return real(to, method, params); }; });

  const call = async (name, args = {}) => { loader.stepEvent({ name, args }); const result = await loader.run({ name, args }); return typeof result === 'string' ? result : result.content; };
  const numberOf = (page, name) => Number(new RegExp(`\\[(\\d+)\\] \\w+ "${name}"`).exec(page)?.[1]);
  let page = await call('browser_snapshot');
  assert.match(page, /Fruit/);
  page = await call('browser_click', { ref: numberOf(page, 'Add pears') });
  assert.match(page, /In the cart: pears/, 'the click is one of a mouse, not of a script');
  await call('browser_type', { ref: numberOf(page, 'Your name'), text: '王小明' });
  assert.equal(await shop.locator('input').first().inputValue(), '王小明');

  // The number of a card is never in what the model gets, and the person sees what they typed.
  assert.doesNotMatch(await call('browser_snapshot'), /4111/);
  assert.equal(await shop.locator('#card').evaluate((field) => getComputedStyle(field).webkitTextSecurity), 'none');

  // Deleting is asked about, and not done when the person says no.
  page = await call('browser_snapshot');
  assert.match(await call('browser_click', { ref: numberOf(page, 'Delete all') }), /did not confirm/);
  assert.equal(asked[0]?.action, 'delete');
  assert.equal(await shop.title(), 'Shop');

  // Only the page beside the panel and what the model opens: not the other tab of the person.
  assert.deepEqual((await groups()).map((group) => group.id), [before]);
  page = await call('browser_snapshot');
  page = await call('browser_click', { ref: numberOf(page, 'More fruit') });
  assert.match(page, /Plums/);
  const tabs = await call('browser_tabs', { op: 'list' });
  assert.match(tabs, /\/shop/);
  assert.match(tabs, /\/more/);
  assert.doesNotMatch(tabs, /\/mine/);
  assert.match(await call('browser_open', { url: `${base}/more?again` }), /Plums/);
  assert.equal(await shop.title(), 'Shop', 'the page of the person is never taken away');

  // The work is done: the tabs stay, and so does their group, which says how it went.
  await loader.releaseUnused();
  assert.deepEqual((await groups()).map((group) => group.title), ['✅ Noureon']);
  assert.equal(context.pages().some((entry) => entry.url().endsWith('/more?again')), true, 'the tabs stay');
  const shots = events.filter((event) => event.type === 'step-shot');
  assert.ok(shots.length >= 3);
  assert.equal(events.some((event) => event.type === 'browser' && event.event !== 'ask' && event.event !== 'answer'), false, 'nothing of a screen or a card is told');
  // The pictures of the steps are on this computer, by the names the message has.
  const taken = await worker.evaluate(() => pictures);
  assert.ok(taken.length >= 3 && taken.every((params) => !('clip' in params)), 'the page stays as it is while its picture is taken');
  const pictures = await frame().evaluate((names) => window.link.ask('pictures', { names }), shots.map((event) => event.shot));
  assert.ok(shots.every((event) => pictures[event.shot].startsWith('data:image/webp;base64,')));

  // The chat gets its name, and so does the group. The next message takes the mark back; the same chat goes on in its group, and ❌ says that the person is needed.
  await frame().evaluate(() => window.link.ask('name', { conversation: 'c1', name: 'Fruit' }));
  assert.deepEqual((await groups()).map((group) => group.title), ['✅ Fruit']);
  await frame().evaluate(() => window.link.forReply({ conversationId: 'c1' }));
  assert.deepEqual((await groups()).map((group) => group.title), ['Fruit']);
  const next = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', name: 'Fruit', language: 'en', emit() {}, ask: async () => { assert.deepEqual((await groups()).map((group) => group.title), ['❌ Fruit']); return { timeout: true }; } });
  next.prewarm();
  const then = (await next.run({ name: 'browser_snapshot', args: {} })).content;
  await next.run({ name: 'browser_click', args: { ref: numberOf(then, 'Delete all') } });
  await next.releaseUnused({ through: false });
  assert.deepEqual((await groups()).map((group) => group.title), ['❌ Fruit'], 'one group still');
}));

test('the group of the tabs: there when the panel opens, one for each chat, and gone with a panel nothing was done in', { timeout: 60_000 }, () => withExtension(async ({ worker, context, shop, mine, panel, frame, windowId }) => {
  const named = () => worker.evaluate(async () => Promise.all((await chrome.tabGroups.query({})).map(async (group) => [group.title, (await chrome.tabs.query({ groupId: group.id })).map((tab) => tab.title).sort()])));
  const plain = ([title]) => title.replace(/^[❌✅] /u, '');
  const groups = async () => (await named()).sort((a, b) => plain(a).localeCompare(plain(b)));
  const until = async (wanted) => { for (let waited = 0; waited < 40 && JSON.stringify(await groups()) !== JSON.stringify(wanted); waited += 1) await new Promise((resolve) => setTimeout(resolve, 50)); assert.deepEqual(await groups(), wanted); };
  const send = (id, name) => frame().evaluate(([conversationId, called]) => { window.link.next.nameOf = () => called; return window.link.forReply({ conversationId }); }, [id, name]);
  const over = (conversation, mark) => frame().evaluate((args) => window.link.ask('over', args), { conversation, mark });
  await send('c1', 'Fruit');
  await until([['Fruit', ['Shop']]]);
  // A reply that needed no page is told of by the panel.
  await over('c1', 'done');
  await until([['✅ Fruit', ['Shop']]]);
  // The next message takes the mark back, also when it is one of another chat; the page it is about goes to the group of that chat.
  await mine.bringToFront();
  await send('c1', 'Fruit');
  await until([['Fruit', ['Mine', 'Shop']]]);
  await over('c1', 'need');
  await over('c1', 'done');
  await until([['❌ Fruit', ['Mine', 'Shop']]]);
  await send('c2', 'Notes');
  await until([['Fruit', ['Shop']], ['Notes', ['Mine']]]);
  await panel.close();
  await until([['Fruit', ['Shop']], ['Notes', ['Mine']]]);
  // A panel opened and closed again leaves nothing behind; a group of the person is left alone.
  const more = await context.newPage();
  await more.goto(shop.url().replace('/shop', '/more'));
  const open = async () => (await Promise.all([context.waitForEvent('page'), worker.evaluate((id) => { void chrome.windows.create({ url: `panel.html#${id}`, type: 'popup' }); }, windowId)]))[0];
  let again = await open();
  await until([['Fruit', ['Shop']], ['Notes', ['Mine']], ['Noureon', ['More']]]);
  await again.close();
  await until([['Fruit', ['Shop']], ['Notes', ['Mine']]]);
  await worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ title: 'More' }); const id = await chrome.tabs.group({ tabIds: [tab.id] }); await chrome.tabGroups.update(id, { title: 'My own' }); });
  again = await open();
  await new Promise((resolve) => setTimeout(resolve, 400));
  await until([['Fruit', ['Shop']], ['My own', ['More']], ['Notes', ['Mine']]]);
}));

test('the sites that are off are refused by the extension itself; the other tabs, the page that is worked, and being cut off', { timeout: 60_000 }, () => withExtension(async ({ base, links, worker, mine, shop, computer, frame }) => {
  const host = new URL(base).hostname;
  const tabs = await frame().evaluate(() => window.link.tabs());
  assert.deepEqual(tabs.map((tab) => tab.title).sort(), ['Mine', 'Shop']);
  await frame().evaluate((site) => { window.link.next.blocked = () => [site]; return window.link.forReply(); }, host);
  const own = links.of(USER, computer.id);
  await own.call({ type: 'begin', name: 'Noureon', conversation: 'c2' });
  await assert.rejects(own.call({ type: 'snapshot' }), /does not want this site/);
  await assert.rejects(own.call({ type: 'navigate', url: `${base}/more` }), /does not want this site/);
  await frame().evaluate(() => { window.link.next.blocked = () => []; return window.link.forReply(); });
  assert.match((await own.call({ type: 'snapshot', inOrder: true })).content, /Fruit/);
  // The person looks at something else meanwhile: the panel knows which page is worked.
  await mine.bringToFront();
  await frame().waitForFunction(() => window.link.beside.work?.away === true);
  assert.equal(await frame().evaluate(() => window.link.beside.page.title), 'Mine');
  await frame().evaluate(() => window.link.ask('show'));
  await frame().waitForFunction(() => window.link.beside.page.title === 'Shop' && window.link.beside.work?.away === false);
  // A part of the page, cut out by hand.
  const taking = frame().evaluate(() => window.link.ask('capture', { hint: 'Drag' }, 20_000));
  await shop.waitForSelector('noureon-capture', { state: 'attached' });
  await shop.mouse.move(20, 20);
  await shop.mouse.down();
  await shop.mouse.move(220, 120, { steps: 4 });
  await shop.mouse.up();
  const taken = await taking;
  assert.match(taken.picture, /^data:image\/png;base64,/);
  const size = await shop.evaluate(async (src) => { const image = new Image(); image.src = src; await image.decode(); return [image.width / devicePixelRatio, image.height / devicePixelRatio]; }, taken.picture);
  assert.deepEqual(size, [200, 100]);
  // Cut off: the work is over, and the server has nobody to ask any more.
  await frame().evaluate(() => window.link.disconnect());
  for (let waited = 0; waited < 60 && links.isJoined(USER, computer.id); waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(links.isJoined(USER, computer.id), false);
  assert.equal(await frame().evaluate(() => window.link.forReply()), null);
  assert.equal(await worker.evaluate(() => tryScope.running), false);
}));

test('files go into a page and come out of it, what is marked on a page is asked about, and a computer is cut off from elsewhere', { timeout: 60_000 }, () => withExtension(async ({ base, links, worker, shop, computer, frame }) => {
  await shop.goto(`${base}/form`);
  const kept = [];
  const files = { async save({ bytes, mimeType }) { kept.push([mimeType, Buffer.from(bytes).toString('utf8')]); return 'marker'; } };
  const events = [];
  const loader = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', files, inputFiles: () => [{ name: 'notes.txt', size: 5, type: 'text/plain', bytes: async () => Buffer.from('hello') }], emit: (event) => events.push(event), ask: async () => ({ decision: 'confirm' }) });
  loader.prewarm();
  const call = async (name, args = {}) => { const step = loader.stepEvent({ name, args }); const result = await loader.run({ name, args }); return [typeof result === 'string' ? result : result.content, step]; };
  const numberOf = (page, name) => Number(new RegExp(`\\[(\\d+)\\] [^"]*"${name}`).exec(page)?.[1]);
  let [page] = await call('browser_snapshot');
  const [put, step] = await call('browser_upload', { ref: numberOf(page, 'Your file'), file: 'notes.txt' });
  assert.match(put, /Put the file/);
  assert.deepEqual([step.key, step.title], ['ownUpload', 'notes.txt']);
  await shop.waitForFunction(() => document.getElementById('got').textContent === 'notes.txt: hello');
  [page] = await call('browser_snapshot');
  assert.match((await call('browser_download', { ref: numberOf(page, 'Get the report') }))[0], /Downloaded "report.csv"/);
  const before = (await worker.evaluate(() => chrome.tabs.query({}))).length;
  assert.match((await call('browser_download', { url: `${base}/report.csv` }))[0], /Downloaded "report.csv"/);
  assert.deepEqual(kept, [['text/csv', 'bowl,1280\n杯,520'], ['text/csv', 'bowl,1280\n杯,520']]);
  assert.equal(loader.files.length, 2, 'the files go with the answer');
  assert.equal((await worker.evaluate(() => chrome.tabs.query({}))).length, before, 'no empty tab is left');
  assert.equal(new URL(shop.url()).pathname, '/form');

  await shop.evaluate(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector('h1')); getSelection().removeAllRanges(); getSelection().addRange(range); });
  assert.deepEqual(await frame().evaluate(() => window.link.ask('selection')), { text: 'Send a file', title: 'Form', url: `${base}/form` });
  const [tab] = await worker.evaluate(() => chrome.tabs.query({ title: 'Form' }));
  await worker.evaluate((one) => chrome.contextMenus.onClicked.dispatch({ menuItemId: 'ask', selectionText: 'Send a file' }, one), tab);
  await frame().waitForFunction(() => window.quotes.length === 1);

  // The settings on any device: the computer is in the list, and cut off there it does nothing more until the person connects it again on it.
  assert.deepEqual((await frame().evaluate(() => window.ask('list'))).computers.map(({ device, name }) => [device, name]), [[computer.id, 'Chrome · Test']]);
  await frame().evaluate((device) => window.ask('disconnect', { device }), computer.id);
  await frame().waitForFunction(() => window.link.held);
  assert.match((await call('browser_snapshot'))[0], /not connected/);
  for (let waited = 0; waited < 60 && await worker.evaluate(() => tryScope.running); waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(await worker.evaluate(() => tryScope.running), false);
  assert.deepEqual((await frame().evaluate(() => window.ask('list'))).computers, []);
  await loader.releaseUnused();
}));

test('a tab with nothing on it yet is the one the model goes on in; another page of the person is left alone', { timeout: 60_000 }, () => withExtension(async ({ base, links, context, shop, computer }) => {
  await context.route('https://www.google.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Google</title><input>' }));
  const count = () => context.pages().length;
  for (const [address, call, stays] of [
    ['https://www.google.com/', { name: 'browser_open', args: { url: `${base}/more` } }, true],
    ['https://www.google.com/', { name: 'browser_tabs', args: { op: 'new', url: `${base}/more` } }, true],
    ['about:blank', { name: 'browser_open', args: { url: `${base}/more` } }, true],
    ['https://www.google.com/search?q=plums', { name: 'browser_open', args: { url: `${base}/more` } }, false]
  ]) {
    await shop.goto(address);
    const before = count();
    const loader = createComputerLoader({ links, device: computer.id, page: null, userId: USER, conversationId: `c-${address}-${call.name}`, language: 'en', emit() {}, ask: null });
    loader.prewarm();
    await loader.run(call);
    await shop.waitForTimeout(300);
    assert.deepEqual([count() - before, new URL(shop.url()).pathname], stays ? [0, '/more'] : [1, '/search'], `${address} ${call.name}`);
    await loader.releaseUnused();
    await shop.bringToFront();
  }
}));

test('a login, a code and a card typed in the panel go into the page; the model and the server see none of it', { timeout: 60_000 }, () => withExtension(async ({ links, context, shop, computer, frame }) => {
  const box = (words, more) => `<p><label>${words} <input ${more}></label>`;
  const SITE = {
    '/': `<title>Sign in</title><form action="/password">${box('Email', 'name="email" type="email" id="user"')}<button>Next</button></form>`,
    '/password': `<title>Password</title><form action="/code" method="post">${box('Password', 'type="password" id="pass"')}<button>Sign in</button></form>`,
    '/code': `<title>Code</title><form action="/pay">${box('Code', 'autocomplete="one-time-code" id="code"')}</form>`,
    '/pay': `<title>Pay</title>${box('Card', 'autocomplete="cc-number" id="number"')}${box('Expires', 'autocomplete="cc-exp" id="exp"')}${box('Security code', 'autocomplete="cc-csc" id="cvc"')}${box('Name', 'autocomplete="cc-name" id="name"')}`
  };
  await context.route('https://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: `<!doctype html>${SITE[new URL(route.request().url()).pathname]}` }));
  await shop.goto('https://shop.test/');
  const SECRETS = { username: 'ann@example.test', password: 'hunter2-secret', code: '482913', card: { number: '4111 1111 1111 1111', exp: '12/30', cvc: '321', name: 'Ann Lee', line1: 'Main st 1' } };
  const told = [];
  const asked = [];
  const fill = (kind, origin) => frame().evaluate(([what, site, typed]) => window.link.ask('fill', { kind: what, origin: site, ...typed }, 20_000), [kind, origin, kind === 'login' ? { username: SECRETS.username, password: SECRETS.password } : kind === 'code' ? { code: SECRETS.code } : { card: SECRETS.card }]);
  // (The panel of the page: src/app/ui/sandbox/own-browser-asks.js.)
  const ask = async (kind, info) => {
    asked.push(kind);
    if (kind === 'payment') return { method: 'card' };
    assert.deepEqual(await fill(kind, 'https://evil.test'), { ok: false }, 'only into the site it was asked for');
    assert.equal(info.origin, 'https://shop.test');
    const result = await fill(kind, info.origin);
    assert.equal(result.ok, true, kind);
    return kind === 'login' ? { method: 'password', filled: result.filled } : kind === 'code' ? { method: 'code' } : { done: true, filled: result.filled, missing: result.missing };
  };
  const logins = { async forFill() { throw new LoginError('none', 'none'); } };
  const loader = createComputerLoader({ links, device: computer.id, page: null, userId: USER, conversationId: 'c1', language: 'en', logins, ask, emit: (event) => told.push(event) });
  loader.prewarm();
  const call = async (name, args = {}) => { const result = await loader.run({ name, args }); const words = typeof result === 'string' ? result : result.content; told.push(words); return words; };
  const press = async (name) => { const page = await call('browser_snapshot'); return call('browser_click', { ref: Number(new RegExp(`\\[(\\d+)\\] \\w+ "${name}"`).exec(page)?.[1]) }); };
  assert.match(await call('browser_fill_login'), /no saved login/);
  assert.match(await call('browser_request_login'), /The user name was typed/);
  assert.equal(await shop.locator('#user').inputValue(), SECRETS.username);
  await press('Next');
  assert.match(await call('browser_request_login'), /The password was typed/);
  assert.deepEqual(asked, ['login'], 'the page after the one with the user name is not asked about');
  assert.equal(await shop.locator('#pass').inputValue(), SECRETS.password);
  await press('Sign in');
  assert.match(await call('browser_request_code'), /The code was typed/);
  assert.equal(await shop.locator('#code').inputValue(), SECRETS.code);
  await call('browser_snapshot');
  await shop.goto('https://shop.test/pay');
  assert.match(await call('browser_request_payment'), /The user gave the card/);
  assert.equal((await shop.locator('#number').inputValue()).replace(/\s/g, ''), '4111111111111111');
  assert.equal(await shop.locator('#cvc').inputValue(), SECRETS.card.cvc);
  assert.equal(await shop.locator('#number').evaluate((field) => getComputedStyle(field).webkitTextSecurity), 'none', 'the person sees what they typed');
  await call('browser_snapshot');
  assert.doesNotMatch(JSON.stringify(told), /hunter2|482913|4111|"321"/);
  await loader.releaseUnused();
  assert.deepEqual(await fill('login', 'https://shop.test'), { ok: false }, 'nothing is filled when no work goes on');
}));

test('the person ends the work with Cancel in the bar of Chrome; a ticket that is over is asked for again', { timeout: 60_000 }, () => withExtension(async ({ links, worker, computer, shop }) => {
  const events = [];
  const start = () => { const loader = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', emit: (event) => events.push(event), ask: null }); loader.prewarm(); return loader; };
  let loader = start();
  const look = (await loader.run({ name: 'browser_snapshot', args: {} })).content;
  assert.match(look, /Fruit/);
  await loader.run({ name: 'browser_click', args: { ref: Number(/\[(\d+)\] \w+ "Add pears"/.exec(look)[1]) } });
  const arrows = () => shop.locator('[data-noureon-pointer]').count();
  const title = () => worker.evaluate(async () => (await chrome.tabGroups.query({}))[0].title);
  assert.equal(await arrows(), 1);
  await links.of(USER, computer.id).call({ type: 'mark', mark: 'need' });
  assert.match(await title(), /^❌/);
  // (Something is attached as long as the work goes on, so that the bar of Chrome does not come and go and the page with it.)
  const isHeld = () => worker.evaluate(() => globalThis.tryBrowser.holds);
  assert.equal(await isHeld(), true);
  // (What Chrome does when Cancel is pressed, the debugger is gone and then it says so; the button itself is not in the page.)
  await worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true }); await chrome.debugger.detach({ tabId: tab.id }); tryDetached(tab.id, 'canceled_by_user'); });
  for (let waited = 0; waited < 40 && !loader.endedByUser; waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(loader.endedByUser, true);
  for (let waited = 0; waited < 40 && (await arrows() || /^❌/.test(await title())); waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual([await arrows(), /^❌/.test(await title())], [0, false], 'nothing of the work is left on the page');
  assert.equal(await isHeld(), false);
  assert.match(await loader.run({ name: 'browser_snapshot', args: {} }), /ended the browser/);
  await loader.releaseUnused();

  // The server was started anew: it knows no ticket, the page gets another one by itself.
  links.drop(USER, computer.id);
  for (let waited = 0; waited < 100 && !links.isJoined(USER, computer.id); waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(links.isJoined(USER, computer.id), true);
  loader = start();
  assert.match((await loader.run({ name: 'browser_snapshot', args: {} })).content, /Fruit/);
  await loader.releaseUnused();
}));

test('a page where another extension shows a window of its own (a password manager) is worked all the same', { timeout: 60_000 }, () => withExtension(async ({ links, computer, shop }) => {
  const loader = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', emit() {}, ask: null });
  loader.prewarm();
  const call = async (name, args = {}) => { const began = Date.now(); const result = await loader.run({ name, args }); const words = typeof result === 'string' ? result : result.content; if (process.env.SHOW) console.log(name, Date.now() - began, 'ms', words.slice(0, 160).replace(/\n/g, ' ')); return words; };
  await shop.locator('input').first().focus();
  await shop.locator('#keys-menu').waitFor({ state: 'attached' });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const page = await call('browser_snapshot');
  assert.match(page, /Fruit/, 'the window was there before');
  const field = Number(/\[(\d+)\] \w+ "Your name"/.exec(page)[1]);
  const began = Date.now();
  assert.doesNotMatch(await call('browser_click', { ref: field }), /did not work|cannot/i, 'the window comes with the click');
  assert.ok(Date.now() - began < 6000, `nobody waits for a window that was taken out while it loaded: ${Date.now() - began} ms`);
  assert.match(await call('browser_snapshot'), /Fruit/);
  const shown = (on) => shop.locator(`#keys-menu[data-shown="${on}"]`).waitFor({ state: 'attached', timeout: 3000 });
  await shown(false);
  // The person is asked to do something on the page: their password manager is there for them, and the work goes on afterwards.
  await links.of(USER, computer.id).call({ type: 'mark', mark: 'need' });
  await shown(true);
  await new Promise((resolve) => setTimeout(resolve, 300));
  assert.equal(loader.endedByUser, false);
  await links.of(USER, computer.id).call({ type: 'mark', mark: '' });
  assert.match(await call('browser_snapshot'), /Fruit/);
  await shown(false);
  // One that comes so late that nobody waits for it any more.
  await shop.evaluate(() => { document.querySelector('#keys-menu').remove(); document.activeElement.blur(); document.querySelector('input').dataset.late = '1500'; document.querySelector('input').focus(); });
  await new Promise((resolve) => setTimeout(resolve, 2000));
  assert.match(await call('browser_snapshot'), /Fruit/);
  assert.match(await call('browser_scroll', { direction: 'down' }), /Fruit|page is now/);
  await loader.releaseUnused();
  await shown(true);
}, { beside: true }));

test('the work can be followed with the eye: the mouse goes to a field and presses it, the letters are typed, the page slides; a login too', { timeout: 60_000 }, () => withExtension(async ({ links, computer, shop, frame, context }) => {
  const loader = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', emit() {}, ask: async (_kind, info) => { await frame().evaluate((origin) => window.link.ask('fill', { kind: 'login', origin, username: 'ann@example.test', password: 'Hunter2-secret' }, 20_000), info.origin); return { method: 'password', filled: ['username', 'password'] }; } });
  loader.prewarm();
  const call = async (name, args = {}) => { const result = await loader.run({ name, args }); return typeof result === 'string' ? result : result.content; };
  const watch = () => shop.evaluate(() => {
    window.seen = { keys: [], inputs: [], moves: 0, clicks: [], scrolls: 0 };
    addEventListener('keydown', (event) => { if (event.isTrusted) seen.keys.push(event.key); }, true);
    addEventListener('input', (event) => seen.inputs.push(event.target.value.length), true);
    addEventListener('mousemove', () => { seen.moves += 1; }, true);
    addEventListener('click', (event) => { if (event.isTrusted) seen.clicks.push(event.target.type); }, true);
    addEventListener('scroll', () => { seen.scrolls += 1; }, true);
  });
  const seen = () => shop.evaluate(() => window.seen);
  await watch();
  const page = await call('browser_snapshot');
  await call('browser_type', { ref: Number(/\[(\d+)\] \w+ "Your name"/.exec(page)[1]), text: 'Ann 王!' });
  assert.equal(await shop.locator('input').first().inputValue(), 'Ann 王!');
  const typed = await seen();
  assert.deepEqual([typed.keys, typed.inputs, typed.clicks], [['A', 'n', 'n', ' ', '!'], [1, 2, 3, 4, 5, 6], ['text']]);
  assert.ok(typed.moves > 4, `the mouse moved ${typed.moves} times`);
  await call('browser_scroll', { direction: 'down' });
  const { scrolls } = await seen();
  assert.ok(scrolls > 4, `it slides: ${scrolls}`);
  await context.route('https://login.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Sign in</title><form><label>Email <input type="email" id="user"></label><label>Password <input type="password" id="pass"></label><button>Sign in</button></form>' }));
  await shop.goto('https://login.test/');
  await watch();
  await call('browser_snapshot');
  assert.match(await call('browser_request_login'), /typed into the page/);
  assert.deepEqual([await shop.locator('#user').inputValue(), await shop.locator('#pass').inputValue()], ['ann@example.test', 'Hunter2-secret']);
  const signed = await seen();
  assert.equal(signed.keys.length, 'ann@example.test'.length + 'Hunter2-secret'.length);
  assert.deepEqual(signed.clicks, ['email', 'password'], 'each field is pressed before it is filled');
  // The user name is covered in the picture the model gets, and never drawn as dots on the page before the eyes of the person.
  await shop.evaluate(() => { window.looks = new Set(); const look = () => { window.looks.add(getComputedStyle(document.querySelector('#user')).webkitTextSecurity); requestAnimationFrame(look); }; look(); });
  const picture = await links.of(USER, computer.id).call({ type: 'screenshot', format: 'png' });
  await call('browser_snapshot');
  assert.deepEqual(await shop.evaluate(() => [...window.looks]), ['none']);
  const shades = await shop.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(data)).blob());
    const canvas = new OffscreenCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const by = image.width / innerWidth;
    const box = document.querySelector('#user').getBoundingClientRect();
    const { data: dots } = context.getImageData(Math.round((box.left + box.width * 0.7) * by), Math.round((box.top + 3) * by), Math.round(box.width * 0.25 * by), Math.round((box.height - 6) * by));
    return [...new Set(Array.from({ length: dots.length / 4 }, (_, at) => dots[at * 4]))];
  }, `data:${picture.mime};base64,${picture.base64}`);
  assert.ok(shades.every((shade) => shade > 220 && shade < 235), `one plain ground: ${shades}`);
  await loader.releaseUnused();
}));

test('a login is filled also when the window of another extension comes into the page in the middle of it', { timeout: 60_000 }, () => withExtension(async ({ links, computer, shop, frame, context }) => {
  await context.route('https://login.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Sign in</title><form><label>Email <input type="email" id="user"></label><label>Password <input type="password" id="pass"></label><button>Sign in</button></form>' }));
  await shop.goto('https://login.test/');
  const answers = [];
  const loader = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', emit() {}, ask: async (_kind, info) => { const began = Date.now(); const result = await frame().evaluate((origin) => window.link.ask('fill', { kind: 'login', origin, username: 'ann@example.test', password: 'Hunter2-secret' }, 20_000), info.origin); answers.push({ ...result, ms: Date.now() - began }); return { method: 'password', filled: result?.filled || [] }; } });
  loader.prewarm();
  await loader.run({ name: 'browser_snapshot', args: {} });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  await loader.run({ name: 'browser_request_login', args: {} });
  assert.deepEqual([answers[0].ok, answers[0].filled], [true, ['username', 'password']], JSON.stringify(answers));
  assert.deepEqual([await shop.locator('#user').inputValue(), await shop.locator('#pass').inputValue()], ['ann@example.test', 'Hunter2-secret']);
  await loader.releaseUnused();
}, { beside: true }));

test('closed by the person, it is over: the panel holds nothing any more, and the tab that was worked ends the work', { timeout: 60_000 }, () => withExtension(async ({ links, computer, shop, worker, panel }) => {
  const loader = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', emit() {}, ask: null });
  loader.prewarm();
  const look = async () => { const result = await loader.run({ name: 'browser_snapshot', args: {} }); return typeof result === 'string' ? result : result.content; };
  const state = () => worker.evaluate(() => [globalThis.tryBrowser.holds, globalThis.tryBrowser.attached.length, globalThis.tryScope.running]);
  const comesTo = async (wanted, why) => { let now; for (let waited = 0; waited < 60; waited += 1) { now = await state(); if (JSON.stringify(now) === JSON.stringify(wanted)) return; await new Promise((resolve) => setTimeout(resolve, 50)); } assert.deepEqual(now, wanted, why); };
  assert.match(await look(), /Fruit/);
  await comesTo([true, 1, true], 'at work');
  await panel.close();
  await comesTo([false, 1, true], 'the panel is closed: only the tab that is worked is attached');
  assert.match(await look(), /Fruit/, 'the work goes on');
  await comesTo([false, 1, true], 'and nothing more is held');
  await links.of(USER, computer.id).call({ type: 'mark', mark: 'need' });
  await comesTo([false, 0, true], 'the person is waited for: nothing is attached');
  await links.of(USER, computer.id).call({ type: 'mark', mark: '' });
  assert.match(await look(), /Fruit/);
  // (The end of a reply of another chat changes nothing.)
  await links.of(USER, computer.id).call({ type: 'end', mark: 'done', conversation: 'another' });
  await comesTo([false, 1, true], 'still at work');
  await shop.close();
  await comesTo([false, 0, false], 'the tab was closed: the work is over');
  for (let waited = 0; waited < 40 && !loader.endedByUser; waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(loader.endedByUser, true);
  assert.match(await look(), /ended the browser/);
  await loader.releaseUnused();
}));
