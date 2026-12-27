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
  // (The phone had no keyboard the last time: the box is not moved up for one until it is told of. How it goes up with one is in phone-keyboard.e2e.js.)
  await context.addInitScript(() => localStorage.setItem('noureon_kb_height_390', '0'));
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
    input.disabled = false;
    // (And stays so, whatever the page finds out about its keys.)
    Object.defineProperty(input, 'disabled', { configurable: true, get: () => false, set: () => {} });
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

/** A finger on the box: while it is one line the words over it take it, and put the caret in the box (composer-rich-editor.js). */
const tapBox = () => page.tap('#message-input', { force: true });

/** Every picture of the next `ms`: how high the box is, and how far the last words of the chat stand above it. */
const watch = (act, ms = 600) => page.evaluate(async ([act, ms]) => {
  const box = document.querySelector('#input-bar-container .input-wrapper');
  const last = document.querySelector('#message-list').lastElementChild;
  const seen = [];
  const look = () => {
    // (The box has its new size at once; what is seen on the way is the ground under it.)
    const rect = box.getBoundingClientRect();
    const top = (box.querySelector('.box-head') || box).getBoundingClientRect().top;
    seen.push({ height: rect.bottom - top, size: rect.height, foot: rect.bottom, gap: top - last.getBoundingClientRect().bottom, moving: box.dataset.boxMoving || '' });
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
  assert.ok(Math.max(...seen.map((one) => one.size)) < Math.max(from, to) + 2, 'it is never taller than it will be');
};

test('the box opens to two rows and becomes one line again without a jump, and a chat at its end goes along', { timeout: 60_000 }, async () => {
  smooth(await watch('focus'), 53, 95);
  assert.equal(await page.locator('#model-picker-btn').isVisible(), true);
  smooth(await watch('blur'), 95, 53);
  assert.equal(await page.locator('#model-picker-btn').isVisible(), false);
  assert.equal(await page.locator('.box-ghost, .box-ground').count(), 0);
});

test('the slider grows out of the button and goes back into it', { timeout: 60_000 }, async () => {
  await tapBox();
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

/** The page is told of a keyboard that covers the lower part of the screen, or that it has gone. */
const tellKeyboard = (up) => page.evaluate((up) => {
  window.keyboard = up;
  Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => (window.keyboard ? 400 : window.innerHeight) });
  window.visualViewport.dispatchEvent(new Event('resize'));
}, up);

test('the list comes after the keyboard has gone, and leaves the box open on what was chosen', { timeout: 60_000 }, async () => {
  await tellKeyboard(true);
  await page.tap('#model-picker-btn');
  await page.waitForTimeout(500);
  await page.tap('.mp-quick-title');
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'message-input');
  const came = await page.evaluate(async () => {
    const began = performance.now();
    setTimeout(() => { window.keyboard = false; window.visualViewport.dispatchEvent(new Event('resize')); }, 300);
    while (performance.now() - began < 3000) {
      const card = document.querySelector('.mp-sheet');
      if (card && getComputedStyle(card).visibility === 'visible' && card.getBoundingClientRect().top < window.innerHeight - 20) return performance.now() - began;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return -1;
  });
  assert.ok(came > 300 && came < 700, `as soon as the height comes back: ${came}`);
  await page.waitForTimeout(600);
  assert.equal(await page.locator('.mp-sheet .mp-row-name').filter({ hasText: ' · ' }).count(), 0, 'the provider is said under the name');
  await page.tap('.mp-sheet-done');
  await page.waitForTimeout(700);
  assert.equal(await page.locator('.bs-root').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'message-input', 'what comes next is to write: the keyboard comes back');
  assert.equal(await page.locator('#model-picker-btn').isVisible(), true, 'what was chosen is seen');
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#model-picker-btn').isVisible(), false, 'until something else is pressed');
});

const phoneBox = () => page.evaluate(() => ({
  height: Math.round(document.querySelector('.input-wrapper').getBoundingClientRect().height),
  typed: document.activeElement.id === 'message-input',
  tags: [...document.querySelector('#message-input').querySelectorAll('.composer-inline-mode-token')].map((tag) => tag.textContent.trim()),
  model: Boolean(document.querySelector('#model-picker-btn').offsetWidth)
}));

test('the slider goes when the keyboard is sent away under it, and what is left is the box as one line', { timeout: 60_000 }, async () => {
  const raise = async () => {
    await tapBox();
    await page.waitForTimeout(400);
    await page.tap('#model-picker-btn');
    await page.waitForTimeout(500);
    const slider = await page.locator('.mp-slider-wrap').boundingBox();
    assert.ok(slider.width > 300 && slider.x > 0, JSON.stringify(slider));
  };
  const gone = async (how) => {
    await page.waitForTimeout(900);
    assert.equal(await page.locator('.mp-depth-panel.visible').count(), 0, how);
    assert.deepEqual(await phoneBox(), { height: 53, typed: false, tags: [], model: false }, how);
  };
  await raise();
  await page.evaluate(() => document.activeElement.blur());
  await gone('the box is left');
  // The button of Chrome: the window is told first, and the box is left a moment later (viewport-lock.js).
  await raise();
  await page.evaluate(() => { window.dispatchEvent(new Event('blur')); setTimeout(() => document.activeElement.blur(), 90); });
  assert.equal(await page.locator('.mp-depth-panel.is-leaving').count(), 1, 'it sets off at once');
  await gone('the window is left');
  // A press beside it only closes the slider: the box is still typed in.
  await raise();
  await page.touchscreen.tap(200, 200);
  await page.waitForTimeout(600);
  assert.deepEqual(await phoneBox(), { height: 95, typed: true, tags: [], model: true });
  await page.evaluate(() => document.activeElement.blur());
  await gone('closed before');
});

test('a tool chosen from the "+" stands in the line of the text with the box open and typed in, and goes with the delete key', { timeout: 60_000 }, async () => {
  await page.tap('#add-file-btn');
  await page.locator('.ps-row').filter({ hasText: '學習' }).tap();
  await page.waitForTimeout(700);
  const chosen = await phoneBox();
  assert.deepEqual([chosen.typed, chosen.tags.length, chosen.model, chosen.height], [true, 1, true, 95]);
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(500);
  assert.equal((await phoneBox()).height, chosen.height, 'the keyboard may go: the box keeps its two rows');
  await tapBox();
  // The space after it goes first, as a space does.
  const space = () => page.evaluate(() => document.querySelector('#message-input .composer-inline-mode-separator')?.getBoundingClientRect().width || 0);
  assert.ok(await space() > 7, `it is seen: ${await space()}`);
  await page.keyboard.press('Backspace');
  assert.deepEqual([(await phoneBox()).tags.length, await space()], [1, 0]);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  assert.deepEqual((await phoneBox()).tags, []);
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(500);
  assert.equal((await phoneBox()).height, 53);
});

test('"@" offers the add-ons: one stands in the line of the text and the box stays typed in, the council opens its list', { timeout: 60_000 }, async () => {
  await tapBox();
  await page.waitForTimeout(400);
  await page.keyboard.type('@');
  const list = page.locator('#cli-mention-menu:not([hidden])');
  await list.waitFor();
  assert.deepEqual((await list.locator('.cli-menu-kind').allTextContents()).slice(0, 4), Array(4).fill('附加功能'));
  await list.locator('.cli-menu-item').filter({ hasText: '學習' }).tap();
  await page.waitForTimeout(500);
  const chosen = await phoneBox();
  assert.deepEqual([chosen.typed, chosen.tags.length, chosen.model], [true, 1, true]);
  assert.equal(await list.count(), 0);
  // What is on is still listed, with a tick, and choosing it leaves it on. (With learning on there is no council.)
  await page.keyboard.type('@');
  await list.waitFor();
  const learning = list.locator('.cli-menu-item').filter({ hasText: '學習' });
  assert.equal(await learning.locator('.cli-menu-on').count(), 1);
  await learning.tap();
  await page.waitForTimeout(500);
  assert.equal((await phoneBox()).tags.length, 1, 'still on');
  // The keyboard is put away and the box typed in again: the list of the "@" that is there comes back.
  await page.keyboard.type('@');
  await list.waitFor();
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(500);
  assert.equal(await list.count(), 0);
  await tapBox();
  await list.waitFor();
  for (let press = 0; press < 3; press += 1) await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  assert.deepEqual((await phoneBox()).tags, []);

  await page.keyboard.type('@');
  await list.locator('.cli-menu-item').filter({ hasText: '理事會' }).tap();
  await page.waitForFunction(() => { const card = document.querySelector('.mp-sheet'); return card && getComputedStyle(card).visibility === 'visible' && card.getBoundingClientRect().top < window.innerHeight - 100; });
  assert.notEqual(await page.evaluate(() => document.activeElement.id), 'message-input', 'the keyboard went first');
  await page.waitForTimeout(600);
  // A press beside the list: what comes next is to write, with the council in the line (as from the "+", below), and the "@" is gone.
  await page.touchscreen.tap(195, 330);
  await page.waitForTimeout(500);
  const council = await phoneBox();
  assert.deepEqual([council.typed, council.tags.length], [true, 1]);
  assert.ok(!(await page.evaluate(() => document.querySelector('#message-input').textContent)).includes('@'));
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(500);
  assert.deepEqual(await phoneBox(), { height: 53, typed: false, tags: [], model: false });
});

test('files come first, then the keyboard: nothing is typed in while the phone shows its chooser', { timeout: 60_000 }, async () => {
  await page.tap('#add-file-btn');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.ps-tile').nth(2).tap()]);
  await page.waitForTimeout(500);
  assert.deepEqual(await phoneBox(), { height: 53, typed: false, tags: [], model: false });
  await chooser.setFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('words') });
  await page.waitForFunction(() => document.activeElement.id === 'message-input');
  assert.equal(await page.locator('.input-media-preview > *').count(), 1, 'the file is in the box by then');
  assert.equal(await page.locator('[data-keyboard-holder]').count(), 0);
  await page.locator('.input-media-preview button').first().tap();
  await page.evaluate(() => document.activeElement.blur());
  await page.waitForTimeout(500);
  assert.equal((await phoneBox()).height, 53);
});

