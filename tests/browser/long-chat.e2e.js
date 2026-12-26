import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// A long chat in the built site, opened from the menu of a phone (runtime/messages/waiting-messages.js): what is seen is there at once, the messages above come a moment later, and nothing on the
// screen moves while they do.

const dist = new URL('../../dist/', import.meta.url).pathname;
const COUNT = 60;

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
  return { count: items.length, waiting: items.filter((item) => item.hidden).length, words: items.at(-1)?.textContent.includes('Part'), fromEnd: Math.round(chat.scrollHeight - chat.scrollTop - chat.clientHeight), last: Math.round(items.at(-1)?.getBoundingClientRect().bottom || 0) };
});

test('a long chat is shown at its end with what is seen, and the rest comes without moving it', { timeout: 60_000 }, async () => {
  const pictures = page.evaluate(() => new Promise((done) => {
    const seen = [];
    const until = performance.now() + 6000;
    const next = () => {
      const items = [...document.querySelectorAll('#message-list > .message-item')];
      const waiting = items.filter((item) => item.hidden).length;
      if (items.length > 10) seen.push([waiting, Math.round(items.at(-1).getBoundingClientRect().bottom)]);
      if ((seen.length > 5 && !waiting) || performance.now() > until) done(seen);
      else requestAnimationFrame(next);
    };
    next();
  }));
  await open('long');
  const seen = await pictures;
  assert.ok(seen[0][0] > COUNT - 12, `only the end is drawn at first: ${seen[0][0]} of ${COUNT} wait`);
  assert.equal(seen.at(-1)[0], 0, 'then all of them are there');
  // (The first picture is taken before the chat was sent to its end.)
  const places = [...new Set(seen.slice(2).map(([, place]) => place))];
  assert.ok(Math.max(...places) - Math.min(...places) <= 3, `the end stays where it is: ${places.join(' ')}`);
  const end = await look();
  assert.deepEqual([end.count, end.waiting, end.words], [COUNT, 0, true]);
  assert.equal(await page.locator('#message-list > .message-item').first().textContent().then((text) => text.includes('Question 0')), true, 'the first one has its words');
});

test('a jump to an early message finds it though it was not drawn yet, and another chat takes the place of one that was still coming', { timeout: 60_000 }, async () => {
  await open('other');
  await page.waitForFunction(() => document.querySelectorAll('#message-list > .message-item[hidden]').length > 20);
  const waiting = await page.evaluate(async () => {
    const row = () => document.querySelector('#history-sidebar-list [data-message-index="2"]');
    document.querySelector('#history-panel-toggle-btn').click();
    while (!row()) await new Promise((done) => { requestAnimationFrame(done); });
    const count = () => document.querySelectorAll('#message-list > .message-item[hidden]').length;
    const before = count();
    row().click();
    return [before > 0, count()];
  });
  assert.deepEqual(waiting, [true, 0], 'all of them are drawn for it');
  await page.waitForFunction(() => { const { top } = document.querySelector('#message-list > [data-message-index="2"]').getBoundingClientRect(); return top > 0 && top < 300; });

  await open('long');
  await page.waitForFunction(() => document.querySelectorAll('#message-list > .message-item[hidden]').length > 20);
  await open('other');
  await page.waitForFunction(() => document.querySelector('#message-list > .message-item')?.textContent.includes('of other') && !document.querySelector('#message-list > .message-item[hidden]'));
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('.user-message')].filter((item) => item.textContent.includes('of long')).length), 0, 'no message of the one before is among them');
  assert.deepEqual(problems, []);
});
