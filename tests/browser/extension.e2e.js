// The extension in a real Chromium, from the server to the page and back (docs/superpowers/specs/2027-01-02-browser-extension-design.md): the routes of the server, the panel with the real link of the page in
// it, the background page, and the loader a reply uses. Only the sign-in service and the model are made up.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';

import { buildExtension } from '../../scripts/build-extension.mjs';
import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { createLogger } from '../../server/log.js';
import { createComputerLinks } from '../../server/computers/links.js';
import { createComputerLoader } from '../../server/computers/reply-browser.js';
import { findChromium } from '../helpers/browser/launch.js';

const USER = '123e4567-e89b-12d3-a456-426614174000';
const TOKEN = 'good-token-good-token-good-token';
const SHOP = `<title>Shop</title><h1>Fruit</h1><p><button onclick="document.getElementById('cart').textContent='In the cart: ' + (event.isTrusted ? 'pears' : 'nothing')">Add pears</button> <span id="cart"></span>
<p><label>Your name <input></label><p><label>Card <input autocomplete="cc-number" value="4111222233334444" id="card"></label><p><button onclick="document.title='deleted'">Delete all</button><p><a href="/more" target="_blank">More fruit</a><div style="height:2000px"></div>`;
const PAGES = { '/shop': SHOP, '/more': '<title>More</title><h1>Plums</h1><p>3 left', '/mine': '<title>Mine</title><p>Something private' };

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const html = (response, body) => { response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); response.end(`<!doctype html><meta charset="utf-8">${body}`); };

async function withExtension(run) {
  const links = createComputerLinks({ rejoinMs: 3000 });
  const config = loadConfig({ SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon', SOURCE_COMMIT: 'abc123' });
  const fetchImpl = async (_url, options) => (options.headers.Authorization === `Bearer ${TOKEN}` ? new Response(JSON.stringify({ id: USER }), { status: 200 }) : new Response('{}', { status: 401 }));
  const api = createServer(createApp({ config, fetchImpl, log: createLogger(() => {}), browser: { computers: links, mayUse: async () => true } }));
  const apiPort = await listen(api);
  // The site: a page in the panel that does what the app does there, with the same modules.
  let apiUrl = '';
  const site = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://local');
    if (pathname === '/panel') {
      return html(response, `<title>Panel</title><script type="module">
        import { createPanelLink } from '/src/app/runtime/side-panel/panel-link.js';
        window.link = createPanelLink({ askTicket: async (device) => {
          const answer = await fetch('/ticket', { method: 'POST', body: JSON.stringify({ device }) });
          return answer.ok ? { server: '${apiUrl}', ticket: (await answer.json()).ticket } : null;
        } });</script>`);
    }
    if (pathname === '/ticket') {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const answer = await fetch(`${apiUrl}/v1/computer/ticket`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: Buffer.concat(chunks) });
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
  const context = await chromium.launchPersistentContext(path.join(folder, 'profile'), { executablePath: findChromium(), headless: false, viewport: null, args: ['--headless=new', '--no-sandbox', `--disable-extensions-except=${out}`, `--load-extension=${out}`] });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const shop = context.pages()[0] || await context.newPage();
    await shop.goto(`${base}/shop`);
    const mine = await context.newPage();
    await mine.goto(`${base}/mine`);
    // (A side panel opens only for a person's press; the same page in a tab behind is the same to everything but the eye.)
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${new URL(worker.url()).host}/panel.html`);
    await shop.bringToFront();
    const app = panel.frameLocator('#app');
    await app.locator('html').waitFor({ state: 'attached' });
    const frame = () => panel.frames().find((entry) => entry.url().endsWith('/panel'));
    await assert.doesNotReject(panel.waitForFunction(() => document.getElementById('away').hidden));
    const computer = await frame().evaluate(() => window.link.forReply());
    await run({ base, links, worker, context, shop, mine, panel, computer, frame });
  } finally {
    await context.close();
    await Promise.all([api, site].map((server) => { server.closeAllConnections(); return new Promise((resolve) => server.close(resolve)); }));
    await rm(folder, { recursive: true, force: true });
  }
}

test('a reply asked for in the panel works in the page beside it, in the browser of the person', { timeout: 60_000 }, () => withExtension(async ({ base, links, worker, context, shop, computer }) => {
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
  assert.equal(loader.tools.some((tool) => /login|payment|lend|upload/.test(tool.name)), false);
  const groups = () => worker.evaluate(async () => chrome.tabGroups.query({}));
  assert.deepEqual(await groups(), [], 'nothing of the browser is touched before the model needs it');

  const call = async (name, args = {}) => { const result = await loader.run({ name, args }); return typeof result === 'string' ? result : result.content; };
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
  assert.equal((await groups()).length, 1);
  page = await call('browser_snapshot');
  page = await call('browser_click', { ref: numberOf(page, 'More fruit') });
  assert.match(page, /Plums/);
  const tabs = await call('browser_tabs', { op: 'list' });
  assert.match(tabs, /\/shop/);
  assert.match(tabs, /\/more/);
  assert.doesNotMatch(tabs, /\/mine/);
  assert.match(await call('browser_open', { url: `${base}/more?again` }), /Plums/);
  assert.equal(await shop.title(), 'Shop', 'the page of the person is never taken away');

  await loader.releaseUnused();
  assert.deepEqual(await groups(), []);
  assert.equal(context.pages().some((entry) => entry.url().endsWith('/more?again')), true, 'the tabs stay');
  assert.deepEqual(events.map((event) => [event.event, event.own]), [['ask', true]].filter(() => events.length), 'nothing of a screen or a card is told');
}));

test('the person ends the work with Cancel in the bar of Chrome; a ticket that is over is asked for again', { timeout: 60_000 }, () => withExtension(async ({ links, worker, computer }) => {
  const events = [];
  const start = () => { const loader = createComputerLoader({ links, device: computer.id, page: computer.page, userId: USER, conversationId: 'c1', language: 'en', emit: (event) => events.push(event), ask: null }); loader.prewarm(); return loader; };
  let loader = start();
  assert.match((await loader.run({ name: 'browser_snapshot', args: {} })).content, /Fruit/);
  // (What Chrome says when Cancel is pressed; the button itself is not in the page.)
  await worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true }); tryDetached(tab.id, 'canceled_by_user'); });
  for (let waited = 0; waited < 40 && !loader.endedByUser; waited += 1) await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(loader.endedByUser, true);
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
