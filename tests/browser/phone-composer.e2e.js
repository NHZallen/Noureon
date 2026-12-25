import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The message box of a phone in the built site: it goes between one line and two rows without a jump (and the chat with it), the slider grows out of the button of the model and goes back into
// it, and the list of models rises only once the keyboard has gone (ui/composer/box-lines.js, ui/model-picker/slider-motion.js, ui/sheet/). A keyboard is not to be had here: what is measured is
// what the page does about it. `npm run test:browser`.

const dist = new URL('../../dist/', import.meta.url).pathname;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1';

let site;
let browser;
let page;
const problems = [];

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'dist/ is missing: run `npm run build` first');
  site = await serveDist(dist);
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-TW', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: IPHONE });
  await context.route((url) => !url.href.startsWith(site.url) && !url.href.startsWith('data:') && !url.href.startsWith('blob:'), (route) => route.abort());
  page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.goto(site.url, { waitUntil: 'networkidle' });
  await page.fill('#username-input', 'phone');
  await page.fill('#password-input', 'correct horse battery');
  await page.click('#register-btn');
  await page.waitForSelector('#app-container.visible');
  await page.click('#close-latest-update-modal-btn');
  // A model with no key cannot be asked anything: the box is opened for typing here, as it is once there is one. A chat with words in it, at its end.
  await page.waitForSelector('#model-picker-btn .mp-trigger-level');
  await page.evaluate(() => {
    const input = document.querySelector('#message-input');
    input.classList.remove('is-disabled');
    input.contentEditable = 'true';
    input.removeAttribute('aria-disabled');
    const list = document.querySelector('#message-list');
    list.replaceChildren(...Array.from({ length: 20 }, (_, index) => Object.assign(document.createElement('p'), { textContent: `Line ${index} of a chat that is longer than the screen, to see whether it stays in its place.`, style: 'padding: 12px 4px' })));
    const chat = document.querySelector('#chat-container');
    chat.scrollTop = chat.scrollHeight;
  });
  await page.waitForTimeout(400);
}, { timeout: 90_000 });

after(async () => {
  await browser?.close();
  await site?.close();
});

/** Every picture of the next `ms`: how high the box is, and how far the last words of the chat stand above it. */
const watch = (act, ms = 600) => page.evaluate(async ([act, ms]) => {
  const box = document.querySelector('#input-bar-container .input-wrapper');
  const last = document.querySelector('#message-list').lastElementChild;
  const seen = [];
  const look = () => {
    const rect = box.getBoundingClientRect();
    seen.push({ height: rect.height, foot: rect.bottom, gap: rect.top - last.getBoundingClientRect().bottom, moving: box.dataset.boxMoving || '' });
  };
  look();
  const input = document.querySelector('#message-input');
  if (act === 'focus') input.focus();
  else input.blur();
  const end = performance.now() + ms;
  // (After the observers of the page: what is drawn, not what is laid out on the way.)
  while (performance.now() < end) {
    await new Promise((resolve) => requestAnimationFrame(() => { const channel = new MessageChannel(); channel.port1.onmessage = resolve; channel.port2.postMessage(0); }));
    look();
  }
  return seen;
}, [act, ms]);

const smooth = (seen, from, to) => {
  const heights = seen.map((one) => one.height);
  assert.ok(Math.abs(heights[0] - from) < 2 && Math.abs(heights.at(-1) - to) < 2, `${heights[0]} to ${heights.at(-1)}`);
  const between = heights.filter((height) => Math.abs(height - from) > 3 && Math.abs(height - to) > 3);
  assert.ok(between.length >= 4, `seen on its way: ${heights.map(Math.round).join(' ')}`);
  assert.ok(Math.max(...seen.map((one) => one.foot)) - Math.min(...seen.map((one) => one.foot)) < 1.5, 'its foot stays where it is');
  const gaps = seen.map((one) => one.gap);
  // (A chat that stood a few pixels before its end is taken to its end on the way.)
  assert.ok(Math.max(...gaps) - Math.min(...gaps) < 12 && gaps.every((gap, index) => !index || Math.abs(gap - gaps[index - 1]) < 5), `the chat goes along with it: ${gaps.map(Math.round).join(' ')}`);
  assert.equal(seen.at(-1).moving, '');
};

test('the box opens to two rows and becomes one line again without a jump, and a chat at its end goes along', { timeout: 60_000 }, async () => {
  smooth(await watch('focus'), 53, 95);
  assert.equal(await page.locator('#model-picker-btn').isVisible(), true);
  smooth(await watch('blur'), 95, 53);
  assert.equal(await page.locator('#model-picker-btn').isVisible(), false);
  assert.equal(await page.locator('.box-ghost').count(), 0);
});

test('the slider grows out of the button and goes back into it', { timeout: 60_000 }, async () => {
  await page.tap('#message-input');
  await page.waitForTimeout(450);
  const widths = (act, ms) => page.evaluate(async ([act, ms]) => {
    document.querySelector(act).click();
    const seen = [];
    const end = performance.now() + ms;
    while (performance.now() < end) {
      const slider = document.querySelector('.mp-depth-panel.visible .mp-slider-wrap');
      seen.push(slider ? Math.round(slider.getBoundingClientRect().width) : 0);
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return seen;
  }, [act, ms]);
  const up = await widths('#model-picker-btn', 600);
  assert.ok(up[0] < 150 && up.at(-1) > 300 && new Set(up).size >= 6, up.join(' '));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'message-input', 'the keyboard stays');
  const down = await widths('.mp-scrim', 600);
  assert.ok(down[0] > 300 && down.at(-1) === 0 && new Set(down).size >= 5, down.join(' '));
});

test('the list comes after the keyboard has gone, takes the notice of the council with it, and leaves the box open on what was chosen', { timeout: 60_000 }, async () => {
  await page.tap('#model-picker-btn');
  await page.waitForTimeout(500);
  await page.tap('.mp-quick-title');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'message-input');
  const came = await page.evaluate(async () => {
    const began = performance.now();
    while (performance.now() - began < 3000) {
      const card = document.querySelector('.mp-sheet');
      if (card && getComputedStyle(card).visibility === 'visible' && card.getBoundingClientRect().top < window.innerHeight - 20) return performance.now() - began;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return -1;
  });
  assert.ok(came > 60, `not at once: ${came}`);
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.mp-sheet .mp-row-name').filter({ hasText: ' · ' }).count(), 0, 'the provider is said under the name');
  await page.tap('.mp-sheet [data-mp-tab="council"]');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.notification').count(), 0, 'nothing lies over the title of the list');
  await page.tap('.mp-sheet-done');
  await page.waitForTimeout(700);
  assert.equal(await page.locator('.bs-root').count(), 0);
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'message-input', 'no keyboard is raised');
  assert.equal(await page.locator('#model-picker-btn').isVisible(), true, 'what was chosen is seen');
  await page.mouse.click(200, 300);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#model-picker-btn').isVisible(), false, 'until something else is pressed');
  assert.deepEqual(problems, []);
});
