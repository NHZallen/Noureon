import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The message box over the keyboard of an iPhone, in the built site (runtime/features/keyboard-lift.js). There is no such keyboard here: one is made up that moves as it was measured on Allen's
// (322 high, on a spring, told of a little after it set off) and it is followed picture by picture. What a real phone does about the page itself can only be seen on one.

const dist = new URL('../../dist/', import.meta.url).pathname;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1';
const HIGH = 655;
const KEYBOARD = 322;

let site;
let browser;
let page;
const problems = [];

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'dist/ is missing: run `npm run build` first');
  site = await serveDist(dist);
  browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'zh-TW', viewport: { width: 390, height: HIGH }, isMobile: true, hasTouch: true, userAgent: IPHONE });
  await context.route((url) => !url.href.startsWith(site.url) && !/^(data|blob):/.test(url.href), (route) => route.abort());
  page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (error) => problems.push(String(error)));
  await page.goto(site.url, { waitUntil: 'networkidle' });
  await page.fill('#username-input', 'keyboard');
  await page.fill('#password-input', 'correct horse battery');
  await page.click('#register-btn');
  await page.waitForSelector('#app-container.visible');
  await page.click('#close-latest-update-modal-btn');
  await page.waitForSelector('#model-picker-btn .mp-trigger-level');
  await page.waitForSelector('html[data-kb-lift]', { state: 'attached' });
  await page.evaluate(([high, keyboard]) => {
    // A model with no key cannot be asked anything: the box is opened for typing here, and stays so.
    const input = document.querySelector('#message-input');
    const set = input.setAttribute.bind(input);
    set('aria-disabled', 'false');
    set('contenteditable', 'plaintext-only');
    input.setAttribute = (name, value) => { if (name !== 'aria-disabled' && name !== 'contenteditable') set(name, value); };
    const kb = { from: 0, to: 0, at: -1e6, seen: high };
    window.kb = kb;
    kb.top = () => {
      const t = Math.max(0, performance.now() - kb.at) / 1000;
      return high - (kb.from + (kb.to - kb.from) * (1 - (1 + 24 * t) * Math.exp(-24 * t)));
    };
    kb.go = (to, in_ = 0) => setTimeout(() => {
      kb.from = high - kb.top();
      kb.to = to;
      kb.at = performance.now();
      setTimeout(() => { kb.seen = high - kb.to; window.visualViewport.dispatchEvent(new Event('resize')); }, 70);
    }, in_);
    for (const [target, name] of [[window.visualViewport, 'height'], [window, 'innerHeight']]) Object.defineProperty(target, name, { configurable: true, get: () => kb.seen });
    const typed = (element) => element?.isContentEditable || element?.matches?.('input:not([inputmode="none"])');
    // (`refuses`: a phone that raises no keyboard for a focus given by the page.)
    document.addEventListener('focusin', (event) => { if (typed(event.target) && !kb.to && !kb.refuses) kb.go(keyboard, 140); });
    document.addEventListener('focusout', (event) => { if (typed(event.target) && kb.to && !typed(event.relatedTarget)) kb.go(0, 40); });
  }, [HIGH, KEYBOARD]);
  await fill(30);
}, { timeout: 90_000 });

after(async () => {
  await browser?.close();
  await site?.close();
});

