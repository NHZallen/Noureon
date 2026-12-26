import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';

import { saveKey, waitForKeptChat } from '../helpers/browser/app.js';
import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The app in two tabs of one browser (Allen, 2026-12-26): both keep their chats, each shows what the other made, and a tab that has stopped in the middle of reading does not keep a new one from starting.

const dist = new URL('../../dist/', import.meta.url).pathname;
let site;
let browser;
before(async () => { site = await serveDist(dist); browser = await launchBrowser(); }, { timeout: 60_000 });
after(async () => { await browser?.close(); await site?.close(); });

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const sse = (payload) => `data: ${JSON.stringify(payload)}\n\n`;
const isUp = (page, timeout = 15_000) => page.waitForFunction(() => document.querySelector('#app-container.visible') && !document.querySelector('[data-startup-skeleton]') && !document.querySelector('#message-input').disabled, null, { timeout });
const say = async (page, words) => {
  await page.bringToFront();
  await page.fill('#message-input', words);
  await page.click('#submit-btn');
  await page.waitForFunction((expected) => document.querySelector('#message-list').innerText.includes(`answer to ${expected}`), words, { timeout: 15_000 });
  await waitForKeptChat(page, `answer to ${words}`);
};
const chatsOf = async (page, words) => {
  await page.waitForFunction((expected) => expected.every((one) => document.querySelector('#history-list').textContent.includes(one)), words, { timeout: 10_000 }).catch(() => {});
  const list = await page.locator('#history-list').evaluate((node) => node.textContent);
  return words.filter((one) => list.includes(one));
};

test('two tabs at the same time: no chat is lost, both show both, and a tab that stands still does not hold up a third', async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await context.route((url) => !url.href.startsWith(site.url) && !/^(?:data|blob):/.test(url.href), (route) => route.abort());
    await context.route('https://openrouter.ai/**', async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (request.url().includes('/decisions')) return route.fulfill({ status: 503, headers: cors, body: '{}' });
      const asked = [...(request.postData() || '').matchAll(/(alpha|beta|gamma)/g)].at(-1)?.[1] || 'nothing';
      const words = request.postData()?.includes('Generate a concise title') ? `About ${asked}` : `answer to ${asked}`;
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `${sse({ choices: [{ delta: { content: words } }] })}${sse({ choices: [{ delta: {}, finish_reason: 'stop' }] })}data: [DONE]\n\n` });
    });
    const first = await context.newPage();
    await first.goto(site.url, { waitUntil: 'networkidle' });
    await first.fill('#username-input', 'tabs');
    await first.fill('#password-input', 'correct horse battery');
    await first.click('#register-btn');
    await first.waitForSelector('#app-container.visible');
    await first.click('#close-latest-update-modal-btn');
    await saveKey(first);
    await first.click('#model-picker-btn');
    await first.getByText('OpenRouter · Vision', { exact: false }).first().click();
    await first.waitForTimeout(800);

    const second = await context.newPage();
    await second.goto(site.url);
    await isUp(second);
    await say(first, 'alpha');
    await say(second, 'beta');
    await say(first, 'gamma');
    for (const words of ['answer to alpha', 'answer to beta', 'answer to gamma']) await waitForKeptChat(first, words);
    await second.bringToFront();
    assert.deepEqual(await chatsOf(second, ['alpha', 'beta']), ['alpha', 'beta'], 'the second tab shows the chats of both');
    await first.bringToFront();
    assert.deepEqual(await chatsOf(first, ['alpha', 'beta']), ['alpha', 'beta'], 'the first tab shows the chats of both');

    // The first tab stands still in the middle of reading (as when a phone freezes it): a new one starts all the same.
    await first.evaluate(() => new Promise((resolve) => {
      const opening = indexedDB.open('ChatAppDB');
      opening.onsuccess = () => {
        const store = opening.result.transaction('keyValue').objectStore('keyValue');
        const hold = () => { store.get('nothing').onsuccess = hold; };
        hold();
        setTimeout(resolve, 100);
      };
    }));
    const third = await context.newPage();
    await third.goto(site.url);
    await isUp(third);
    assert.deepEqual(await chatsOf(third, ['alpha', 'beta']), ['alpha', 'beta'], 'the third tab shows the chats of both');
  } finally {
    await context.close();
  }
}, { timeout: 90_000 });
