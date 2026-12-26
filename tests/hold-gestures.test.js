import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { HOLD_MS, STILL_MS, installVoiceHold } from '../src/app/ui/voice/voice-hold.js';
import { installSendDepth } from '../src/app/ui/model-picker/send-depth.js';

// The two holds of a phone (Allen's recordings of 2026-12-26): the line of the message box records while it is held, and the send button offers how much to think.

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const touch = (window, target, type, x = 0, y = 0) => {
  const event = new window.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: type === 'touchend' || type === 'touchcancel' ? [] : [{ identifier: 1, clientX: x, clientY: y }] });
  target.dispatchEvent(event);
  return event;
};
const rect = (values) => () => ({ right: values.left + values.width, bottom: values.top + values.height, x: values.left, y: values.top, ...values });

test('holding the line records; the half the finger is on says what letting go does; a short press stays the phone\'s own', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  try {
    document.body.innerHTML = '<div class="input-wrapper"><button id="plus">+</button><div id="box"></div></div>';
    const wrapper = document.querySelector('.input-wrapper');
    const box = document.getElementById('box');
    wrapper.getBoundingClientRect = rect({ left: 0, top: 700, width: 390, height: 56 });
    const calls = [];
    let line = true;
    installVoiceHold({ window, wrapper, isLine: () => line, hold: () => ({ aim: (side) => calls.push(side), release: () => calls.push('release'), lost: () => calls.push('lost') }) });

    touch(window, box, 'touchstart', 100, 720);
    assert.equal(touch(window, box, 'touchend').defaultPrevented, false, 'a short press types in the box');
    await wait(HOLD_MS + 60);
    assert.deepEqual(calls, []);

    touch(window, box, 'touchstart', 100, 720);
    await wait(HOLD_MS + 60);
    assert.deepEqual(calls, ['stop']);
    assert.equal(wrapper.dataset.held, '');
    assert.equal(touch(window, box, 'touchmove', 300, 720).defaultPrevented, true, 'the page does not scroll under it');
    assert.equal(touch(window, box, 'touchend').defaultPrevented, true, 'no keyboard comes of letting go');
    assert.deepEqual(calls, ['stop', 'send', 'release']);
    assert.equal(wrapper.dataset.held, undefined);

    calls.length = 0;
    touch(window, box, 'touchstart', 300, 720);
    await wait(HOLD_MS + 60);
    touch(window, box, 'touchcancel');
    assert.deepEqual(calls, ['send', 'lost'], 'the phone took the touch: told, so that nothing is left waiting for a lift');

    // Moved before the time, a button, and a box that is not one line: nothing.
    calls.length = 0;
    touch(window, box, 'touchstart', 100, 720);
    touch(window, box, 'touchmove', 130, 720);
    await wait(HOLD_MS + 60);
    touch(window, document.getElementById('plus'), 'touchstart', 20, 720);
    await wait(HOLD_MS + 60);
    line = false;
    touch(window, box, 'touchstart', 100, 720);
    await wait(HOLD_MS + 60);
    assert.deepEqual(calls, []);
  } finally { await window.happyDOM.abort(); }
});

const depthPage = async ({ levels = ['低', '中', '高'], busy = false } = {}) => {
  const window = new Window({ url: 'https://noureon.test/', width: 390, height: 844 });
  const { document } = window;
  document.body.innerHTML = '<button id="submit-btn"></button>';
  const button = document.getElementById('submit-btn');
  button.getBoundingClientRect = rect({ left: 340, top: 700, width: 40, height: 40 });
  const proto = window.HTMLElement.prototype;
  const plain = proto.getBoundingClientRect;
  proto.getBoundingClientRect = function () { return this.classList?.contains('sd-name') ? rect({ left: 260, top: 0, width: 40, height: 20 })() : plain.call(this); };
  Object.defineProperty(document.documentElement, 'clientWidth', { value: 390 });
  const calls = [];
  button.addEventListener('click', () => calls.push('send'));
  installSendDepth({ window, document, button, busy: () => busy, words: () => ({ title: 'Thinking', close: 'Close' }), read: () => (levels ? { labels: levels, index: 1 } : null), choose: (index) => calls.push(`level ${index}`) });
  const hold = async () => { touch(window, button, 'touchstart', 360, 720); await wait(HOLD_MS + 60); };
  // (Rows of 48 px over the button, whose top is at 700: the lowest level ends at 690.)
  const rowY = (index) => 690 - 48 * index - 24;
  return { window, document, button, calls, hold, rowY, done: async () => { await wait(200); await window.happyDOM.abort(); } };
};