const fill = async (count) => {
  await page.evaluate((count) => {
    document.querySelector('#message-list').replaceChildren(...Array.from({ length: count }, (_, index) => Object.assign(document.createElement('p'), { textContent: `Line ${index} of a chat.`, style: 'padding: 12px 4px' })));
    const chat = document.querySelector('#chat-container');
    chat.scrollTop = chat.scrollHeight;
  }, count);
  await page.waitForTimeout(300);
};
const press = async () => {
  const box = await page.locator('#message-input').boundingBox();
  await page.touchscreen.tap(box.x + 60, box.y + box.height / 2);
};
/** Every picture of the next `ms` while `act` is done: the bar at the top, the foot of the box, the top of the keyboard. */
const watch = async (act, ms = 900) => {
  await page.evaluate((ms) => {
    window.pictures = new Promise((done) => {
      const all = [];
      const end = performance.now() + ms;
      const look = () => {
        const at = (selector) => document.querySelector(selector).getBoundingClientRect();
        const head = document.querySelector('.input-wrapper .box-head') || document.querySelector('.input-wrapper');
        all.push({ bar: Math.round(at('#chat-workspace > header').top), gap: head.getBoundingClientRect().top - document.querySelector('#message-list').lastElementChild.getBoundingClientRect().bottom, box: at('.input-wrapper').bottom, keyboard: window.kb.top(), slid: scrollY });
        if (performance.now() < end) requestAnimationFrame(look);
        else done(all);
      };
      look();
    });
  }, ms);
  await act();
  return page.evaluate(() => window.pictures);
};
const hideByButton = () => page.evaluate(() => { window.dispatchEvent(new Event('blur')); window.kb.go(0); });
const field = () => page.evaluate(() => { const box = document.querySelector('#message-input'); return [document.activeElement === box, box.style.opacity, box.style.transform].join('|'); });

test('the bar at the top does not move, and the box goes up and down with the keyboard, time after time', { timeout: 60_000 }, async () => {
  for (const [round, how] of [hideByButton, () => page.evaluate(() => document.activeElement.blur()), hideByButton].entries()) {
    const up = await watch(press);
    assert.deepEqual([...new Set(up.map((one) => one.bar))], [0], `round ${round}: the bar stands still`);
    assert.ok(up.every((one) => one.slid === 0), 'and the page is not slid');
    assert.ok(Math.abs(up.at(-1).keyboard - up.at(-1).box - 8) < 2, `it stands on the keyboard: ${JSON.stringify(up.at(-1))}`);
    assert.ok(up.filter((one) => one.keyboard < one.box - 60).length <= 4, 'and is hardly behind it on the way');
    const gaps = up.map((one) => Math.round(one.gap));
    assert.ok(Math.max(...gaps) - Math.min(...gaps) < 14, `the words go up with it: ${gaps.join(' ')}`);
    assert.equal(await field(), 'true||', 'the field is in its place and can be seen');
    const down = await watch(how);
    assert.deepEqual([...new Set(down.map((one) => one.bar))], [0]);
    assert.ok(Math.abs(HIGH - down.at(-1).box - 8) < 2, 'back at the foot');
    assert.equal(await page.evaluate(() => { const { position, top, translate } = document.querySelector('#input-bar-container').style; return position + top + translate; }), '', 'nothing is left on it');
  }
});

test('a chat that ends above the keyboard stays where it is; a long one goes up with the box', { timeout: 60_000 }, async () => {
  const last = () => page.evaluate(() => Math.round(document.querySelector('#message-list').lastElementChild.getBoundingClientRect().bottom));
  await fill(2);
  const short = await last();
  await watch(press);
  assert.ok(Math.abs(await last() - short) <= 14, 'the short one');
  await watch(hideByButton);
  await fill(30);
  const long = await last();
  await watch(press);
  const box = await page.evaluate(() => document.querySelector('.input-wrapper').getBoundingClientRect().top);
  assert.ok(await last() < box && await last() < long - 250, 'the end of the long one is seen over the box');
  await page.evaluate(() => { document.querySelector('#chat-container').scrollTop = 0; });
  const first = await page.evaluate(() => document.querySelector('#message-list').firstElementChild.getBoundingClientRect().top);
  assert.ok(first >= 50, `its first words can be brought under the bar: ${first}`);
  await watch(hideByButton);
});

