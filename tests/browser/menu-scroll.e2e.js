import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { spaceDocument } from '../../src/app/ui/spaces/space-bridge.js';
import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The left menu of a phone follows the finger without asking the page first (NOU-283), and what is pinned in it can still be held and put in another order.

const dist = new URL('../../dist/', import.meta.url).pathname;
let site;
let browser;
let page;
let cdp;
const problems = [];
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

const until = async (selector) => { for (let turn = 0; turn < 80 && !await page.evaluate((selector) => Boolean(document.querySelector(selector)), selector); turn += 1) await pause(100); };

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'dist/ is missing: run `npm run build` first');
  site = await serveDist(dist);
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-TW', viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
  await context.route((url) => !url.href.startsWith(site.url) && !/^(data|blob):/.test(url.href), (route) => route.abort());
  page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.goto(site.url, { waitUntil: 'networkidle' });
  await page.fill('#username-input', 'menu');
  await page.fill('#password-input', 'correct horse battery');
  await page.click('#register-btn');
  await page.waitForSelector('#app-container.visible');
  await page.click('#close-latest-update-modal-btn');
  const at = '2026-12-01T00:00:00.000Z';
  const conversations = Array.from({ length: 60 }, (_, index) => ({ id: `chat-${index}`, title: `Chat number ${index}`, model: 'gemini-helium', createdAt: at, lastUpdatedAt: at, pinned: index < 4, messages: [{ role: 'user', parts: [{ text: `Question ${index}` }], createdAt: at }] }));
  await page.evaluate(async (json) => {
    const db = await new Promise((done) => { const open = indexedDB.open('ChatAppDB'); open.onsuccess = () => done(open.result); });
    const store = db.transaction('keyValue', 'readwrite').objectStore('keyValue');
    const keys = await new Promise((done) => { const all = store.getAllKeys(); all.onsuccess = () => done(all.result); });
    for (const key of keys.filter((key) => String(key).startsWith('chatWS2:'))) store.delete(key);
    store.put({ key: 'chatAppData_v8.6_menu', value: json });
    await new Promise((done) => { store.transaction.oncomplete = done; });
  }, JSON.stringify({ conversations, folders: [], astras: [], personalMemories: [] }));
  await page.reload({ waitUntil: 'networkidle' });
  // (From here on only `page.evaluate`: whatever finds an element for the driver of the browser puts a listener of the driver on the page, one that may stop a finger.)
  await until('#app-container.visible');
  cdp = await context.newCDPSession(page);
  await page.evaluate(() => document.querySelector('#menu-toggle-btn').click());
  await until('#sidebar.open');
  await pause(600);
}, { timeout: 60_000 });

after(async () => {
  await browser?.close();
  await site?.close();
});

const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
const middle = (selector, at = 0) => page.evaluate(([selector, at]) => { const { left, top, width, height } = document.querySelectorAll(selector)[at].getBoundingClientRect(); return { x: left + width / 2, y: top + height / 2 }; }, [selector, at]);
const scrolled = () => page.evaluate(() => document.querySelector('#sidebar > .scroll-area').scrollTop);
const pinned = () => page.evaluate(() => [...document.querySelectorAll('#pins-list .pins-item')].map((item) => item.dataset.id));
/** A finger moves up from there: how the browser marked the events that decide whether it scrolls. (`cancelable`: it waited for the page's answer.) */
const swipe = async ({ x, y }) => {
  await page.evaluate(() => {
    window.marks = [];
    window.mark = (event) => window.marks.push(event.cancelable);
    for (const type of ['touchstart', 'touchmove']) window.addEventListener(type, window.mark, { capture: true, passive: true });
  });
  await touch('touchStart', x, y);
  for (let step = 1; step <= 10; step += 1) { await touch('touchMove', x, y - step * 14); await pause(16); }
  await touch('touchEnd');
  await pause(300);
  return page.evaluate(() => { for (const type of ['touchstart', 'touchmove']) window.removeEventListener(type, window.mark, { capture: true }); return window.marks; });
};

// From a chat in the middle, from what is pinned, and from the last row that is seen, which lies over the message box.
test('the menu scrolls under a finger at once, without waiting for the page', { timeout: 40_000 }, async () => {
  for (const [selector, block] of [['#pins-list .pins-item', 'center'], ['#sidebar [data-id="chat-9"]', 'center'], ['#sidebar [data-id="chat-30"]', 'end']]) {
    await page.evaluate(([selector, block]) => document.querySelector(selector).scrollIntoView({ block }), [selector, block]);
    await pause(100);
    const from = await scrolled();
    const marks = await swipe(await middle(selector));
    assert.ok(marks.length > 3);
    assert.deepEqual(marks.filter(Boolean), [], `${selector}: the browser asked the page first`);
    assert.ok(await scrolled() > from + 60, `${selector}: it scrolled`);
  }
});

