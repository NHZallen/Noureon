import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { closeSettings, openSettings } from '../helpers/browser/app.js';
import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// Voice input in the built site, with the fake microphone of Chromium (a tone) and a stand-in for the provider: the microphone stands alone while nothing is written, the box
// becomes the recording row, ■ puts the words in the box (in Traditional characters for a screen in it), ↑ sends them, ✕ leaves everything as it was. `npm run test:browser`.

const dist = new URL('../../dist/', import.meta.url).pathname;
const KEY = 'sk-or-test-key';
const shots = process.env.VOICE_SHOTS || '';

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

const newPerson = async (options) => {
  const context = await browser.newContext({ locale: 'zh-TW', ...options });
  await context.grantPermissions(['microphone'], { origin: new URL(site.url).origin });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  const asked = { transcriptions: [], chats: [] };
  const words = ['你好吗?', '明天天气。', '说一个故事'];
  await context.route((url) => !url.href.startsWith(site.url) && !url.href.startsWith('data:') && !url.href.startsWith('blob:'), (route) => route.abort());
  await context.route('https://openrouter.ai/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.url().includes('/decisions')) return route.fulfill({ status: 503, headers: { 'content-type': 'application/json', ...cors }, body: '{"error":"unavailable"}' });
    if (request.url().includes('/audio/transcriptions')) {
      asked.transcriptions.push(JSON.parse(request.postData()));
      await new Promise((resolve) => setTimeout(resolve, 700));
      return route.fulfill({ status: 200, headers: { 'content-type': 'application/json', ...cors }, body: JSON.stringify({ text: words[asked.transcriptions.length - 1] || '' }) });
    }
    // (Only replies count: other requests ask for the account's limits or the title of the chat.)
    if (request.url().includes('/chat/completions') && !/Generate a concise title|concise title|標題/.test(request.postData() || '')) asked.chats.push(request.postData());
    return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream', ...cors }, body: `${sse({ choices: [{ delta: { content: 'A story.' } }] })}${sse({ choices: [{ delta: {}, finish_reason: 'stop' }] })}data: [DONE]\n\n` });
  });
  return { context, page, problems, asked };
};

const signUp = async (page, username) => {
  await page.goto(site.url, { waitUntil: 'networkidle' });
  await page.fill('#username-input', username);
  await page.fill('#password-input', 'correct horse battery');
  await page.click('#register-btn');
  await page.waitForSelector('#app-container.visible');
  await page.click('#close-latest-update-modal-btn');
};

const saveKey = async (page) => {
  await openSettings(page);
  await page.locator('#settings-nav [data-section="model-management"]').click();
  const input = page.locator('#openrouter-api-key-input-all');
  await page.waitForFunction(() => document.querySelector('#openrouter-api-key-input-all')?.dataset.apiKeyIntentBound === 'true');
  await input.click();
  await input.pressSequentially(KEY, { delay: 5 });
  await page.waitForFunction(() => document.querySelector('#openrouter-api-key-input-all')?.dataset.apiKeyState === 'masked', null, { timeout: 10_000 });
  await closeSettings(page);
};

// The height of the box at every frame: while it goes from one shape to the other it only shrinks, or only grows (no bounce at the end).
const trace = (page) => page.evaluate(() => {
  const box = document.querySelector('.input-wrapper');
  window.__heights = [];
  const tick = () => { window.__heights.push(box.getBoundingClientRect().height); window.__frame = requestAnimationFrame(tick); };
  tick();
});
const traced = (page) => page.evaluate(() => { cancelAnimationFrame(window.__frame); return window.__heights; });
const oneWay = (heights, direction) => heights.every((height, index) => index === 0 || (height - heights[index - 1]) * direction >= -0.3);
const boxText = (page) => page.evaluate(() => document.querySelector('#message-input').value);
const record = async (page, shot) => {
  await page.click('.voice-mic');
  await page.waitForSelector('.voice-bar canvas');
  await page.waitForTimeout(1200);
  if (shot && shots) await page.screenshot({ path: `${shots}/${shot}-recording.png` });
};