test('a council chosen in the list is followed by writing, and its notice waits for the list to go', { timeout: 60_000 }, async () => {
  await tapBox();
  await page.waitForTimeout(400);
  await page.tap('#model-picker-btn');
  await page.waitForTimeout(400);
  await page.tap('.mp-quick-title');
  await page.tap('.mp-sheet [data-mp-tab="council"]');
  await page.waitForTimeout(500);
  // (A press on the box of this page tells that there is no key: that is not what is looked for.)
  assert.deepEqual((await page.locator('.notification').allTextContents()).filter((text) => !text.includes('API')), [], 'nothing lies over the title of the list');
  await page.tap('.mp-sheet-done');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.bs-root').count(), 0);
  const chosen = await phoneBox();
  assert.deepEqual([chosen.typed, chosen.tags.length, chosen.model], [true, 1, true]);
  assert.deepEqual(problems, []);
});

test('the council of the "+" opens its list, and what comes next is to write however the list is closed', { timeout: 60_000 }, async () => {
  // (The council of the test before goes: the space, then the tag.)
  await page.evaluate(() => document.querySelector('#message-input').focus());
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(400);
  assert.deepEqual((await phoneBox()).tags, []);
  await page.evaluate(() => document.activeElement.blur());
  await page.tap('#add-file-btn');
  await page.locator('.ps-row').filter({ hasText: '理事會' }).tap();
  await page.waitForSelector('.mp-sheet [data-mp-tab="council"]');
  await page.waitForTimeout(600);
  // A press beside the list (under the notice that there is no key, which is at the top of this page).
  await page.touchscreen.tap(195, 330);
  const chosen = await phoneBox();
  assert.deepEqual([chosen.typed, chosen.tags.length], [true, 1]);
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.bs-root').count(), 0);
});

