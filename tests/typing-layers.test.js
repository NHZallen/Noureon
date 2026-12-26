import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { installViewportLock } from '../src/app/runtime/features/viewport-lock.js';

const CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 CriOS/143.0 Mobile/15E148 Safari/604.1';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * An iPhone, 700 px high, with a layer over the app: a head of 50, a list from 50 to 540, a foot from 540 to 600, and a box from 600 to 700 (or a field in the list). Its keyboard covers
 * 300 px and Chrome's own bar 48 of what is left; the phone slides the page by itself. A rect is where a thing stands on the screen.
 */
const layered = ({ field = 'box', scrolled = 0, userAgent = CHROME } = {}) => {
  const window = new Window({ url: 'https://example.test/', settings: { navigator: { userAgent } } });
  const { document } = window;
  const listeners = {};
  let slid = 0;
  window.visualViewport = { height: 700, offsetTop: 0, pageTop: 0, scale: 1, addEventListener: (name, run) => { const all = listeners[name]?.all || []; all.push(run); listeners[name] = Object.assign((event) => all.forEach((one) => one(event)), { all }); }, removeEventListener() {} };
  window.innerHeight = 700;
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => slid });
  document.documentElement.getBoundingClientRect = () => ({ top: -slid, bottom: 700 - slid, left: 0, width: 390, height: 700 });
  const asked = [];
  window.scrollTo = (x, y) => asked.push(y);
  window.requestAnimationFrame = (run) => { run(); return 1; };
  document.body.innerHTML = `<div id="app-container"><main id="chat-workspace"><div id="chat-container"><div id="message-list"></div></div></main></div>
    <div id="notification-container"></div>
    <div id="layer" style="position: fixed; top: 0px; right: 0px; bottom: 0px; left: 0px;"><div id="page" style="max-height: 630px;"><div id="list" style="overflow-y: auto; padding-top: 10px;"><p id="first">1</p><input id="inside"></div>
    <div id="foot">OK</div><textarea id="box"></textarea></div></div>`;
  const at = (id) => document.getElementById(id);
  const list = at('list');
  const moves = [];
  const px = (value) => Number.parseFloat(value) || 0;
  const place = (id, top, height) => {
    Object.defineProperty(at(id), 'offsetHeight', { configurable: true, get: () => height });
    Object.defineProperty(at(id), 'offsetWidth', { configurable: true, get: () => 390 });
    // (With what its layer has been lifted.)
    const y = () => top() - slid + (Number.parseFloat(at('layer').style.translate?.split(' ')[1]) || 0);
    at(id).getBoundingClientRect = () => ({ top: y(), bottom: y() + height, left: 0, width: 390, height });
    at(id).animate = (frames) => { moves.push([id, Object.values(frames[0])[0]]); return { cancel() {} }; };
  };
  place('layer', () => 0, 700);
  place('page', () => 0, 700);
  place('list', () => 50, 490);
  place('first', () => 50 + px(list.style.paddingTop) - list.scrollTop, 20);
  place('inside', () => 250 + px(list.style.paddingTop) - list.scrollTop, 40);
  place('foot', () => 540, 60);
  place('box', () => 600, 100);
  let top = scrolled;
  Object.defineProperty(list, 'scrollTop', { configurable: true, get: () => top, set: (value) => { top = Math.max(0, value); } });
  const dispose = installViewportLock(window, document);
  const slide = (to) => { slid = to; window.visualViewport.offsetTop = to; window.visualViewport.pageTop = to; listeners.scroll(); };
  const keyboard = (up) => { window.visualViewport.height = up ? 400 : 700; window.innerHeight = up ? 567 : 700; listeners.resize(); };
  return {
    window, document, at, list, moves, asked, dispose, slide, keyboard, tell: (name) => listeners[name](),
    screen: (id) => at(id).getBoundingClientRect().top,
    styles: () => ({ layer: at('layer').getAttribute('style'), page: at('page').getAttribute('style'), list: list.getAttribute('style') }),
    async up(to) { at(field).focus(); slide(to / 2); slide(to); keyboard(true); await wait(450); },
    async down() { at(field).blur(); await wait(20); slide(0); keyboard(false); await wait(450); }
  };
};

