import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { saveKey, showChatList, shownKey, waitForKeptChat } from '../helpers/browser/app.js';
import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The built site in a real browser: sign up with a local account, set a key, send a message to a model that answers from a stand-in
// provider, and find the chat again after a reload. Run with `npm run test:browser` (it builds first); it is not part of `npm test`.

const dist = new URL('../../dist/', import.meta.url).pathname;
const KEY = 'sk-or-test-key';

let site;
let browser;

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'dist/ is missing: run `npm run build` first');
  site = await serveDist(dist);
  browser = await launchBrowser();
}, { timeout: 60_000 });

after(async () => {
  await browser?.close();
  await site?.close();
});

const sse = (payload) => `data: ${JSON.stringify(payload)}\n\n`;

// The requests that ask for a reply (the title of a new chat is asked for with a request of its own).
const chatRequests = (provider) => provider.filter((request) => request.body && !request.body.includes('Generate a concise title'));

// A new person in a new browser profile. Everything that is not the site itself is refused, except the provider, which answers as scripted.
const newPerson = async (viewport = { width: 1280, height: 800 }) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  const provider = [];
  await context.route((url) => !url.href.startsWith(site.url) && !url.href.startsWith('data:') && !url.href.startsWith('blob:'), (route) => route.abort());
  await context.route('https://openrouter.ai/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    }
    // The judgement model is not there: the app is meant to go on with its word lists.
    if (request.url().includes('/decisions')) {
      return route.fulfill({ status: 503, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: '{"error":"unavailable"}' });
    }
    provider.push({ url: request.url(), authorization: request.headers().authorization, body: request.postData() });
    return route.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' },
      body: sse({ choices: [{ delta: { content: 'Hello from ' } }] })
        + sse({ choices: [{ delta: { content: 'the fake model.' } }] })
        + sse({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 4 } })
        + 'data: [DONE]\n\n'
    });
  });
  return { context, page, problems, provider };
};

const signUp = async (page, username) => {
  await page.goto(site.url, { waitUntil: 'networkidle' });
  await page.fill('#username-input', username);
  await page.fill('#password-input', 'correct horse battery');
  await page.click('#register-btn');
  await page.waitForSelector('#app-container.visible');
  await page.click('#close-latest-update-modal-btn');
};

const pickModel = async (page) => {
  await page.click('#model-picker-btn');
  await page.getByText('OpenRouter · Vision', { exact: false }).first().click();
};

test('a new person signs up, sets a key, talks to a model, and finds the chat again after a reload', async () => {
  const { context, page, problems, provider } = await newPerson();
  try {
    await signUp(page, 'tester');
    assert.equal(await page.locator('#message-input').isDisabled(), true, 'nothing can be written without a key');

    await saveKey(page);
    const shown = await shownKey(page);
    assert.equal(shown.state, 'masked', 'the key was kept and shown masked');
    assert.notEqual(shown.value, KEY, 'the key is not shown in the clear');
    await pickModel(page);
    // (The choice is written a moment after the click; a reload in that very moment is faster than any person.)
    await page.waitForTimeout(900);
    // The key is read again when the page loads, as it is every time the person comes back.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#app-container.visible');
    await page.waitForFunction(() => document.querySelector('#message-input') && !document.querySelector('#message-input').disabled);

    await page.fill('#message-input', 'Say hello');
    await page.click('#submit-btn');
    await page.waitForFunction(() => document.querySelector('#chat-container')?.innerText.includes('Hello from the fake model.'));

    const asked = chatRequests(provider);
    assert.equal(asked.length, 1, 'one chat request to the provider');
    assert.match(asked[0].url, /\/chat\/completions$/);
    assert.equal(asked[0].authorization, `Bearer ${KEY}`, 'the person\'s own key is used');
    assert.match(asked[0].body, /Say hello/);
    assert.match(await page.locator('#chat-container').innerText(), /Say hello/);

    // The page comes back on a new chat; the one that was had is in the list of chats.
    await waitForKeptChat(page, 'the fake model.');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#app-container.visible');
    const saved = page.locator('#history-list').getByText('Say hello');
    await saved.waitFor({ state: 'attached' });
    if (!(await saved.isVisible())) {
      await showChatList(page);
      await saved.waitFor({ state: 'visible' });
    }
    await saved.click();
    await page.waitForFunction(() => document.querySelector('#chat-container')?.innerText.includes('Hello from the fake model.'));
    assert.deepEqual(problems, [], 'no error was thrown in the page');
  } finally {
    await context.close();
  }
});