test('a pull down from the chat to the keyboard sends it away, one that starts on the box does not', { timeout: 60_000 }, async () => {
  // (There is no keyboard here: the page is told of one, and brings the box above it.)
  await page.evaluate(() => {
    window.keyboard = false;
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => (window.keyboard ? 500 : window.innerHeight) });
    document.activeElement.blur();
  });
  const touch = await page.context().newCDPSession(page);
  /** From one place to another, both counted from the edge of the keyboard. */
  const pull = async (above, below) => {
    await page.evaluate(() => {
      document.querySelector('#message-input').focus();
      window.keyboard = true;
      window.visualViewport.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(500);
    const edge = await page.evaluate(() => document.querySelector('.input-wrapper').getBoundingClientRect().bottom);
    const [from, to] = [edge + above, edge + below];
    const at = (type, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 120, y }] });
    await at('touchStart', from);
    for (let y = from; y <= to; y += 50) await at('touchMove', y);
    await at('touchMove', to);
    const during = (await phoneBox()).typed;
    await at('touchEnd');
    return during;
  };
  assert.equal(await pull(-250, -40), true, 'not at the keyboard yet');
  assert.equal(await pull(-30, 200), true, 'from the box');
  assert.equal(await pull(-250, 60), false);
});

test('the side panels and the settings come as the finger touches their button, and the finger that leaves presses nothing else', { timeout: 60_000 }, async () => {
  const touch = await page.context().newCDPSession(page);
  const look = () => page.evaluate(() => ({
    menu: document.querySelector('#sidebar').classList.contains('open'),
    panel: document.querySelector('#history-sidebar').classList.contains('visible'),
    settings: document.querySelector('#settings-modal').classList.contains('visible')
  }));
  /** What is open while the finger is still down, and after it has left. */
  const press = async (selector, at = null) => {
    const { x, y } = at || await page.evaluate((one) => { const box = document.querySelector(one).getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 }; }, selector);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    const down = await look();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(900);
    assert.deepEqual(await look(), down, `${selector}: nothing more happens when the finger leaves`);
    return Object.keys(down).filter((name) => down[name]).join(' ');
  };
  await page.evaluate(() => { document.activeElement.blur(); window.keyboard = false; window.visualViewport.dispatchEvent(new Event('resize')); });
  await page.waitForTimeout(500);
  // (The notice that this page has no key lies over the buttons at the top.)
  await page.evaluate(() => document.querySelectorAll('.notification').forEach((notice) => notice.remove()));
  assert.equal(await press('#menu-toggle-btn'), 'menu');
  assert.equal(await page.evaluate(() => document.querySelector('#settings-modal').dataset.ready), '', 'the settings stand ready behind it');
  assert.equal(await press('#settings-btn'), 'menu settings');
  await page.locator('#settings-mobile-list [data-section="personalization"]').tap();
  await page.waitForTimeout(600);
  assert.equal(await press('#settings-mobile-back-btn'), 'menu settings');
  assert.equal(await page.evaluate(() => document.querySelector('#settings-modal').classList.contains('settings-mobile-detail-open')), false);
  assert.equal(await press('#close-settings-btn'), 'menu');
  assert.equal(await press('#sidebar-overlay', { x: 375, y: 400 }), '');
  assert.equal(await press('#history-panel-toggle-btn'), 'panel');
  assert.equal(await press('#history-sidebar-overlay', { x: 60, y: 400 }), '');
  assert.equal(await page.evaluate(() => document.querySelector('#settings-modal').dataset.ready), undefined);
  assert.deepEqual(problems, []);
});