test('a layer over the app stands on the page, where it is and as large as it is, from the moment something in it is typed in until the keyboard has gone', async () => {
  const t = layered();
  const before = t.styles();
  t.at('box').focus();
  const { style } = t.at('layer');
  assert.deepEqual([style.position, style.top, style.left, style.width, style.height], ['absolute', '0px', '0px', '390px', '700px'], 'at once: the phone looks at where the field stands right after');
  assert.equal(t.document.documentElement.hasAttribute('data-typing'), false, 'the app under it stays as it is');
  t.at('box').blur();
  await wait(450);
  await t.up(300);
  assert.equal(t.at('layer').style.height, '700px', 'also when Chrome makes the page lower');
  assert.deepEqual(t.asked, [], 'the slide is left to the phone');
  await t.down();
  assert.deepEqual(t.styles(), before);
  assert.equal(t.at('layer').hasAttribute('data-on-page'), false);
  t.dispose();
});

test('a box as tall as a share of the screen keeps its size when Chrome gives the page another height', async () => {
  const t = layered();
  t.at('box').focus();
  t.at('page').style.maxHeight = '510px'; // 90vh of a page that is 133 px lower
  t.keyboard(true);
  assert.equal(t.at('page').style.maxHeight, '630px');
  t.dispose();
});

// (Until 15:52 of 25 December such a list was brought down into view and taken back: Allen saw two jumps.)
test('a list above the box is left to the slide of the phone: it only gets the room to be scrolled to its start, and nothing on the screen moves with it, up or down', async () => {
  const t = layered();
  t.at('box').focus();
  t.slide(300);
  const row = t.screen('first');
  t.keyboard(true);
  await wait(450);
  assert.equal(t.list.style.paddingTop, '260px', 'as much as is slid away of it (250), and what it had');
  assert.equal(t.screen('first'), row);
  t.list.scrollTop = 0;
  assert.equal(t.screen('first'), 10, 'all of it can be reached');
  t.list.scrollTop = 250;
  await t.down();
  assert.deepEqual([t.screen('first'), t.list.scrollTop, t.list.style.paddingTop, t.moves], [60, 0, '10px', []]);
  t.dispose();
});

test('a list that has been scrolled, and the one the field stands in, stay where they are', async () => {
  const scrolled = layered({ scrolled: 400 });
  scrolled.at('box').focus();
  scrolled.slide(300);
  const row = scrolled.screen('first');
  scrolled.keyboard(true);
  await wait(450);
  assert.deepEqual([scrolled.screen('first'), scrolled.list.scrollTop], [row, 650]);
  await scrolled.down();
  assert.deepEqual([scrolled.list.scrollTop, scrolled.list.style.paddingTop, scrolled.moves.filter(([id]) => id === 'first')], [400, '10px', []]);
  scrolled.dispose();

  const inside = layered({ field: 'inside' });
  inside.at('inside').focus();
  inside.slide(100);
  const field = inside.screen('inside');
  inside.keyboard(true);
  await wait(450);
  assert.equal(inside.screen('inside'), field, 'what is typed in does not move');
  assert.equal(inside.list.style.paddingTop, '60px');
  inside.dispose();
});

// (Until 16:17 of 25 December they came up above the keyboard: they came after it, and hung in the middle of the page when it went.)
test('the buttons at the foot stay where they are, under the keyboard; the list above them can be scrolled free of it', async () => {
  const t = layered({ field: 'inside' });
  await t.up(100);
  assert.equal(t.at('foot').getAttribute('style'), null);
  // What is seen of the page ends at 100 + 400, less the bar of Chrome: 452. The list ends at 540.
  assert.equal(t.list.style.paddingBottom, '88px');
  await t.down();
  assert.deepEqual([t.at('foot').getAttribute('style'), t.list.style.paddingBottom, t.moves], [null, '', []]);
  t.dispose();
});

