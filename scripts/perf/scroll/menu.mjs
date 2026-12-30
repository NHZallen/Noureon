// Whether the lists of a phone wait for the page before they follow the finger, in the built site: `node scripts/perf/scroll/menu.mjs [folder of the build]` (CPU=4, CHATS=150).
// 1. A listener for a finger that may stop it (`passive: false`) makes the browser ask the page before it scrolls anything, and it waits for the answer as long as the page is busy. The browser says so in the
//    event: `cancelable`. (How long it waits cannot be measured here: a browser without a screen hands every touch to the page first, also where nothing listens.) Each such listener on the way is named.
// 2. What keeps the page busy from the press on the menu button until three seconds later: that is how long such a list would wait.
import { launchBrowser } from '../../../tests/helpers/browser/launch.js';
import { serveDist } from '../../../tests/helpers/browser/serve-dist.js';

const dist = process.argv[2] || new URL('../../../dist/', import.meta.url).pathname;
const CPU = Number(process.env.CPU || 4);
const COUNT = Number(process.env.CHATS || 150);
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

const site = await serveDist(dist.endsWith('/') ? dist : `${dist}/`);
const browser = await launchBrowser();
const context = await browser.newContext({ locale: 'zh-TW', viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
await context.route((url) => !url.href.startsWith(site.url) && !/^(data|blob):/.test(url.href), (route) => route.abort());
const page = await context.newPage();
await page.goto(site.url, { waitUntil: 'networkidle' });
await page.fill('#username-input', 'menu');
await page.fill('#password-input', 'correct horse battery');
await page.click('#register-btn');
await page.waitForSelector('#app-container.visible');
await page.click('#close-latest-update-modal-btn');
const at = '2026-12-01T00:00:00.000Z';
const conversations = Array.from({ length: COUNT }, (_, index) => ({
  id: `chat-${index}`, title: `Chat number ${index}`, model: 'gemini-helium', createdAt: at, lastUpdatedAt: at, pinned: index < 4,
  messages: Array.from({ length: 30 }, (_, turn) => ({ role: turn % 2 ? 'model' : 'user', parts: [{ text: turn % 2 ? `## Part\n\n${'Some words. '.repeat(40)}\n\n\`\`\`js\nconst n = ${turn};\n\`\`\`` : `Question ${turn}` }], createdAt: at }))
}));
await page.evaluate(async (json) => {
  const db = await new Promise((done) => { const open = indexedDB.open('ChatAppDB'); open.onsuccess = () => done(open.result); });
  const store = db.transaction('keyValue', 'readwrite').objectStore('keyValue');
  const keys = await new Promise((done) => { const all = store.getAllKeys(); all.onsuccess = () => done(all.result); });
  for (const key of keys.filter((key) => String(key).startsWith('chatWS2:'))) store.delete(key);
  store.put({ key: 'chatAppData_v8.6_menu', value: json });
  await new Promise((done) => { store.transaction.oncomplete = done; });
}, JSON.stringify({ conversations, folders: [], astras: [], personalMemories: [] }));
await page.addInitScript(() => {
  const add = EventTarget.prototype.addEventListener;
  window.holding = [];
  EventTarget.prototype.addEventListener = function (type, run, options) {
    if (/^touch(start|move)$/.test(type) && !(options?.passive ?? [window, document, document.documentElement, document.body].includes(this))) window.holding.push({ node: this, type, from: (new Error().stack.split('\n')[2] || '').trim().replace(/^at |https?:\/\/[^/]+/g, '') });
    return add.call(this, type, run, options);
  };
});
await page.addInitScript(() => {
  window.longTasks = [];
  new PerformanceObserver((list) => list.getEntries().forEach((one) => window.longTasks.push([Math.round(one.startTime), Math.round(one.duration)]))).observe({ type: 'longtask', buffered: true });
});
await page.reload({ waitUntil: 'networkidle' });
// (From here on only `page.evaluate`: whatever finds an element for the driver of the browser puts a listener of the driver on the page, one that may stop a finger.)
const until = async (selector) => { for (let turn = 0; turn < 80 && !await page.evaluate((selector) => Boolean(document.querySelector(selector)), selector); turn += 1) await pause(100); };
await until('#app-container.visible');
await page.waitForTimeout(1500);

const cdp = await context.newCDPSession(page);
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

/** A finger moves up by 120 px from the middle of `selector`: whether the browser had to wait for the page, and for whom. */
const swipe = async (selector, block = 'center') => {
  const [x, y] = await page.evaluate(([selector, block]) => {
    const node = [...document.querySelectorAll(selector)].find((one) => one.getBoundingClientRect().height);
    if (!node) return [];
    node.scrollIntoView({ block });
    const { left, top, width, height } = node.getBoundingClientRect();
    window.touched = [];
    window.lookOn = (event) => window.touched.push([event.type, event.cancelable]);
    for (const type of ['touchstart', 'touchmove']) window.addEventListener(type, window.lookOn, { capture: true, passive: true });
    window.under = document.elementFromPoint(left + width / 2, top + height / 2);
    window.at = [left + width / 2, top + height / 2];
    return window.at;
  }, [selector, block]);
  if (!x) return 'not on the page';
  await touch('touchStart', x, y);
  for (let step = 1; step <= 10; step += 1) { await touch('touchMove', x, y - step * 12); await pause(16); }
  await touch('touchEnd');
  await pause(500);
  return page.evaluate(() => {
    for (const type of ['touchstart', 'touchmove']) window.removeEventListener(type, window.lookOn, { capture: true });
    // (What lies under it counts too: the browser looks at every layer at that point of the screen.)
    const isUnder = (node) => { const box = node.getBoundingClientRect?.(); return Boolean(box) && box.left <= window.at[0] && box.right >= window.at[0] && box.top <= window.at[1] && box.bottom >= window.at[1] && getComputedStyle(node).visibility !== 'hidden'; };
    const waits = window.touched.filter(([type, held], at) => held && (type === 'touchstart' || at === 1)).map(([type]) => type);
    const who = window.holding.filter(({ node }) => node === window || node === document || node.contains?.(window.under) || isUnder(node)).map(({ node, type, from }) => `${type} on ${node === document ? 'document' : node.id || node.className || node.nodeName}: ${from}`);
    return { waits: waits.join(' + ') || 'no', who };
  });
};
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
const out = { cpu: CPU, chats: COUNT };
await page.evaluate(() => document.querySelector('#sidebar [data-id="chat-9"]').click());
await pause(1500);
out.chat = await swipe('#message-list > .message-item:not([hidden]) pre');
const from = await page.evaluate(() => { window.longTasks.length = 0; return performance.now(); });
await page.evaluate(() => document.querySelector('#menu-toggle-btn').click());
await pause(3000);
out.busyAfterOpening = (await page.evaluate(() => window.longTasks)).map(([start, length]) => `${Math.round(start - from)}+${length}`);
out.menuRow = await swipe('#sidebar [data-id="chat-9"]');
out.menuPinned = await swipe('#pins-list .pins-item');
out.menuLastRow = await swipe('#sidebar [data-id="chat-28"]', 'end');
out.menuHeading = await swipe('#sidebar .sidebar-section-header');
await page.evaluate(() => document.querySelector('#history-panel-toggle-btn').click());
await until('#history-sidebar.visible');
await pause(1200);
out.timeline = await swipe('#history-sidebar [id$="-list"]:not([hidden])');
console.log(JSON.stringify(out, null, 2));
await browser.close();
await site.close();