test('the left menu is seen on its whole way out, by a press beside it and by a pull, past its own width so that its shadow goes too', { timeout: 60_000 }, async () => {
  const touch = await page.context().newCDPSession(page);
  const send = (type, x) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 400 }] });
  const open = async () => {
    await page.tap('#menu-toggle-btn');
    await page.waitForTimeout(700);
  };
  /** The right edge of the menu, at every picture it is seen in, while `act` is done. */
  const follow = async (act) => {
    await page.evaluate(() => {
      window.edges = new Promise((done) => {
        const menu = document.querySelector('#sidebar');
        const seen = [];
        const end = performance.now() + 900;
        const look = () => {
          if (getComputedStyle(menu).visibility !== 'hidden') seen.push(Math.round(menu.getBoundingClientRect().right));
          if (performance.now() < end) requestAnimationFrame(look);
          else done(seen);
        };
        look();
      });
    });
    await act();
    return page.evaluate(() => window.edges);
  };
  const byPress = () => page.touchscreen.tap(375, 400);
  const byPull = async () => {
    await send('touchStart', 200);
    for (let x = 175; x >= 50; x -= 25) await send('touchMove', x);
    await send('touchEnd');
  };
  for (const [how, act] of [['a press', byPress], ['a pull', byPull]]) {
    await open();
    const edges = await follow(act);
    assert.ok(edges.at(-1) <= -20, `${how}: it is gone with its shadow before it is put away: ${edges.join(' ')}`);
    assert.ok(edges.filter((edge) => edge > 5 && edge < 140).length >= 2, `${how}: and seen on the way: ${edges.join(' ')}`);
  }
});

test('the list of sources of the side panel stays out of the timeline, and the filters of its sheet are the colour of the sheet', { timeout: 60_000 }, async () => {
  const seen = await page.evaluate(() => {
    // (The dark theme: there the ground of a chat and of a sheet are two colours.)
    const root = document.documentElement;
    const theme = root.getAttribute('data-theme');
    root.setAttribute('data-theme', 'dark');
    const panel = document.querySelector('#history-sources-list');
    const was = panel.hidden;
    // (As it is left when the timeline is chosen after sources with tabs of their own.)
    panel.classList.add('is-panel');
    panel.hidden = true;
    const away = getComputedStyle(panel).display;
    const card = document.createElement('div');
    card.className = 'bs-card source-sheet';
    const list = Object.assign(document.createElement('div'), { className: 'source-sheet-list is-panel' });
    const tabs = Object.assign(document.createElement('div'), { className: 'source-panel-tabs' });
    list.append(tabs);
    card.append(list);
    document.body.append(card);
    const colours = [getComputedStyle(card).backgroundColor, getComputedStyle(tabs).backgroundColor];
    card.remove();
    panel.classList.remove('is-panel');
    panel.hidden = was;
    if (theme === null) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    return { away, colours };
  });
  assert.equal(seen.away, 'none', 'a list that is put away is not seen');
  assert.equal(seen.colours[1], seen.colours[0], 'no band of another colour behind the filters');
});