// Allen's recording of 16:30, 2026-12-25: the button of the new project stood 34 px higher while the keyboard was up.
test('what the phone keeps free at the end of the screen stays what it was: an iPhone makes it larger while its keyboard is up', async () => {
  const t = layered({ field: 'inside' });
  const free = (px) => t.document.documentElement.style.setProperty('--safe-bottom', px);
  free('0px');
  t.at('inside').focus();
  assert.equal(t.at('layer').style.getPropertyValue('--safe-bottom'), '0px');
  free('34px');
  t.keyboard(true);
  await wait(450);
  t.at('box').focus();
  assert.equal(t.at('layer').style.getPropertyValue('--safe-bottom'), '0px', 'also for another field, while it is larger');
  t.at('box').blur();
  await wait(20);
  t.keyboard(false);
  free('0px');
  await wait(450);
  assert.equal(t.at('layer').style.getPropertyValue('--safe-bottom'), '');
  t.dispose();
});

// Allen's recording of 16:31: the row of the colours gave way, and the icons came up over it.
test('the room that a list gets takes nothing from what is in it', async () => {
  const t = layered({ field: 'inside' });
  const first = t.at('first');
  first.style.height = '20px';
  Object.defineProperty(first, 'offsetHeight', { configurable: true, get: () => (t.list.style.paddingBottom && !first.style.minHeight ? 5 : 20) });
  await t.up(100);
  assert.equal(t.list.style.paddingBottom, '88px');
  assert.deepEqual([first.offsetHeight, first.style.minHeight], [20, '20px']);
  await t.down();
  assert.equal(first.style.minHeight, '');
  t.dispose();
});

test('a notice is seen while the page is slid, and stands at the top of the screen again afterwards', async () => {
  const t = layered();
  await t.up(300);
  assert.equal(t.at('notification-container').style.marginTop, '300px');
  t.at('box').blur();
  await wait(20);
  assert.equal(t.at('notification-container').style.marginTop, '');
  t.dispose();
});

