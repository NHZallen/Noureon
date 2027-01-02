// The interface of the side panel in the real extension around the real page (docs/superpowers/specs/2027-01-02-browser-extension-design.md): the built app, a local account, a made-up model.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';

import { buildExtension } from '../../scripts/build-extension.mjs';
import { saveKey } from '../helpers/browser/app.js';
import { findChromium } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

test('the panel: the page beside it, its full pages, a message with that page above it, and the chats', { timeout: 90_000 }, async () => {
  const headersOf = JSON.parse(await readFile('vercel.json', 'utf8')).headers;
  const pick = (find) => Object.fromEntries(headersOf.find(find).headers.filter(({ key }) => !/Transport|Reporting/.test(key)).map(({ key, value }) => [key.toLowerCase(), value]));
  const [general, panelOnly] = [pick(({ source }) => source.includes('space-frame') && source.includes('?!')), pick(({ source }) => source === '/panel')];
  const site = await serveDist('dist/', { headers: (pathname) => (pathname === '/panel' ? panelOnly : general) });
  const shop = createServer((request, response) => { response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); response.end(`<!doctype html><title>${request.url === '/mail' ? 'Inbox' : 'Winter sale'}</title><h1>Bowls</h1>`); });
  await new Promise((resolve) => shop.listen(0, '127.0.0.1', resolve));
  const shopUrl = `http://shop.localhost:${shop.address().port}`;
  const folder = await mkdtemp(path.join(os.tmpdir(), 'noureon-panel-'));
  const out = await buildExtension({ site: site.url, api: site.url, out: path.join(folder, 'built'), forTests: true });
  const context = await chromium.launchPersistentContext(path.join(folder, 'profile'), { executablePath: findChromium(), headless: false, viewport: { width: 1280, height: 800 }, locale: 'en-US', args: ['--headless=new', '--no-sandbox', `--disable-extensions-except=${out}`, `--load-extension=${out}`] });
  try {
    await context.route((url) => /^https?:/.test(url.href) && !url.href.startsWith(site.url) && !url.hostname.endsWith('localhost'), (route) => route.abort());
    await context.route('https://openrouter.ai/**', (route) => {
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const answer = [{ choices: [{ delta: { content: `Three bowls are cheaper.\n\nhttps://shop.test/${'bowls'.repeat(30)}\n\n| Bowl | Price | Was | Made in |\n| --- | --- | --- | --- |\n| Celadon | 1,280 | 1,680 | Yingge |` } }] }, { choices: [{ delta: {}, finish_reason: 'stop' }] }];
      return route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'text/event-stream' }, body: `${answer.map((piece) => `data: ${JSON.stringify(piece)}\n\n`).join('')}data: [DONE]\n\n` });
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const top = context.pages()[0];
    top.setDefaultTimeout(15_000);
    await top.goto(site.url, { waitUntil: 'networkidle' });
    await top.fill('#username-input', 'ann');
    await top.fill('#password-input', 'correct horse battery');
    await top.click('#register-btn');
    await top.waitForSelector('#app-container.visible');
    await top.click('#close-latest-update-modal-btn');
    await saveKey(top);
    await top.click('#model-picker-btn');
    await top.getByText(/OpenRouter · Vision/).first().click();
    const mail = await context.newPage();
    await mail.goto(`${shopUrl}/mail`);
    const page = await context.newPage();
    await page.goto(`${shopUrl}/`);
    // (A side panel opens only for a person's press: here it is a window beside the one it belongs to.)
    const windowId = await worker.evaluate(async () => (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id);
    const [panel] = await Promise.all([context.waitForEvent('page'), worker.evaluate((id) => { void chrome.windows.create({ url: `panel.html#${id}`, type: 'popup', width: 440, height: 860 }); }, windowId)]);
    await panel.setViewportSize({ width: 420, height: 800 });
    const app = panel.frameLocator('#app');
    const title = app.locator('.pn-top .pn-t');
    const sheet = app.locator('.pn-sheet');
    await app.locator('.pn-page').waitFor({ timeout: 20_000 });
    assert.match(await app.locator('.pn-hello').innerText(), /on this page\?\s+Winter sale\s+shop\.localhost/);
    assert.equal(await app.locator('#sidebar').isVisible(), false, 'nothing of the website around the chat');

    // Each menu is a page with a name; Esc and the cross leave it, and one opened from another goes back to that one.
    await app.locator('#chat-workspace').getByRole('button', { name: 'Attach', exact: true }).click();
    await sheet.locator('.pn-li', { hasText: 'Inbox' }).click();
    assert.equal(await sheet.getByText('council', { exact: false }).count(), 0);
    await panel.keyboard.press('Escape');
    assert.deepEqual(await app.locator('.pn-chip .pn-el').allInnerTexts(), ['Inbox', 'Winter sale']);
    await app.locator('#chat-workspace').getByTitle('Permission mode').click();
    await sheet.getByRole('radio', { name: /Ask every step/ }).click();
    assert.equal((await sheet.innerText()).trim().split(/\n+/).join(' | '), 'Permission mode | Ask every step | Automatic | Never ask');
    await sheet.getByLabel('Close').click();
    assert.equal(await sheet.count(), 0);
    assert.match(await app.locator('#chat-workspace').getByTitle('Permission mode').innerText(), /Ask every step/);

    // "/" in an account without skills of the cloud does not hang the page; "@" has the tabs first.
    await app.locator('#message-input').click();
    await panel.keyboard.type('/');
    await app.locator('#skill-slash-menu .pn-hd').waitFor();
    await panel.keyboard.press('Escape');
    await panel.keyboard.press('Backspace');
    await panel.keyboard.type('@');
    assert.match(await app.locator('#cli-mention-menu .cli-menu-item').nth(1).innerText(), /Inbox|Winter sale/);
    await panel.keyboard.press('Escape');
    await panel.keyboard.press('Backspace');

    // What is marked on the page is taken along when the person comes over to the panel; taken out, it stays out.
    await page.evaluate(() => getSelection().selectAllChildren(document.querySelector('h1')));
    const comeOver = () => app.locator('body').evaluate(() => window.dispatchEvent(new Event('focus')));
    await comeOver();
    await app.locator('#quote-inquiry-text').getByText('Bowls').waitFor();
    await app.locator('.quote-inquiry-remove').click();
    await comeOver();
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(await app.locator('#quote-inquiry-bar').isVisible(), false);

    await app.getByText('Sum up this page').click();
    await app.getByText('Three bowls are cheaper.').waitFor();
    assert.equal(await app.locator('.pn-beside').innerText(), 'Winter sale');
    // A long address breaks: the reply never slides sideways under its buttons.
    assert.deepEqual(await app.locator('.model-message .prose').last().evaluate((reply) => [reply.scrollWidth <= reply.clientWidth, getComputedStyle(reply).overflowX]), [true, 'visible']);
    assert.equal(await app.locator('#browser-agent-indicator').count(), 0);
    // The buttons of the person's own message have a place of their own: under the steps of the reply they were gone before the mouse was on them (Allen's recording of 2027-01-03).
    assert.ok(await app.locator('.user-message-actions').last().evaluate((buttons) => buttons.getBoundingClientRect().height >= 28 && buttons.getBoundingClientRect().bottom <= document.querySelector('.model-message').getBoundingClientRect().top + 1));
    // The pictures of the steps: the last three of them at the end of the line that stands for the steps, and a press shows them large, one after the other.
    const shots = Array.from({ length: 5 }, (_, at) => `00000000-0000-4000-8000-00000000000${at}`);
    await worker.evaluate(async (names) => {
      const canvas = new OffscreenCanvas(64, 36);
      canvas.getContext('2d').fillRect(0, 0, 64, 36);
      const data = `data:image/webp;base64,${btoa(String.fromCharCode(...new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp' })).arrayBuffer())))}`;
      await chrome.storage.local.set(Object.fromEntries(names.map((name) => [`picture:${name}`, data])));
    }, shots);
    await app.locator('.message-item').last().evaluate((item, names) => {
      item.insertAdjacentHTML('afterbegin', `<details class="sandbox-run-details"><summary class="sandbox-run-summary">Worked</summary><div>${names.map((name, at) => `<div class="ledger-row" data-kind="own-look" data-shot="${name}"><div class="ledger-row-head"><span class="ledger-label">Step ${at + 1}</span></div></div>`).join('')}</div></details>`);
    }, shots);
    const strip = app.locator('.sandbox-run-summary .pn-strip');
    await strip.waitFor();
    assert.deepEqual([await strip.innerText(), await strip.locator('.pn-shot').count()], ['+2', 3]);
    await strip.locator('.pn-shot').first().click();
    await app.locator('.pv-title').getByText('3 / 5 · Step 3').waitFor();
    await panel.keyboard.press('ArrowRight');
    await app.locator('.pv-title').getByText('4 / 5 · Step 4').waitFor();
    await panel.keyboard.press('Escape');
    await app.locator('.pv').waitFor({ state: 'detached' });
    await title.click();
    assert.match(await sheet.innerText(), /This chat[\s\S]*Delete chat/);
    await panel.keyboard.press('Escape');
    await app.locator('#chat-workspace').getByRole('button', { name: 'New chat', exact: true }).click();
    await app.locator('.pn-hi').waitFor();
    await app.locator('#chat-workspace').getByRole('button', { name: 'History', exact: true }).click();
    await sheet.locator('.pn-li').first().click();
    await app.getByText('Three bowls are cheaper.').waitFor();
    assert.equal(await app.locator('.pn-beside').innerText(), 'Winter sale', 'kept with the message');
  } finally {
    await context.close();
    await site.close();
    shop.closeAllConnections();
    shop.close();
    await rm(folder, { recursive: true, force: true });
  }
});
