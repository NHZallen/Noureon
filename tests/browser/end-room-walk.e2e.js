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
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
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
      return { seen, anchoring: getComputedStyle(chat).overflowAnchor };
    });
    assert.deepEqual(places.seen, places.seen.map(() => places.seen[0]), `it moved by itself: ${places.seen.join(' ')}`);
    assert.equal(places.anchoring, 'auto', 'the browser keeps the place again afterwards');
  } finally {
    await page.close();
  }
}, { timeout: 30_000 });