test('what opens from the box with the keyboard up has the screen for itself: the menu of "@", the veil behind the slider, the list of models', { timeout: 60_000 }, async () => {
  await fill(30);
  await watch(press);
  await page.keyboard.type('@');
  const menu = await page.locator('.cli-menu:not([hidden])').first().boundingBox();
  const box = await page.locator('.input-wrapper').boundingBox();
  assert.ok(menu.y >= 0 && menu.y + menu.height <= box.y + 1, `the menu stands over the box: ${JSON.stringify([menu, box])}`);
  // Over the bar at the top too, also while the box is moved for the keyboard: its container is a layer of its own then (Allen's recording, 2026-12-26).
  const onTop = await page.evaluate(() => {
    // (The notice that this page has no key lies at the top, over everything.)
    for (const notice of document.querySelectorAll('.notification')) notice.remove();
    const move = document.querySelector('#input-bar-container').animate([{ translate: '0px 0px' }, { translate: '0px 1px' }], { duration: 5000 });
    const at = document.querySelector('.cli-menu').getBoundingClientRect();
    const head = document.querySelector('#chat-workspace > header').getBoundingClientRect();
    const hit = document.elementFromPoint(at.left + at.width / 2, at.top + 6);
    move.cancel();
    return [at.top + 6 < head.bottom, Boolean(hit?.closest('.cli-menu'))];
  });
  assert.deepEqual(onTop, [true, true], 'the two overlap, and the list is the one seen');
  // The keyboard is put away and the box typed in again: the list is back, and all of it on the screen (Allen's picture of 2026-12-26).
  await watch(hideByButton);
  await watch(press);
  const again = await page.locator('.cli-menu:not([hidden])').first().boundingBox();
  const under = await page.locator('.input-wrapper').boundingBox();
  assert.ok(again && again.y >= 0 && again.y + again.height <= under.y + 1, `back, and over the box: ${JSON.stringify([again, under])}`);
  await page.keyboard.press('Backspace');

  await page.locator('#model-picker-btn').tap();
  await page.waitForSelector('.mp-depth-panel.visible');
  await page.waitForTimeout(500);
  const veil = await page.evaluate(() => { const at = document.querySelector('.mp-scrim').getBoundingClientRect(); return [at.left, at.top, at.width].map(Math.round); });
  assert.deepEqual(veil, [0, 0, 390], 'a press anywhere beside the slider closes it');

  // The keyboard is taken away by the button of Chrome: the slider goes with it (Allen, 2026-12-26). (That the box is one line then is looked at in phone-composer.e2e.js: here it may not be asked anything.)
  await watch(hideByButton);
  assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('.mp-depth-panel.visible').length, document.activeElement.id]), [0, '']);
  await watch(press);
  await page.locator('#model-picker-btn').tap();
  await page.waitForSelector('.mp-depth-panel.visible');
  await page.waitForTimeout(500);

  await page.locator('.mp-quick-title').tap();
  await page.waitForFunction(() => { const card = document.querySelector('.bs-card')?.getBoundingClientRect(); return card && card.top < innerHeight - 100; });
  await page.waitForTimeout(700);
  const card = await page.evaluate(() => { const at = document.querySelector('.bs-card').getBoundingClientRect(); return { left: Math.round(at.left), right: Math.round(innerWidth - at.right), foot: Math.round(innerHeight - at.bottom), keyboard: innerHeight }; });
  assert.equal(card.keyboard, HIGH, 'the keyboard has gone first');
  assert.ok(card.left === card.right && card.left < 20 && card.foot >= 0 && card.foot < 20, `the list stands at the foot of the screen: ${JSON.stringify(card)}`);

  // It goes, and what comes next is to write: the sheet goes down in its own place while the box comes up.
  const sides = await page.evaluate(async () => {
    const seen = [];
    document.querySelector('.mp-sheet-done').click();
    const end = performance.now() + 900;
    while (performance.now() < end) {
      const at = document.querySelector('.bs-card')?.getBoundingClientRect();
      if (at) seen.push([Math.round(at.left), Math.round(at.top)]);
      await new Promise((resolve) => { requestAnimationFrame(resolve); });
    }
    return seen;
  });
  assert.equal(new Set(sides.map(([left]) => left)).size, 1, 'it does not go aside');
  assert.ok(sides.every(([, top], index) => index === 0 || top >= sides[index - 1][1] - 1), `and only down: ${JSON.stringify(sides.map(([, top]) => top))}`);
  await page.waitForTimeout(300);
  const end = await page.evaluate(() => ({ box: document.querySelector('.input-wrapper').getBoundingClientRect().bottom, keyboard: window.kb.top() }));
  assert.ok(Math.abs(end.keyboard - end.box - 8) < 2, `typed in again, over the keyboard: ${JSON.stringify(end)}`);
  await watch(hideByButton);
  assert.deepEqual(problems, []);
});

