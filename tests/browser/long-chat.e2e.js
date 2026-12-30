import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// A long chat in the built site, opened from the menu of a phone (runtime/messages/waiting-messages.js): what is seen is there at once, those around it come a moment later, the
// others as the reader comes near them, and nothing on the screen moves while they do.

const dist = new URL('../../dist/', import.meta.url).pathname;
const COUNT = 160;

let site;
let browser;
let page;
const problems = [];

const chats = () => {
  const at = '2026-12-01T00:00:00.000Z';
  const answer = (index) => `## Part ${index}\n\n${'Some words about it. '.repeat(20)}\n\n| a | b |\n|---|---|\n| ${index} | x |\n\n\`\`\`js\nconst n = ${index};\n\`\`\``;
  return ['long', 'other'].map((id) => ({ id: `chat-${id}`, title: `The ${id} chat`, model: 'gemini-helium', createdAt: at, lastUpdatedAt: at, messages: Array.from({ length: COUNT }, (_, index) => ({ role: index % 2 ? 'model' : 'user', parts: [{ text: index % 2 ? answer(index) : `Question ${index} of ${id}` }], createdAt: at })) }));
};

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
  await page.fill('#username-input', 'long');
  await page.fill('#password-input', 'correct horse battery');
  await page.click('#register-btn');
  await page.waitForSelector('#app-container.visible');
  await page.click('#close-latest-update-modal-btn');
  // The workspace of an older version is put in: the page takes it over at the next start.
  await page.evaluate(async (json) => {
    const db = await new Promise((done) => { const open = indexedDB.open('ChatAppDB'); open.onsuccess = () => done(open.result); });
    const store = db.transaction('keyValue', 'readwrite').objectStore('keyValue');
    const keys = await new Promise((done) => { const all = store.getAllKeys(); all.onsuccess = () => done(all.result); });
    for (const key of keys.filter((key) => String(key).startsWith('chatWS2:'))) store.delete(key);
    store.put({ key: 'chatAppData_v8.6_long', value: json });
    await new Promise((done) => { store.transaction.oncomplete = done; });
  }, JSON.stringify({ conversations: chats(), folders: [], astras: [], personalMemories: [] }));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#app-container.visible');
  await page.waitForTimeout(800);
}, { timeout: 90_000 });

after(async () => {
  await browser?.close();
  await site?.close();
});

const open = async (id) => {
  await page.locator('#menu-toggle-btn').tap();
  await page.waitForTimeout(500);
  await page.locator(`#sidebar [data-id="chat-${id}"]`).first().tap();
};
const look = () => page.evaluate(() => {
  const chat = document.querySelector('#chat-container');
  const items = [...document.querySelectorAll('#message-list > .message-item')];
  const drawn = items.filter((item) => !item.hidden).map((item) => Number(item.dataset.messageIndex));
  return { count: items.length, drawn, gaps: drawn.filter((number, at) => at && number !== drawn[at - 1] + 1).length, above: chat.scrollTop / chat.clientHeight, fromEnd: Math.round(chat.scrollHeight - chat.scrollTop - chat.clientHeight) };
});
/** The chat has what it needs for now. */
const still = () => page.evaluate(() => new Promise((done) => {
  const count = () => document.querySelectorAll('#message-list > .message-item[hidden]').length;
  let last = count();
  let since = performance.now();
  const next = () => {
    if (count() !== last) { last = count(); since = performance.now(); }
    if (performance.now() - since > 900) done(last);
    else setTimeout(next, 60);
  };
  next();
}));
/** Looks at every picture until `stop`: whether something was seen in the middle of the chat, and how far what is seen went from one picture to the next when nobody scrolled. */
const watch = () => page.evaluate(() => {
  const chat = document.querySelector('#chat-container');
  const report = { pictures: 0, empty: 0, moved: 0, far: 0 };
  let seen = null;
  let place = 0;
  let quiet = 0;
  chat.addEventListener('touchstart', () => { report.touching = true; }, { passive: true });
  chat.addEventListener('touchend', () => { report.touching = false; }, { passive: true });
  const next = () => {
    if (window.stopWatching) return;
    const box = chat.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    const now = [...document.querySelectorAll('#message-list > .message-item:not([hidden])')].find((item) => { const { top: start, bottom } = item.getBoundingClientRect(); return start - 24 <= middle && bottom + 24 >= middle; });
    report.pictures += 1;
    if (!now) report.empty += 1;
    if (seen?.isConnected) {
      const step = Math.abs(seen.getBoundingClientRect().top - place);
      report.far = Math.max(report.far, Math.round(step));
      // (At rest: the picture before did not move either, and no finger is down.)
      if (quiet > 4 && !report.touching && step > 1) report.moved = Math.max(report.moved, step);
      quiet = step < 0.5 ? quiet + 1 : 0;
    }
    seen = now || null;
    place = now?.getBoundingClientRect().top || 0;
    requestAnimationFrame(next);
  };
  window.stopWatching = false;
  window.watched = report;
  next();
});
const watched = () => page.evaluate(() => { window.stopWatching = true; return window.watched; });
/** A flick of a finger over most of the screen (down: `way` 1, what is above comes), after which the chat coasts. */
let hand;
const flick = async (way) => {
  hand ||= await page.context().newCDPSession(page);
  const touch = (type, y) => hand.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 190, y }] });
  await touch('touchStart', 380 - way * 200);
  for (let step = -160; step <= 200; step += 40) await touch('touchMove', 380 + way * step);
  await touch('touchEnd');
};