test('holding send shows the levels, the most thinking at the top; sliding to one and letting go sends with it', async () => {
  const page = await depthPage();
  try {
    await page.hold();
    const { document, window, button } = page;
    assert.deepEqual([...document.querySelectorAll('.sd-name')].map((node) => node.textContent), ['高', '中', '低']);
    assert.equal(document.querySelector('.sd-title').textContent, 'Thinking');
    assert.equal(document.querySelector('.sd-close').getAttribute('aria-label'), 'Close');
    assert.equal(document.querySelector('.sd-row.is-aim'), null, 'still on the button');
    touch(window, button, 'touchmove', 360, page.rowY(2));
    assert.equal(document.querySelector('.sd-row.is-aim .sd-name').textContent, '高');
    assert.equal(touch(window, button, 'touchend').defaultPrevented, true);
    assert.deepEqual(page.calls, ['level 2', 'send']);
  } finally { await page.done(); }
});

test('beside the levels nothing is chosen and they stay: a level is touched to send with it, or the cross closes', async () => {
  const page = await depthPage();
  try {
    const { document, window, button } = page;
    await page.hold();
    touch(window, button, 'touchmove', 360, page.rowY(0));
    touch(window, button, 'touchmove', 60, page.rowY(0));
    assert.equal(document.querySelector('.sd-row.is-aim'), null);
    touch(window, button, 'touchend');
    assert.ok(document.querySelector('.sd-root'), 'it stays');
    assert.deepEqual(page.calls, []);
    const root = document.querySelector('.sd-root');
    touch(window, root, 'touchstart', 360, page.rowY(0));
    touch(window, root, 'touchend');
    assert.deepEqual(page.calls, ['level 0', 'send']);
    await wait(250);
    assert.equal(document.querySelector('.sd-root'), null);

    page.calls.length = 0;
    await page.hold();
    touch(window, button, 'touchend');
    assert.ok(document.querySelector('.sd-root'), 'let go on the button: it stays');
    document.querySelector('.sd-close').click();
    await wait(250);
    assert.equal(document.querySelector('.sd-root'), null);
    assert.deepEqual(page.calls, []);
  } finally { await page.done(); }
});

test('a short press sends as ever; a model without levels, and a reply under way, have nothing to hold for', async () => {
  for (const options of [{}, { levels: null }, { levels: ['中'] }, { busy: true }]) {
    const page = await depthPage(options);
    try {
      if (options.levels !== undefined || options.busy) await page.hold();
      else touch(page.window, page.button, 'touchstart', 360, 720);
      assert.equal(touch(page.window, page.button, 'touchend').defaultPrevented, false, JSON.stringify(options));
      await wait(HOLD_MS + 60);
      assert.equal(page.document.querySelector('.sd-root'), null);
    } finally { await page.done(); }
  }
});

test('from a little before a hold nothing of the page can be selected, and a quick press is left to the phone', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  try {
    document.body.innerHTML = '<div class="input-wrapper"><div id="box"></div></div>';
    const wrapper = document.querySelector('.input-wrapper');
    const box = document.getElementById('box');
    wrapper.getBoundingClientRect = rect({ left: 0, top: 700, width: 390, height: 56 });
    installVoiceHold({ window, wrapper, isLine: () => true, hold: () => ({ aim() {}, release() {}, lost() {} }) });
    const marked = () => document.documentElement.hasAttribute('data-holding');
    touch(window, box, 'touchstart', 100, 720);
    assert.equal(marked(), false);
    await wait(STILL_MS + 40);
    assert.equal(marked(), true, 'before an iPhone takes it for a long press of its own');
    touch(window, box, 'touchend');
    assert.equal(marked(), false, 'gone again before the press is told: the box is typed in as ever');
    touch(window, box, 'touchstart', 100, 720);
    await wait(HOLD_MS + 60);
    assert.equal(marked(), true);
    touch(window, box, 'touchend');
    assert.equal(marked(), false);
  } finally { await window.happyDOM.abort(); }
});