for (const [name, options] of [
  ['computer', { viewport: { width: 1280, height: 800 } }],
  ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }]
]) {
  test(`voice input on a ${name}: record, stop, record again and send, and cancel`, async () => {
    const { context, page, problems, asked } = await newPerson(options);
    try {
      // (The key is set in a computer's window; a phone's settings are laid out otherwise.)
      await signUp(page, `voice-${name}`);
      assert.equal(await page.locator('.voice-mic').isVisible(), false, 'no microphone where nothing can be written');
      await page.setViewportSize({ width: 1280, height: 800 });
      await saveKey(page);
      await page.click('#model-picker-btn');
      if (shots) await page.screenshot({ path: `${shots}/${name}-picker.png` });
      await page.getByText('OpenRouter · 視覺', { exact: false }).first().click();
      await page.waitForFunction(() => !document.querySelector('#message-input').disabled);
      await page.setViewportSize(options.viewport);

      await page.waitForSelector('.voice-mic', { state: 'visible' });
      assert.equal(await page.locator('#submit-btn').isVisible(), false, 'with nothing written the microphone stands alone');
      if (shots) await page.screenshot({ path: `${shots}/${name}-empty.png` });

      // The first time it says where the sound goes and asks.
      await page.click('.voice-mic');
      await page.waitForSelector('#custom-dialog-modal.visible');
      assert.match(await page.locator('#custom-dialog-message').innerText(), /OpenRouter/);
      await page.locator('#custom-dialog-buttons button').last().click();
      await page.waitForSelector('.voice-bar canvas');
      await page.waitForTimeout(1200);
      if (shots) await page.screenshot({ path: `${shots}/${name}-recording.png` });
      assert.equal(await page.locator('.voice-mic').isVisible(), false);
      assert.equal(await page.locator('#add-file-btn').isVisible(), false, 'the row takes the place of the tools');

      await page.click('.voice-stop');
      await page.waitForSelector('.input-wrapper[data-voice="transcribing"]');
      if (shots) await page.screenshot({ path: `${shots}/${name}-writing.png` });
      await page.waitForSelector('.voice-bar', { state: 'detached' });
      assert.equal(await boxText(page), '你好嗎?', 'in Traditional characters for a screen in it');
      await page.waitForSelector('#submit-btn', { state: 'visible' });
      if (shots) await page.screenshot({ path: `${shots}/${name}-written.png` });
      const sent = asked.transcriptions[0];
      assert.equal(sent.model, 'openai/whisper-large-v3');
      assert.equal(sent.input_audio.format, 'wav');
      assert.ok(Buffer.from(sent.input_audio.data, 'base64').length > 16000, 'more than half a second of sound');

      // Cancelled: nothing changes and nothing is sent anywhere.
      await record(page);
      await page.click('.voice-cancel');
      await page.waitForSelector('.voice-bar', { state: 'detached' });
      assert.equal(await boxText(page), '你好嗎?');
      assert.equal(asked.transcriptions.length, 1);

      // Again: the words go after what is there; no second question.
      await record(page);
      await page.click('.voice-stop');
      await page.waitForSelector('.voice-bar', { state: 'detached' });
      assert.equal(await boxText(page), '你好嗎? 明天天氣。');
      assert.equal(asked.chats.length, 0, '■ sends nothing');

      // A text of several lines: the recording is still one row, and the box goes there and back without a bounce.
      for (const words of ['', '一\n二\n三\n四']) {
        await page.fill('#message-input', words);
        await page.waitForTimeout(500);
        await trace(page);
        await record(page, words ? `${name}-long` : '');
        const folding = await traced(page);
        assert.ok(oneWay(folding, -1), `folding only shrinks: ${folding.join(' ')}`);
        assert.ok((await page.locator('.input-wrapper').boundingBox()).height < 70, 'one row while recording');
        await trace(page);
        await page.click('.voice-cancel');
        await page.waitForTimeout(700);
        const unfolding = await traced(page);
        assert.ok(oneWay(unfolding, 1), `unfolding only grows: ${unfolding.join(' ')}`);
      }
      await page.fill('#message-input', '你好嗎? 明天天氣。');

      // ↑ writes and sends.
      await record(page);
      await page.click('.voice-send');
      await page.waitForFunction(() => document.querySelector('#chat-container')?.innerText.includes('A story.'));
      assert.match(asked.chats[0], /你好嗎\? 明天天氣。說一個故事/);
      assert.equal(await boxText(page), '');
      assert.deepEqual(problems, []);
    } finally {
      await context.close();
    }
  }, { timeout: 90_000 });
}