test('a long chat is shown at its end with what is seen, what is around it comes without moving it, and the rest waits', { timeout: 60_000 }, async () => {
  const pictures = page.evaluate(() => new Promise((done) => {
    const seen = [];
    const until = performance.now() + 3500;
    const next = () => {
      const items = [...document.querySelectorAll('#message-list > .message-item')];
      if (items.length > 10) seen.push([items.filter((item) => item.hidden).length, Math.round(items.at(-1).getBoundingClientRect().bottom)]);
      if (performance.now() > until) done(seen);
      else requestAnimationFrame(next);
    };
    next();
  }));
  await open('long');
  const seen = await pictures;
  assert.ok(seen[0][0] > COUNT - 12, `only the end is drawn at first: ${seen[0][0]} of ${COUNT} wait`);
  // (The first picture is taken before the chat was sent to its end.)
  const places = [...new Set(seen.slice(2).map(([, place]) => place))];
  assert.ok(Math.max(...places) - Math.min(...places) <= 3, `the end stays where it is: ${places.join(' ')}`);
  await still();
  const end = await look();
  assert.equal(end.count, COUNT);
  assert.ok(end.above >= 10 && end.above < 12, `ten screens above: ${end.above.toFixed(1)}`);
  assert.ok(end.drawn.length < COUNT / 2 && end.gaps === 0, `${end.drawn.length} of ${COUNT} are drawn`);
});

test('scrolled up with a finger to its first message, there is always something to see and nothing jumps', { timeout: 120_000 }, async () => {
  await watch();
  let at = await look();
  for (let turn = 0; turn < 120 && (at.drawn[0] > 0 || at.above > 0.05); turn += 1) {
    await flick(1);
    await page.waitForTimeout(turn % 4 === 3 ? 900 : 60);
    at = await look();
  }
  const seen = await watched();
  assert.equal(at.drawn[0], 0, `the first message is reached: ${JSON.stringify({ first: at.drawn[0], above: at.above })}`);
  assert.equal(at.drawn.length, COUNT);
  assert.equal(seen.empty, 0, JSON.stringify(seen));
  assert.ok(seen.moved <= 1, `what is read stays where it is: ${JSON.stringify(seen)}`);
  assert.equal(await page.locator('#message-list > .message-item').first().textContent().then((text) => text.includes('Question 0 of long')), true, 'the first one has its words');
});

test('a jump to an early message draws what is around it, and on the way back down the chat is whole', { timeout: 120_000 }, async () => {
  await open('other');
  await still();
  const jump = await page.evaluate(async () => {
    const row = () => document.querySelector('#history-sidebar-list [data-message-index="20"]');
    document.querySelector('#history-panel-toggle-btn').click();
    while (!row()) await new Promise((done) => { requestAnimationFrame(done); });
    const count = () => document.querySelectorAll('#message-list > .message-item[hidden]').length;
    const before = count();
    row().click();
    return [before, count()];
  });
  assert.ok(jump[0] - jump[1] >= 3 && jump[0] - jump[1] < 40, `only what is around it: ${jump}`);
  const isThere = () => { const { top } = document.querySelector('#message-list > [data-message-index="20"]').getBoundingClientRect(); return top > 0 && top < 300; };
  await page.waitForFunction(isThere);
  await still();
  assert.ok(await page.evaluate(isThere), 'and it stays there while more comes above and below it');
  let at = await look();
  assert.equal(at.gaps, 1);
  assert.ok(at.drawn[0] < 20);

  await watch();
  for (let turn = 0; turn < 120 && at.fromEnd > 20; turn += 1) {
    await flick(-1);
    await page.waitForTimeout(turn % 4 === 3 ? 900 : 60);
    at = await look();
  }
  const seen = await watched();
  assert.ok(at.fromEnd <= 20, `the end is reached: ${at.fromEnd}`);
  assert.equal(at.gaps, 0, 'nothing was passed over');
  assert.equal(seen.empty, 0, JSON.stringify(seen));
  assert.ok(seen.moved <= 1, JSON.stringify(seen));
});

test('from far up, the button goes to the end, and another chat takes the place of one that was still coming', { timeout: 60_000 }, async () => {
  await page.evaluate(() => document.querySelector('#history-sidebar-list [data-message-index="60"]')?.click());
  await page.waitForTimeout(1500);
  await open('long');
  await still();
  await page.evaluate(() => { document.querySelector('#history-sidebar-list [data-message-index="4"]').click(); });
  await page.waitForFunction(() => { const { top } = document.querySelector('#message-list > [data-message-index="4"]').getBoundingClientRect(); return top > 0 && top < 300; });
  await still();
  await page.locator('#scroll-to-bottom-btn').tap();
  await page.waitForFunction(() => { const chat = document.querySelector('#chat-container'); return chat.scrollHeight - chat.scrollTop - chat.clientHeight < 20; });
  await still();
  const at = await look();
  assert.ok(at.fromEnd < 20, `and stays there: ${at.fromEnd}`);
  assert.ok(at.gaps === 1 && at.drawn.length < COUNT, 'what was passed on the way is not drawn for it');

  await open('other');
  await page.waitForFunction(() => document.querySelectorAll('#message-list > .message-item[hidden]').length > 20);
  await open('long');
  await page.waitForFunction(() => [...document.querySelectorAll('.user-message')].some((item) => item.textContent.includes('of long')));
  await still();
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.user-message')].filter((item) => item.textContent.includes('of other')).length), 0, 'no message of the one before is among them');
  assert.deepEqual(problems, []);
});
