import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { build } from 'vite';

import { launchBrowser } from '../helpers/browser/launch.js';

// The room at the end of the chat (ui/motion/reader-scroll-guard.js) against the scroll anchoring of a real browser. A chat that grew wider and shorter (a panel beside it was closed) walked down by itself,
// two pixels at a time: the browser took the move it still owed in every bit of room that was given. Only a browser that anchors can show it, so this is not a test of the unit kind.

const root = new URL('../../', import.meta.url).pathname;
let browser;
let code;
before(async () => {
  const built = await build({ root, configFile: false, logLevel: 'warn', build: { write: false, minify: false, lib: { entry: `${root}tests/helpers/browser/end-room-entry.js`, formats: ['iife'], name: 'EndRoomEntry' } } });
  code = (Array.isArray(built) ? built : [built]).flatMap((entry) => entry.output).find((chunk) => chunk.type === 'chunk').code;
  browser = await launchBrowser();
}, { timeout: 60_000 });
after(async () => { await browser?.close(); });

const words = '<p>這是一段比較長的回答內容，讓對話可以捲動，寬度不同時行數就不同。</p>'.repeat(30);
const PAGE = `<!doctype html><style>body{margin:0}#wrap{width:300px}#chat-container{height:500px;overflow-y:auto}#chat-container::after{content:"";display:block;height:var(--end-room,0px)}p{font:16px/24px sans-serif;margin:0 0 12px}</style><div id="wrap"><div id="chat-container"><div>${words}</div></div></div>`;

test('a chat at its end that grows wider and shorter stays where it is', async () => {
  // (A device that is scrolled with fingers: only there the room is given.)
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, hasTouch: true });
  try {
    await page.setContent(PAGE);
    await page.addScriptTag({ content: code });
    const places = await page.evaluate(async () => {
      const chat = document.getElementById('chat-container');
      const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
      window.settle(document);
      chat.scrollTop = chat.scrollHeight;
      await wait(600);
      document.getElementById('wrap').style.width = '800px';
      await wait(800);
      const seen = [];
      for (let i = 0; i < 5; i += 1) { seen.push(Math.round(chat.scrollTop)); await wait(350); }
      return { seen, anchoring: getComputedStyle(chat).overflowAnchor, room: chat.style.getPropertyValue('--end-room') };
    });
    assert.deepEqual(places.seen, places.seen.map(() => places.seen[0]), `it moved by itself: ${places.seen.join(' ')}`);
    assert.notEqual(places.room, '', 'the room was given');
    assert.equal(places.anchoring, 'auto', 'the browser keeps the place again afterwards');
  } finally {
    await page.close();
  }
}, { timeout: 30_000 });

test('a chat pushed to its end with a wheel stops there: what is left of the push finds no room to go into', async () => {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  try {
    await page.setContent(PAGE);
    await page.addScriptTag({ content: code });
    await page.evaluate(() => {
      const chat = document.getElementById('chat-container');
      window.settle(document);
      chat.scrollTop = chat.scrollHeight - chat.clientHeight - 80;
      window.seen = [];
      chat.addEventListener('scroll', () => { window.seen.push(Math.round(chat.scrollTop)); });
    });
    const end = await page.evaluate(() => { const chat = document.getElementById('chat-container'); return chat.scrollHeight - chat.clientHeight; });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.synthesizeScrollGesture', { x: 200, y: 300, yDistance: -500, gestureSourceType: 'mouse', speed: 900 });
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => window.seen);
    assert.ok(seen.length > 0, 'the wheel moved it');
    assert.equal(Math.max(...seen), end, `it went on by itself: ${seen.join(' ')}`);
  } finally {
    await page.close();
  }
}, { timeout: 30_000 });

// A short chat with a message just sent at its top, and the room for the reply below (send-anchor.js).
const SENT = `<!doctype html><style>body{margin:0}#chat-container{height:500px;overflow-y:auto;padding:24px 0}#chat-container::after{content:"";display:block;height:var(--end-room,0px)}#message-list::after{content:"";display:block;height:var(--send-room,0px)}p{font:16px/24px sans-serif;margin:0 0 12px}</style><div id="chat-container"><div id="message-list"><div id="asked"><p>問題</p></div><div id="reply"></div></div></div>`;

test('a chat at its end while the reply fills the room below does not walk down; once the room is full it follows', async () => {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 }, hasTouch: true });
  try {
    await page.setContent(SENT);
    await page.addScriptTag({ content: code });
    const places = await page.evaluate(async () => {
      const [chat, list, reply] = ['chat-container', 'message-list', 'reply'].map((id) => document.getElementById(id));
      const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
      window.settle(document);
      window.sendAnchor.configure({ elements: { chatContainer: chat, messageList: list }, ResizeObserver, requestFrame: requestAnimationFrame });
      window.sendAnchor.anchorTo(document.getElementById('asked'), { scroll: false });
      const { isChatNearBottom, keepChatPositionAfterRender } = window.scrollPosition({ chatContainer: chat });
      chat.scrollTop = chat.scrollHeight;
      await wait(700);
      // What a reply does at every few words (streaming-markdown-renderer.js): looked at before, put back after.
      const words = async () => {
        const stick = isChatNearBottom();
        const top = chat.scrollTop;
        reply.insertAdjacentHTML('beforeend', '<p>又寫了一行</p>');
        keepChatPositionAfterRender(stick, top);
        await wait(300);
        return Math.round(chat.scrollTop);
      };
      const filling = [];
      for (let i = 0; i < 8; i += 1) filling.push(await words());
      const full = [];
      for (let i = 0; i < 10; i += 1) full.push(await words());
      return { filling, full, last: reply.lastElementChild.getBoundingClientRect().bottom - chat.getBoundingClientRect().bottom };
    });
    assert.deepEqual(places.filling, places.filling.map(() => places.filling[0]), `it walked: ${places.filling.join(' ')}`);
    assert.ok(places.full.at(-1) > places.full[0] + 100, `new words are followed: ${places.full.join(' ')}`);
    assert.ok(places.last <= 1, `the newest words are seen (${places.last})`);
  } finally {
    await page.close();
  }
}, { timeout: 30_000 });