test('a sentence the page begins ("Create a space") does not bring the field back before the keyboard is up: the phone would slide the page, and the caret stood too low', { timeout: 60_000 }, async () => {
  await fill(0);
  await page.evaluate((high) => {
    const input = document.querySelector('#message-input');
    const button = Object.assign(document.createElement('button'), { id: 'begin', textContent: 'Begin', style: 'position: fixed; left: 40px; top: 200px; z-index: 9999; width: 80px; height: 40px' });
    button.addEventListener('click', async () => {
      input.focus();
      await Promise.resolve();
      input.value = 'A space about ';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const range = document.createRange();
      range.selectNodeContents(input);
      range.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      window.early = [];
      const look = () => {
        const on = window.kb.top() > high - window.kb.to + 4 || !window.kb.to;
        if (on) window.early.push([input.style.transform !== '', document.querySelector('.input-wrapper [aria-hidden="true"][contenteditable="false"]')?.textContent || '']);
        if (on && window.early.length < 200) requestAnimationFrame(look);
      };
      look();
    });
    document.body.append(button);
  }, HIGH);
  await page.touchscreen.tap(80, 220);
  await page.waitForTimeout(1100);
  const early = await page.evaluate(() => window.early);
  assert.ok(early.length > 8, `the way of the keyboard was followed (${early.length} pictures)`);
  assert.deepEqual([...new Set(early.map(([away]) => away))], [true], 'the field is out of sight all the way');
  assert.deepEqual([...new Set(early.map(([, words]) => words))], ['A space about '], 'and its words are seen');
  assert.equal(await field(), 'true||', 'then it is back');
  assert.deepEqual(await page.evaluate(() => {
    const at = getSelection().getRangeAt(0);
    const all = document.createRange();
    all.selectNodeContents(document.querySelector('#message-input'));
    return [document.querySelector('.input-wrapper [aria-hidden="true"][contenteditable="false"]'), at.compareBoundaryPoints(Range.END_TO_END, all), document.querySelector('.input-wrapper').getBoundingClientRect().bottom <= window.kb.top()];
  }), [null, 0, true], 'the copy is gone, the caret is at the end, and the box stands over the keyboard');
  await page.evaluate(() => { document.querySelector('#begin').remove(); const input = document.querySelector('#message-input'); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); input.blur(); });
  await page.waitForTimeout(700);
  await fill(30);
});

test('a file that is chosen leaves the box where it is until a keyboard comes: it does not go up for nothing', { timeout: 60_000 }, async () => {
  const pick = async () => {
    await page.tap('#add-file-btn');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.ps-tile').nth(2).tap()]);
    await page.waitForTimeout(600);
    return chooser;
  };
  const clear = async () => {
    await page.locator('.input-media-preview button').first().tap();
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForTimeout(700);
  };
  const file = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('words') };
  await page.evaluate(() => { document.activeElement.blur(); for (const notice of document.querySelectorAll('.notification')) notice.remove(); });
  await page.waitForTimeout(600);

  let chooser = await pick();
  await page.evaluate(() => { window.kb.refuses = true; });
  const refused = await watch(() => chooser.setFiles(file), 2500);
  assert.ok(refused.every((one) => HIGH - one.box < 12), `it stays at the foot: ${[...new Set(refused.map((one) => Math.round(one.box)))].join(' ')}`);
  assert.equal(await page.locator('.input-media-preview > *').count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement.id), '', 'and is not left typed in with no keyboard');
  assert.notEqual(await page.evaluate(() => localStorage.getItem('noureon_kb_height_390')), '0');
  await page.evaluate(() => { window.kb.refuses = false; });
  await clear();

  chooser = await pick();
  const came = await watch(() => chooser.setFiles(file), 2000);
  assert.ok(Math.abs(came.at(-1).keyboard - came.at(-1).box - 8) < 2, `one that comes is stood on: ${JSON.stringify(came.at(-1))}`);
  assert.deepEqual([...new Set(came.map((one) => one.bar))], [0]);
  assert.equal(await field(), 'true||');
  await watch(hideByButton);
  await clear();
  assert.deepEqual(problems, []);
});