test('a pinned chat that is held follows the finger to another place, and the list stands still meanwhile', { timeout: 40_000 }, async () => {
  await page.evaluate(() => { document.querySelector('#sidebar > .scroll-area').scrollTop = 40; });
  await pause(200);
  const before = await pinned();
  assert.equal(before.length, 4);
  const from = await scrolled();
  const start = await middle('#pins-list .pins-item', 0);
  const end = await middle('#pins-list .pins-item', 2);
  await touch('touchStart', start.x, start.y);
  await pause(330);
  for (let step = 1; step <= 12; step += 1) { await touch('touchMove', start.x, start.y + (end.y - start.y + 6) * step / 12); await pause(20); }
  assert.ok(await page.evaluate(() => Boolean(document.querySelector('.pins-item.is-held')?.style.transform)), 'it is under the finger');
  assert.equal(await scrolled(), from);
  await touch('touchEnd');
  await pause(500);
  assert.deepEqual(await pinned(), [before[1], before[2], before[0], before[3]]);
  // And the list scrolls again.
  await swipe(await middle('#pins-list .pins-item', 2));
  assert.ok(await scrolled() > from + 60);
  assert.deepEqual(problems, []);
});

test('a touch beside the menu puts it away at once, and with it away the message box listens to a finger that holds it again', { timeout: 40_000 }, async () => {
  await touch('touchStart', 360, 400);
  assert.equal(await page.evaluate(() => document.querySelector('#sidebar').classList.contains('open')), false);
  await touch('touchEnd');
  await pause(500);
  assert.equal(await page.evaluate(() => document.activeElement?.id === 'message-input'), false, 'nothing under it was pressed');
  const marks = await swipe(await middle('#input-bar-container .input-wrapper'));
  assert.ok(marks[0], 'the browser asks the page here: holding the box to speak needs it');
  assert.deepEqual(problems, []);
});

test('the small picture of a space under a list does not have the browser wait either, whatever its program listens to', { timeout: 40_000 }, async () => {
  const program = '<!doctype html><html><body style="height:2000px"><script>for (const type of ["touchstart", "touchmove"]) document.body.addEventListener(type, () => {}, { passive: false });</script></body></html>';
  const waited = async (preview) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
    const other = await context.newPage();
    await other.setContent('<iframe style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe><div id="list" style="position:fixed;inset:0;overflow-y:auto;background:#fff"><div style="height:3000px">list</div></div>');
    await other.evaluate((html) => new Promise((done) => {
      window.marks = [];
      for (const type of ['touchstart', 'touchmove']) window.addEventListener(type, (event) => window.marks.push(event.cancelable), { capture: true, passive: true });
      const frame = document.querySelector('iframe');
      frame.srcdoc = html;
      setTimeout(done, 700);
    }), spaceDocument(program, { token: 't', id: 'i', name: 'n', language: 'en', timeZone: 'UTC', data: {}, preview, edges: {} }));
    const own = await context.newCDPSession(other);
    const send = (type, y) => own.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 100, y }] });
    await send('touchStart', 600);
    for (let step = 1; step <= 5; step += 1) { await send('touchMove', 600 - step * 14); await pause(16); }
    await send('touchEnd');
    const marks = await other.evaluate(() => window.marks);
    await context.close();
    return marks.some(Boolean);
  };
  assert.deepEqual([await waited(false), await waited(true)], [true, false]);
});

test('nothing over a row of the menu may stop a finger, for Safari either: it counts its gestures, and what is said of a pointer, among them', { timeout: 20_000 }, async () => {
  const { result } = await cdp.send('Runtime.evaluate', { expression: '(() => { const out = [window]; for (let node = document.querySelector(\'#sidebar [data-id="chat-9"] span\'); node; node = node.parentNode) out.push(node); return out; })()' });
  const { result: fields } = await cdp.send('Runtime.getProperties', { objectId: result.objectId, ownProperties: true });
  const found = [];
  for (const { name, value } of fields.filter((one) => /^\d+$/.test(one.name))) {
    const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: value.objectId });
    // (The pointer that is over something is a mouse's.)
    for (const one of listeners) if (/^(touch|gesture|pointer(down|move|up|cancel))/.test(one.type) && !one.passive) found.push(`${one.type} on ${value.description.slice(0, 40)} (${name})`);
  }
  assert.deepEqual(found, []);
});