test('archiving the open chat leaves it for a new one: the next message goes into the new chat, not into another that is there', async () => {
  const { context, page, problems, provider } = await newPerson();
  const chats = () => page.locator('#history-list').innerText();
  const send = async (text) => {
    await page.fill('#message-input', text);
    await page.click('#submit-btn');
    await page.waitForFunction((words) => {
      const chat = document.querySelector('#chat-container')?.innerText || '';
      return chat.includes(words) && chat.includes('Hello from the fake model.') && document.querySelector('#message-input')?.value === '';
    }, text);
  };
  try {
    await signUp(page, 'archiver');
    await saveKey(page);
    await pickModel(page);
    await page.waitForFunction(() => !document.querySelector('#message-input').disabled);
    await send('The first chat');
    await page.click('#rail-new-chat');
    await send('The second chat');
    const second = page.locator('#history-list .chat-options-btn').first();
    await second.click();
    await page.getByText('Archive', { exact: true }).locator('visible=true').first().click();
    await page.waitForFunction(() => !document.querySelector('#chat-container')?.innerText.includes('The second chat'));
    assert.doesNotMatch(await chats(), /The second chat/, 'the archived chat is out of the list');
    await send('A third question');
    const last = JSON.parse(chatRequests(provider).at(-1).body);
    assert.doesNotMatch(JSON.stringify(last.messages), /The first chat|The second chat/, 'the message is not part of another chat');
    await page.locator('#history-list').getByText('The first chat').first().click();
    await page.waitForFunction(() => document.querySelector('#chat-container')?.innerText.includes('The first chat'));
    assert.doesNotMatch(await page.locator('#chat-container').innerText(), /A third question/, 'the first chat is as it was');
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});

test('on a phone the page opens, the menu opens, and the composer is within the screen', async () => {
  const { context, page, problems } = await newPerson({ width: 390, height: 780 });
  try {
    await signUp(page, 'phone');
    const box = await page.locator('#message-input').boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 780, `the composer is on screen: ${JSON.stringify(box)}`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `the page does not scroll sideways (${overflow}px)`);
    await page.click('#menu-toggle-btn');
    await page.waitForSelector('#new-chat-btn', { state: 'visible' });
    // The settings come in the press itself, whole and with their close button, and not a second time when what stands behind the list is built.
    await page.waitForTimeout(400);
    const rise = await page.evaluate(async () => {
      const seen = [];
      const card = document.querySelector('#settings-modal > div');
      const began = performance.now();
      document.querySelector('#settings-btn').click();
      while (performance.now() - began < 1400) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const shown = getComputedStyle(card).visibility === 'visible' && Number(getComputedStyle(card).opacity) > 0.5;
        if (shown) seen.push({ at: performance.now() - began, top: card.getBoundingClientRect().top });
      }
      return { rows: document.querySelectorAll('#settings-mobile-list [data-section]').length, first: seen[0].at, from: seen[0].top, back: seen.some((one, index) => index && one.top > seen[index - 1].top + 1), last: seen.at(-1).top };
    });
    assert.ok(rise.rows > 8 && rise.first < 400 && rise.from > 300 && !rise.back && rise.last === 0, `it comes from below, once: ${JSON.stringify(rise)}`);
    // A section is pushed in over the list and goes back; then everything goes the way it came, the menu too, and is seen going.
    await page.click('#settings-mobile-list [data-section="personalization"]');
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => document.querySelector('#ui-language-select').closest('.settings-section').getBoundingClientRect().left < 40), true);
    await page.click('#settings-mobile-back-btn');
    await page.waitForTimeout(600);
    await page.click('#close-settings-btn');
    await page.waitForFunction(() => document.querySelector('#settings-modal').classList.contains('hidden'));
    const menu = await page.evaluate(async () => {
      const sidebar = document.querySelector('#sidebar');
      const places = [];
      document.querySelector('#sidebar-overlay').click();
      for (let picture = 0; picture < 30; picture += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (getComputedStyle(sidebar).visibility === 'visible') places.push(Math.round(sidebar.getBoundingClientRect().left));
      }
      return new Set(places).size;
    });
    assert.ok(menu > 5, `the menu is seen on its way out: ${menu} places`);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});

test('noureonDiagnose() in the console says where replies are made, and why not on the server', async () => {
  const { context, page, problems } = await newPerson();
  try {
    await signUp(page, 'diagnose');
    const report = await page.evaluate(() => window.noureonDiagnose());
    assert.equal(report.account.signedInToCloud, false, 'a local account has no server');
    assert.equal(report.server.reachable, false, 'every connection but the site\'s is refused here');
    assert.ok(report.problems.some((text) => /Not signed in/.test(text)));
    assert.ok(report.plan.every((row) => row.runsOn === 'this device' && row.reason === 'no-account'));
    assert.ok(report.chat === null || typeof report.chat.model === 'string');
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});

test('without a connection a message is not sent and stays in the box, and the application still opens with the chats that are there', async () => {
  const { context, page, provider } = await newPerson();
  try {
    await signUp(page, 'traveller');
    await saveKey(page);
    await pickModel(page);
    await page.waitForFunction(() => !document.querySelector('#message-input').disabled);
    await page.fill('#message-input', 'Say hello');
    await page.click('#submit-btn');
    await page.waitForFunction(() => document.querySelector('#chat-container')?.innerText.includes('Hello from the fake model.'));
    // The worker has the start of the application, and keeps what this page has loaded (a few seconds after it opened).
    await page.waitForFunction(async () => {
      if (!(await navigator.serviceWorker?.getRegistration())?.active) return false;
      const kept = (await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname)))).flat();
      return performance.getEntriesByType('resource').map((entry) => new URL(entry.name)).filter((url) => url.origin === location.origin && /^\/assets\/.+\.(js|css)$/.test(url.pathname)).every((url) => kept.includes(url.pathname));
    }, null, { timeout: 25_000, polling: 1000 });
    const asked = chatRequests(provider).length;

    await context.setOffline(true);
    await page.fill('#message-input', 'Are you there?');
    await page.click('#submit-btn');
    await page.getByText('There is no connection, so the message was not sent.', { exact: false }).first().waitFor();
    assert.equal(await page.inputValue('#message-input').catch(() => page.locator('#message-input').innerText()), 'Are you there?');
    assert.doesNotMatch(await page.locator('#chat-container').innerText(), /Are you there\?/);
    assert.equal(chatRequests(provider).length, asked);

    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#app-container.visible');
    await page.locator('#history-list').getByText('Say hello').waitFor({ state: 'attached' });
  } finally {
    await context.close();
  }
});
