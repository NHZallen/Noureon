import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { saveKey } from '../helpers/browser/app.js';
import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The two holds of a phone in the built site, with real touches (and Chromium's fake microphone): the line of the message box held records, and letting go on the left puts the words in the box,
// on the right sends them; the send button held offers how much to think. And the pull at the end of a chat that opens a new one. A short press stays what it was. `npm run test:browser`.

const dist = new URL('../../dist/', import.meta.url).pathname;
let site;
let browser;

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'dist/ is missing: run `npm run build` first');
  site = await serveDist(dist);
  browser = await launchBrowser({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
}, { timeout: 60_000 });

after(async () => {
  await browser?.close();
  await site?.close();
});

const sse = (payload) => `data: ${JSON.stringify(payload)}\n\n`;
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

test('on a phone the box is held to speak and the send button is held to choose how much to think', async () => {
  const context = await browser.newContext({ locale: 'zh-TW', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await context.grantPermissions(['microphone'], { origin: new URL(site.url).origin });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  const replies = [];
  // The microphone was never had on this page, as far as it can tell (a phone that asks each time it is loaded).
  await context.addInitScript(() => {
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (what) => (what?.name === 'microphone' ? Promise.resolve({ state: 'prompt' }) : query(what));
  });
  await context.route((url) => !url.href.startsWith(site.url) && !url.href.startsWith('data:') && !url.href.startsWith('blob:'), (route) => route.abort());
  await context.route('https://openrouter.ai/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.url().includes('/decisions')) return route.fulfill({ status: 503, headers: cors, body: '{}' });
    if (request.url().includes('/audio/transcriptions')) return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ text: '明天天气' }) });
    if (request.url().includes('/chat/completions') && !/concise title|標題/i.test(request.postData() || '')) replies.push(JSON.parse(request.postData()));
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `${sse({ choices: [{ delta: { content: '好的。' } }] })}${sse({ choices: [{ delta: {}, finish_reason: 'stop' }] })}data: [DONE]\n\n` });
  });
  try {
    await page.goto(site.url, { waitUntil: 'networkidle' });
    await page.fill('#username-input', 'holds');
    await page.fill('#password-input', 'correct horse battery');
    await page.click('#register-btn');
    await page.waitForSelector('#app-container.visible');
    await page.click('#close-latest-update-modal-btn');
    // (The key and the model are set in a computer's window.)
    await page.setViewportSize({ width: 1280, height: 844 });
    await saveKey(page);
    await page.click('#model-picker-btn');
    await page.locator('.mp-row', { hasText: 'Claude Opus 5.6' }).first().click();
    await page.waitForTimeout(1500);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#app-container.visible');
    await page.click('#close-latest-update-modal-btn').catch(() => {});
    await page.waitForSelector('.voice-mic', { state: 'visible' });
    // The phone's question about the microphone is held back until it is answered.
    await page.evaluate(() => {
      const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      const waiting = [];
      window.__allow = () => waiting.splice(0).forEach((go) => go());
      navigator.mediaDevices.getUserMedia = (constraints) => new Promise((resolve, reject) => waiting.push(() => ask(constraints).then(resolve, reject)));
      window.__restore = () => { navigator.mediaDevices.getUserMedia = ask; };
    });
    // (Where the sound goes is agreed to once, by the microphone's press: the row with buttons then says what it waits for.)
    await page.tap('.voice-mic');
    await page.waitForSelector('#custom-dialog-modal.visible');
    await page.locator('#custom-dialog-buttons button').last().tap();
    await page.waitForSelector('.voice-bar.is-waiting .voice-status', { state: 'visible' });
    assert.match(await page.locator('.voice-status').innerText(), /麥克風/);
    await page.tap('.voice-cancel');
    await page.waitForSelector('.voice-bar', { state: 'detached' });
    await page.waitForTimeout(800);

    const cdp = await context.newCDPSession(page);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const middle = async (selector) => { const box = await page.locator(selector).first().boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, left: box.x }; };
    const words = () => page.evaluate(() => document.querySelector('#message-input').value);
    // (Long enough for the fake microphone to make some sound.)
    const hold = async (x, y, ms = 900) => { await touch('touchStart', x, y); await page.waitForTimeout(ms); };

    // Held while the microphone is still asked for, and let go to answer: the box comes back (no row with buttons is left), and once allowed it says to hold again.
    let line = await middle('.input-wrapper');
    await hold(line.left + 120, line.y);
    await touch('touchEnd');
    await page.waitForSelector('.voice-bar', { state: 'detached' });
    assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'message-input');
    await page.evaluate(() => window.__allow());
    await page.getByText('麥克風可以用了').waitFor();
    assert.equal(await page.locator('.voice-bar').count(), 0);
    await page.evaluate(() => window.__restore());
    await page.waitForTimeout(800);

    // Held on the left: the words are put in the box, nothing is sent, no keyboard.
    line = await middle('.input-wrapper');
    await hold(line.left + 120, line.y, 1800);
    await page.waitForSelector('.voice-bar.is-hold[data-aim="stop"]');
    await touch('touchMove', line.left + line.width - 60, line.y);
    await page.waitForSelector('.voice-bar.is-hold[data-aim="send"]');
    await touch('touchMove', line.left + 80, line.y);
    await touch('touchEnd');
    await page.waitForSelector('.voice-bar', { state: 'detached' });
    assert.equal(await words(), '明天天氣');
    assert.equal(replies.length, 0);
    assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'message-input');

    // Held on the right: the words go.
    await page.fill('#message-input', '');
    await page.evaluate(() => document.activeElement?.blur());
    await page.waitForTimeout(900);
    line = await middle('.input-wrapper');
    await hold(line.left + line.width - 90, line.y, 1800);
    await touch('touchEnd');
    await page.waitForFunction(() => document.querySelector('#chat-container')?.innerText.includes('好的。'));
    assert.match(JSON.stringify(replies.at(-1).messages.at(-1).content), /明天天氣/);

    // A short press types in the box: the words over it take the finger (no field, so a phone raises no glass), and the tap puts the caret in it.
    await page.evaluate(() => document.activeElement?.blur());
    await page.waitForTimeout(900);
    line = await middle('.input-wrapper');
    assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className, line), 'composer-ask');
    await page.touchscreen.tap(line.x, line.y);
    await page.waitForFunction(() => document.activeElement?.id === 'message-input');
    assert.equal(await page.locator('.voice-bar').count(), 0);

    // Send held: the levels; let go beside them and they stay; the cross closes.
    await page.keyboard.type('京都三天');
    await page.waitForTimeout(500);
    let send = await middle('#submit-btn');
    const before = replies.length;
    await hold(send.x, send.y);
    await page.waitForSelector('.sd-root');
    const rowY = (index) => page.evaluate((at) => { const rect = document.querySelectorAll('.sd-row')[at].getBoundingClientRect(); return rect.y + rect.height / 2; }, index);
    await touch('touchMove', send.x, await rowY(0));
    await page.waitForSelector('.sd-row.is-aim');
    await touch('touchMove', 30, await rowY(1));
    await touch('touchEnd');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.sd-root').count(), 1);
    assert.equal(replies.length, before);
    await page.tap('.sd-close');
    await page.waitForSelector('.sd-root', { state: 'detached' });
    assert.equal(await words(), '京都三天');

    // Slid to the top and let go: sent, with the most thinking of the model, which its button then says.
    send = await middle('#submit-btn');
    await hold(send.x, send.y);
    await touch('touchMove', send.x, await rowY(0));
    await touch('touchEnd');
    await page.waitForFunction(() => !document.querySelector('.sd-root') && document.querySelector('#message-input').value === '');
    await page.waitForTimeout(800);
    assert.equal(replies.length > before, true);
    assert.equal(replies.at(-1).reasoning.effort, 'max');
    assert.equal(await page.evaluate(() => document.querySelector('.mp-depth-trigger-value').textContent), '極致');

    // The chat pulled on at its end: a ring, full a disc. A finger that goes back leaves the chat as it is; let go when it is full, a new chat is open and is typed in.
    await page.waitForFunction(() => !document.querySelector('.ledger-row.is-running') && document.querySelectorAll('#message-list .model-message').length === 2);
    await page.waitForTimeout(1500);
    // (The message box goes back to one line first: the room under the last question grows with it, so the end is only then where it stays.)
    await page.evaluate(() => { document.activeElement?.blur(); });
    await page.waitForTimeout(400);
    await page.evaluate(() => { const chat = document.getElementById('chat-container'); chat.scrollTop = chat.scrollHeight; });
    const pullTo = async (from, till) => { for (let y = from; from > till ? y >= till : y <= till; y += from > till ? -12 : 12) { await touch('touchMove', 200, y); await page.waitForTimeout(12); } };
    const ring = () => page.evaluate(() => { const node = document.querySelector('.pn'); return [Number(node.style.opacity) > 0.9, node.classList.contains('is-full'), node.innerText]; });
    await touch('touchStart', 200, 620);
    await pullTo(608, 520);
    assert.deepEqual(await ring(), [true, false, '新對話']);
    // (The chat may be given more range at its end under the finger, reader-scroll-guard.js: the ring goes on from where it is.)
    await page.evaluate(() => {
      const chat = document.getElementById('chat-container');
      const room = (Number.parseFloat(chat.style.getPropertyValue('--end-room')) || 0) + 30;
      chat.style.setProperty('--end-room', `${room}px`);
      let block = chat.querySelector(':scope > [data-end-room]');
      if (!block) chat.append(block = Object.assign(document.createElement('div'), { }));
      block.setAttribute('data-end-room', '');
      block.style.height = `${room}px`;
    });
    // (Not yet full where it was before: the way is long on purpose, so that it is not done by the way.)
    await pullTo(508, 440);
    assert.deepEqual(await ring(), [true, false, '新對話']);
    await pullTo(428, 340);
    assert.deepEqual(await ring(), [true, true, '新對話']);
    await pullTo(352, 460);
    assert.deepEqual(await ring(), [true, false, '新對話']);
    await pullTo(448, 340);
    assert.deepEqual(await ring(), [true, true, '新對話']);
    await pullTo(352, 640);
    await touch('touchEnd');
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#message-list .model-message').count(), 2);
    await page.evaluate(() => { const chat = document.getElementById('chat-container'); chat.scrollTop = chat.scrollHeight; });
    await touch('touchStart', 200, 620);
    await pullTo(608, 340);
    await touch('touchEnd');
    await page.waitForFunction(() => !document.querySelector('#message-list .model-message') && document.activeElement?.id === 'message-input');
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
}, { timeout: 90_000 });