test('a box that is only ticked brings no keyboard, and an Android phone makes the page lower by itself: no layer is touched', async () => {
  const ticked = layered();
  const before = ticked.styles();
  ticked.at('inside').type = 'checkbox';
  ticked.at('inside').focus();
  assert.deepEqual(ticked.styles(), before);
  ticked.dispose();
  const android = layered({ userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/143 Mobile Safari/537.36' });
  await android.up(0);
  assert.deepEqual(android.styles(), before);
  assert.equal(android.document.documentElement.style.getPropertyValue('--vv-bottom'), '400px');
  android.dispose();
});

// What Allen's iPhone did (recording of 15:04, 2026-12-25): the button of Chrome hides the keyboard and the field stays the one that is typed in; nothing tells the page.
test('a keyboard that is hidden without the field being left: everything goes back all the same, and the field is left so that the next press begins anew', async () => {
  const t = layered({ field: 'inside' });
  const before = t.styles();
  await t.up(100);
  assert.equal(t.list.style.paddingBottom, '88px');
  t.slide(0);
  t.keyboard(false);
  assert.equal(t.document.activeElement, t.at('inside'));
  assert.equal(t.list.style.paddingBottom, '', 'as soon as the keyboard is told to be gone');
  // It is told of once more, for a moment.
  t.keyboard(true);
  await wait(250);
  assert.equal(t.list.style.paddingBottom, '');
  t.keyboard(false);
  await wait(900);
  assert.notEqual(t.document.activeElement, t.at('inside'));
  assert.deepEqual(t.styles(), before);
  await t.up(100);
  assert.equal(t.at('layer').style.position, 'absolute');
  assert.equal(t.list.style.paddingBottom, '88px');
  t.dispose();
});

test('a press on the field while its keyboard is just going begins again: it is not left under the finger', async () => {
  const t = layered();
  await t.up(300);
  t.slide(0);
  t.keyboard(false);
  const event = new t.window.Event('touchend', { bubbles: true });
  Object.defineProperty(event, 'touches', { value: [] });
  t.at('box').dispatchEvent(event);
  await wait(450);
  assert.equal(t.document.activeElement, t.at('box'));
  assert.equal(t.at('layer').style.position, 'absolute');
  t.dispose();
});

test('where a fixed layer is seen is not believed: an iPhone tells the place it had while the page was slid for a while', () => {
  const t = layered();
  const layer = t.at('layer');
  layer.getBoundingClientRect = () => ({ top: layer.style.position === 'absolute' ? 0 : 316, left: 0, bottom: 1016, width: 390, height: 700 });
  t.at('box').focus();
  assert.deepEqual([layer.style.position, layer.style.top], ['absolute', '0px']);
  t.dispose();
});

test('a field that the phone has left under the keyboard comes into view with its layer, and goes back with the keyboard; one that is seen is left alone', async () => {
  const t = layered();
  await t.up(0);
  // The box ends at 700, what is seen of the page at 400.
  assert.equal(t.at('layer').style.translate, '0px -308px');
  t.slide(0);
  t.keyboard(false);
  assert.equal(t.at('layer').style.translate, '0px 0px');
  await wait(500);
  assert.equal(t.at('layer').style.translate, '');
  t.dispose();
  const seen = layered();
  await seen.up(312);
  assert.equal(seen.at('layer').style.translate || '', '');
  seen.dispose();
});

test('a layer that was drawn again while its field is typed in is put on the page again', async () => {
  const t = layered();
  t.at('box').focus();
  t.at('layer').setAttribute('style', 'position: fixed; top: 0px; left: 0px;');
  t.slide(300);
  t.keyboard(true);
  await wait(450);
  assert.equal(t.at('layer').style.position, 'absolute');
  t.dispose();
});

// The numbers of the recording of 15:20: with the keyboard up the page is told to be as low as what is seen (339 and 339) and is scrolled (316), and Chrome's own bar is counted in.
test('Chrome that tells all that is covered: nothing more is taken off for its bar, and a notice, which is fixed to the screen, stays where it is', async () => {
  const t = layered({ field: 'inside' });
  t.at('inside').focus();
  t.slide(100);
  t.window.visualViewport.offsetTop = 0;
  t.window.visualViewport.height = 400;
  t.window.innerHeight = 400;
  t.window.visualViewport.pageTop = 100;
  t.tell('resize');
  await wait(450);
  // Seen: 100 to 500. The list ends at 540.
  assert.equal(t.list.style.paddingBottom, '40px');
  assert.equal(t.at('notification-container').style.marginTop, '');
  t.dispose();
});

test('a field in a menu that hangs on the message box is measured by itself, not by the message box, which the keyboard covers', async () => {
  const t = layered({ field: 'inside' });
  t.at('page').className = 'input-wrapper';
  t.at('page').getBoundingClientRect = () => ({ top: 240, bottom: 700, left: 0, width: 390, height: 460 });
  t.at('inside').focus();
  t.keyboard(true);
  await wait(450);
  assert.equal(t.at('layer').style.translate || '', '', 'it is seen where it is: nothing goes up');
  t.at('inside').id = 'message-input';
  t.keyboard(true);
  await wait(450);
  assert.match(t.at('layer').style.translate || '', /^0px -\d+px$/, 'the message box and its buttons do');
  t.dispose();
});

test('a box that the phone slid 36 px too little is brought out from under the bar of Chrome', async () => {
  const t = layered();
  t.at('box').focus();
  t.slide(264);
  Object.assign(t.window.visualViewport, { offsetTop: 0, pageTop: 264, height: 400 });
  t.window.innerHeight = 400;
  t.tell('resize');
  await wait(450);
  // Seen to 664, the box ends at 700.
  assert.equal(t.at('layer').style.translate, '0px -44px');
  t.dispose();
});

// Allen's recording of 15:52: the search was lifted too far while the page was still on its way, and the menu under it showed below its end.
test('a covered field is measured only when all stands still, and what was too much is taken back; under the end of a layer its own ground goes on', async () => {
  const t = layered();
  t.at('layer').style.backgroundColor = 'rgb(20, 20, 20)';
  t.at('box').focus();
  assert.match(t.at('layer').style.boxShadow, /^0 50vh 0 0 rgb\(20, 20, 20\)$/);
  t.slide(150);
  Object.assign(t.window.visualViewport, { offsetTop: 0, height: 400 });
  t.window.innerHeight = 400;
  t.tell('resize');
  await wait(120);
  assert.equal(t.at('layer').style.translate || '', '', 'the page is on its way');
  t.slide(264);
  await wait(400);
  assert.equal(t.at('layer').style.translate, '0px -44px');
  // The phone slides the rest after all.
  t.slide(300);
  await wait(900);
  assert.equal(t.at('layer').style.translate, '0px 0px');
  t.dispose();
});
