import assert from 'node:assert/strict';
import test from 'node:test';

import { readFileSync } from 'node:fs';

import { Window } from 'happy-dom';

import { createFocusMode } from '../src/app/ui/browser-live/focus-mode.js';

const make = (options = {}) => {
  const window = new Window();
  const { document } = window;
  const calls = [];
  const controller = new Proxy({}, { get: (_, name) => (...args) => calls.push([name, ...args]) });
  const input = { log: [], pointer(...a) { this.log.push(['pointer', ...a]); }, wheel(...a) { this.log.push(['wheel', ...a]); }, key(...a) { this.log.push(['key', ...a]); }, text(...a) { this.log.push(['text', ...a]); } };
  const source = { input, mount() {}, mountLens() {}, destroy() {} };
  const mode = createFocusMode({ document, language: 'en', source, controller, state: { domain: 'acme.com' }, ...options });
  const q = (selector) => document.querySelector(selector);
  const click = (selector) => q(selector).click();
  const pointer = (type, id, x, y, at) => {
    const event = new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    Object.defineProperty(event, 'pointerId', { value: id });
    Object.defineProperty(event, 'timeStamp', { value: at });
    q('.bf-pad').dispatchEvent(event);
  };
  return { window, document, calls, input, mode, q, click, pointer };
};

test('while the model works: the site, the tabs, Take over below and the row over the screen (the capsule, the cross that ends the browser); no pad, no tools', () => {
  const { window, mode, q, calls, click } = make();
  try {
    assert.equal(q('.bf-site').textContent, 'acme.com');
    assert.equal(q('.bf-status'), null, 'no line of words above the screen: it can sit lower');
    assert.equal(q('.bf-pad').hidden, true);
    assert.equal(q('.bf-tools').hidden, true);
    const buttons = [...document_buttons(q)].filter((node) => !node.hidden).map((node) => node.getAttribute('aria-label'));
    assert.deepEqual(buttons, ['Take over'], 'the Stop below is gone: the cross of the row cancels');
    click('.bf-round[data-act="stop"]');
    click('.bf-act.is-primary');
    assert.deepEqual(calls.map((c) => c[0]), ['onStop', 'onTakeOver']);
    assert.equal(mode.view.element.style.aspectRatio, '1024 / 768');
  } finally {
    window.happyDOM.abort();
  }
});
const document_buttons = (q) => q('.bf-actions').querySelectorAll('button');

test('there is no tab strip of our own: the screen shows the browser\'s', () => {
  const { window, document } = make();
  try {
    assert.equal(document.querySelectorAll('.bf-tab').length, 0);
    assert.equal(document.querySelectorAll('.bf-tab-new').length, 0);
  } finally {
    window.happyDOM.abort();
  }
});

test('taking over: the pad, the tools and "Give back" appear, Stop and Take over go; the dot is a ring', () => {
  const { window, mode, q, click, calls } = make();
  try {
    mode.update({ control: 'user' });
    assert.equal(q('.bf-pad').hidden, false);
    assert.equal(q('.bf-tools').hidden, false);
    assert.ok(q('.bf-dot').classList.contains('is-user'));
    const visible = [...q('.bf-actions').querySelectorAll('button')].filter((node) => !node.hidden).map((node) => node.getAttribute('aria-label'));
    assert.deepEqual(visible, ['Give back to the model']);
    click('.bf-actions .is-primary:not([hidden])');
    assert.deepEqual(calls.at(-1), ['onGiveBack']);
    mode.update({ control: 'model' });
    assert.equal(q('.bf-pad').hidden, true);
  } finally {
    window.happyDOM.abort();
  }
});

test('the trackpad: a tap clicks where the circle is; a slide moves the circle (the person\'s one) and the browser', () => {
  const { window, mode, pointer, input } = make();
  try {
    mode.update({ control: 'user' });
    pointer('pointerdown', 1, 10, 10, 0);
    pointer('pointerup', 1, 10, 10, 100);
    assert.deepEqual(input.log.map((entry) => `${entry[0]}:${entry[3] ?? ''}`), ['pointer:down', 'pointer:up']);
    assert.equal(mode.view.cursor.by, 'user');
    input.log.length = 0;
    pointer('pointerdown', 2, 10, 10, 200);
    pointer('pointermove', 2, 30, 10, 220);
    pointer('pointerup', 2, 30, 10, 240);
    assert.ok(input.log.some((entry) => entry[0] === 'pointer' && entry[3] === 'move'));
    assert.ok(!input.log.some((entry) => entry[3] === 'down'), 'a slide is not a click');
  } finally {
    window.happyDOM.abort();
  }
});

test('the keyboard: long text is written first and sent in one go; the key row sends single keys; paste with the clipboard sends its text, without it opens the keyboard', async () => {
  const { window, mode, q, input, click } = make({ readClipboard: async () => 'from clipboard' });
  try {
    mode.update({ control: 'user' });
    assert.equal(q('.bf-kb').hidden, true);
    assert.equal(q('.bf-tool:nth-child(1)').textContent, 'Keyboard');
    click('.bf-tool:nth-child(1)');
    assert.equal(q('.bf-kb').hidden, false);
    assert.equal(q('.bf-tool:nth-child(1)').textContent, 'Trackpad', 'with the keyboard open the button goes back to the trackpad, and says so');
    assert.equal(q('.bf-tool:nth-child(1)').getAttribute('aria-label'), 'Trackpad');
    click('.bf-tool:nth-child(1)');
    assert.equal(q('.bf-kb').hidden, true);
    assert.equal(q('.bf-tool:nth-child(1)').textContent, 'Keyboard');
    click('.bf-tool:nth-child(1)');
    assert.equal(q('.bf-kb').hidden, false);
    q('.bf-kb-field').value = '你好，世界';
    click('.bf-kb-send');
    assert.deepEqual(input.log.at(-1), ['text', '你好，世界']);
    assert.equal(q('.bf-kb-field').value, '');
    click('.bf-key');
    assert.deepEqual(input.log.slice(-2), [['key', 'Escape', true], ['key', 'Escape', false]]);
    click('.bf-tool:nth-child(2)');
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(input.log.at(-1), ['text', 'from clipboard']);
  } finally {
    window.happyDOM.abort();
  }
  const second = make({ readClipboard: async () => { throw new Error('denied'); } });
  try {
    second.mode.update({ control: 'user' });
    second.click('.bf-tool:nth-child(2)');
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(second.q('.bf-kb').hidden, false, 'the clipboard was refused: the keyboard of the page is the way');
  } finally {
    second.window.happyDOM.abort();
  }
});

test('the menu: back, screenshot for the model, copy address, and the ratios with the chosen one marked', () => {
  const { window, q, click, calls, document, mode } = make();
  try {
    click('.bf-top .bf-icon:last-child');
    const items = [...document.querySelectorAll('.bf-menu-item')].map((node) => node.getAttribute('aria-label'));
    assert.deepEqual(items, ['Back', 'Screenshot to the model', 'Copy address', '4:3', '16:9', 'Upright']);
    assert.equal(q('.bf-menu-ratio.is-on').getAttribute('aria-label'), '4:3');
    q('.bf-menu-item:nth-child(2)').click();
    assert.equal(q('.bf-menu'), null, 'the menu closes after a choice');
    assert.deepEqual(calls.at(-1), ['onScreenshot']);
    click('.bf-top .bf-icon:last-child');
    [...document.querySelectorAll('.bf-menu-ratio')].find((node) => node.getAttribute('aria-label') === '16:9').click();
    assert.deepEqual(calls.at(-1), ['onRatio', '16:9']);
    mode.update({ ratio: '16:9' });
    assert.equal(mode.view.element.style.aspectRatio, '1280 / 720');
  } finally {
    window.happyDOM.abort();
  }
});

test('there is one way back, the arrows that point inward, and one cross, which ends the browser; when the work is over the cross goes', () => {
  const { window, document, q, click, calls, mode } = make();
  try {
    const back = q('.bf-top .bf-icon:first-child');
    assert.equal(back.getAttribute('aria-label'), 'Back to the card');
    back.click();
    assert.equal(document.querySelectorAll('.bf-round').length, 1, 'only the cross is on the picture');
    assert.equal(q('.bf-round').getAttribute('aria-label'), 'End the browser');
    click('.bf-round');
    assert.deepEqual(calls.map((c) => c[0]), ['onClose', 'onStop']);
    mode.update({ over: true });
    assert.ok([...q('.bf-actions').querySelectorAll('button')].every((node) => node.hidden));
    assert.equal(q('.bf-round[data-act="stop"]').hidden, true, 'nothing to cancel any more');
  } finally {
    window.happyDOM.abort();
  }
});

test('the row over the screen says what is done, with the state; a press on the capsule shows the steps over the screen and the cross hides them', () => {
  const { window, q, mode } = make();
  try {
    mode.update({ label: 'Browsing: acme.com', status: 'run', steps: [{ label: 'Browsing: acme.com', state: 'done' }, { label: 'Working in acme.com', state: 'run' }] });
    assert.equal(q('.bf-cap .bcard-text').textContent, 'Browsing: acme.com');
    assert.ok(q('.bf-cap .bcard-spin'), 'the ring turns while it runs');
    assert.equal(q('.bf-steps').hidden, true);
    q('.bf-cap').click();
    assert.equal(q('.bf-steps').hidden, false);
    assert.equal([...q('.bf-steps').querySelectorAll('.bf-step')].length, 2);
    q('.bf-steps-close').click();
    assert.equal(q('.bf-steps').hidden, true);
    mode.update({ status: 'done', label: 'Done', over: true });
    assert.ok(q('.bf-cap .bcard-icon').classList.contains('is-done'));
  } finally {
    window.happyDOM.abort();
  }
});

test('a press on the empty room leaves the focus mode, as the cross does; not while the browser is in the person\'s hands (there it is the trackpad), and not on a button', () => {
  const { window, q, calls, mode } = make();
  try {
    q('.bf').click();
    assert.deepEqual(calls.map((c) => c[0]), ['onClose'], 'the room');
    q('.bf-actions').click();
    assert.equal(calls.length, 2);
    q('.bf-site').click();
    q('.bf-cap').click();
    assert.equal(calls.length, 2, 'what is not empty does not leave');
    mode.update({ control: 'user' });
    q('.bf').click();
    assert.equal(calls.length, 2, 'the person has the browser');
  } finally {
    window.happyDOM.abort();
  }
});

// The fingers on the picture of a phone. The frame of the test is 400 x 300.
const fingers = (setup) => {
  const { window, mode, document } = setup;
  const frame = document.querySelector('.bf-pic');
  Object.defineProperty(frame, 'clientWidth', { configurable: true, value: 400 });
  Object.defineProperty(frame, 'clientHeight', { configurable: true, value: 300 });
  frame.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 });
  const surface = mode.view.element;
  const touch = (type, id, x, y, at) => {
    const event = new window.MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    Object.defineProperty(event, 'pointerId', { value: id });
    Object.defineProperty(event, 'timeStamp', { value: at });
    surface.dispatchEvent(event);
  };
  return { frame, surface, touch };
};

test('a pull down on the picture takes it along and puts it back to the card when it went far enough or fast enough; let go early it returns; not while the person holds the browser', () => {
  const setup = make();
  const { window, calls, mode, document } = setup;
  try {
    const { frame, touch } = fingers(setup);
    touch('pointerdown', 1, 100, 100, 0);
    touch('pointermove', 1, 104, 160, 400);
    assert.match(frame.style.transform, /translate\(2\.4\d*px, 60px\) scale\(0\.9/);
    assert.ok(Number(document.querySelector('.bf-ground').style.opacity) < 1, 'the conversation shows behind');
    touch('pointerup', 1, 104, 160, 420);
    assert.equal(calls.length, 0, 'not far, not fast: it returns');
    assert.equal(frame.style.transform, '');
    assert.equal(document.querySelector('.bf-ground').style.opacity, '');
    touch('pointerdown', 1, 100, 100, 1000);
    touch('pointermove', 1, 100, 160, 1400);
    touch('pointermove', 1, 100, 230, 1900);
    touch('pointerup', 1, 100, 230, 1920);
    assert.deepEqual(calls.map((c) => c[0]), ['onClose'], 'far enough');
    touch('pointerdown', 1, 100, 100, 3000);
    touch('pointermove', 1, 100, 140, 3030);
    touch('pointerup', 1, 100, 140, 3032);
    assert.equal(calls.length, 2, 'a flick');
    touch('pointerdown', 1, 100, 200, 4000);
    touch('pointermove', 1, 100, 60, 4030);
    touch('pointerup', 1, 100, 60, 4032);
    assert.equal(calls.length, 2, 'up is not the way');
    mode.update({ control: 'user' });
    touch('pointerdown', 1, 100, 100, 5000);
    touch('pointermove', 1, 100, 260, 5030);
    touch('pointerup', 1, 100, 260, 5032);
    assert.equal(calls.length, 2, 'the person holds the browser: only the arrows');
  } finally {
    window.happyDOM.abort();
  }
});

test('two taps zoom where they were and two more undo it; two fingers zoom; zoomed, one finger moves about and the circle of the trackpad is kept in view', () => {
  const setup = make();
  const { window, calls, mode, document, pointer } = setup;
  try {
    const { surface, touch } = fingers(setup);
    const tap = (x, y, at) => { touch('pointerdown', 1, x, y, at); touch('pointerup', 1, x, y, at + 40); };
    tap(300, 100, 1000);
    assert.equal(surface.style.transform, '', 'one tap is nothing');
    tap(300, 100, 1200);
    // The point (300, 100) of the picture is in the middle of the frame: 300 * 2.4 - 200 and 100 * 2.4 - 150.
    assert.match(surface.style.transform, /translate\(-520px, -90(\.0+\d*)?px\) scale\(2\.4\)/);
    assert.ok(document.querySelector('.bf').classList.contains('is-near'), 'the row does not lie over what is read');
    touch('pointerdown', 1, 200, 100, 3000);
    touch('pointermove', 1, 260, 150, 3050);
    touch('pointerup', 1, 260, 150, 3060);
    assert.match(surface.style.transform, /translate\(-460px, -40(\.0+\d*)?px\)/);
    assert.equal(calls.length, 0, 'moving about is not a pull');
    tap(200, 100, 5000);
    tap(200, 100, 5200);
    assert.equal(surface.style.transform, '');
    touch('pointerdown', 1, 150, 150, 7000);
    touch('pointerdown', 2, 250, 150, 7010);
    touch('pointermove', 1, 100, 150, 7050);
    touch('pointermove', 2, 300, 150, 7060);
    assert.match(surface.style.transform, /scale\(2\)/);
    touch('pointerup', 1, 100, 150, 7070);
    touch('pointerup', 2, 300, 150, 7080);
    assert.match(surface.style.transform, /translate\(-200px, -150px\) scale\(2\)/, 'the point between the fingers stayed');
    mode.update({ control: 'user' });
    assert.equal(surface.style.transform, '', 'another hand on the browser: the whole screen again');
    tap(200, 150, 9000);
    tap(200, 150, 9200);
    const before = surface.style.transform;
    Object.defineProperty(document.querySelector('.bf-pad'), 'clientWidth', { configurable: true, value: 300 });
    pointer('pointerdown', 5, 10, 10, 9500);
    pointer('pointermove', 5, 90, 10, 9550);
    pointer('pointerup', 5, 90, 10, 9560);
    assert.notEqual(surface.style.transform, before, 'the circle went out of sight: the picture follows it');
  } finally {
    window.happyDOM.abort();
  }
});

test('the trackpad: a long press, a double tap or a context menu on it start nothing (no selection, no callout)', () => {
  const { window, document, mode } = make();
  try {
    mode.update({ control: 'user' });
    const pad = document.querySelector('.bf-pad');
    for (const name of ['selectstart', 'contextmenu', 'dblclick']) {
      const event = new window.Event(name, { cancelable: true, bubbles: true });
      pad.dispatchEvent(event);
      assert.equal(event.defaultPrevented, true, name);
    }
  } finally {
    window.happyDOM.abort();
  }
});

test('the styles: nothing in the focus mode is selectable but the fields; the row of the model\'s work goes away while the person has the browser, and comes back', () => {
  const css = readFileSync(new URL('../src/styles/browser-focus.css', import.meta.url), 'utf8');
  assert.match(css, /\.bf, \.bf \* \{[^}]*user-select: none[^}]*-webkit-touch-callout: none/);
  assert.match(css, /\.bf input, \.bf textarea \{[^}]*user-select: text/);
  assert.match(css, /\.bf\[data-control="user"\] \.bf-row \{[^}]*opacity: 0[^}]*visibility: hidden[^}]*pointer-events: none/);
  const { window, document, mode } = make();
  try {
    mode.update({ control: 'user' });
    assert.equal(document.querySelector('.bf').dataset.control, 'user');
    mode.update({ control: 'model' });
    assert.equal(document.querySelector('.bf').dataset.control, 'model', 'given back: the row is back');
  } finally {
    window.happyDOM.abort();
  }
});

test('the eye: while the browser is in the person\'s hands they can show what they type into the fields that are dots; it asks the owner, says what it does, and goes back to dots when the browser is given back', () => {
  const { window, mode, q, calls, document } = make();
  try {
    const eyes = () => [...document.querySelectorAll('.bf-tool')].filter((node) => /what I type/.test(node.getAttribute('aria-label')));
    assert.equal(eyes().length, 1, 'one, on the tools of the phone');
    assert.equal(q('.bf-tools').hidden, true, 'not while the model works');
    mode.update({ control: 'user' });
    assert.equal(q('.bf-tools').hidden, false);
    const eye = q('.bf-tools').querySelector('.bf-tool[aria-label="Show what I type"]');
    assert.ok(eye, 'it says what it does');
    assert.equal(eye.getAttribute('aria-pressed'), 'false');
    eye.click();
    assert.deepEqual(calls.at(-1), ['onReveal', true]);
    mode.update({ reveal: true });
    const shown = q('.bf-tools').querySelector('.bf-tool[aria-label="Hide what I type"]');
    assert.ok(shown, 'now it offers to hide');
    assert.equal(shown.getAttribute('aria-pressed'), 'true');
    shown.click();
    assert.deepEqual(calls.at(-1), ['onReveal', false]);
    mode.update({ reveal: true });
    mode.update({ control: 'model' });
    assert.equal(mode.state.reveal, false, 'given back: the dots are back');
    mode.update({ control: 'user' });
    assert.ok(q('.bf-tools').querySelector('.bf-tool[aria-label="Show what I type"]'), 'a new takeover starts with the dots');
  } finally { mode.destroy(); window.close(); }
  const side = make({ layout: 'panel' });
  try {
    side.mode.update({ control: 'user' });
    const eye = side.q('.bf-bar-tools').querySelector('.bf-tool[aria-label="Show what I type"]');
    assert.ok(eye, 'on the side panel of a computer it is on the bar');
    eye.click();
    assert.deepEqual(side.calls.at(-1), ['onReveal', true]);
  } finally { side.mode.destroy(); side.window.close(); }
});

test('what the person does on the screen goes to the stream the view has now: after a reconnect the new source gets it, not the one that was let go', () => {
  const { window, mode, input } = make({ layout: 'panel', state: { domain: 'acme.com', control: 'user' } });
  try {
    const fresh = { input: { log: [], pointer(...a) { this.log.push(['pointer', ...a]); }, wheel() {}, key(...a) { this.log.push(['key', ...a]); }, text() {} }, mount() {}, mountLens() {}, destroy() {} };
    mode.view.setSource(fresh);
    const surface = mode.view.element;
    Object.defineProperty(surface, 'clientWidth', { configurable: true, value: 400 });
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 300 });
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 });
    surface.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 200, clientY: 150, bubbles: true }));
    assert.deepEqual(fresh.input.log[0], ['pointer', 0.5, 0.5, 'down'], 'the new stream got the press');
    assert.equal(input.log.length, 0, 'the old one got nothing');
    surface.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    assert.deepEqual(fresh.input.log.at(-1), ['key', 'a', true]);
  } finally {
    window.happyDOM.abort();
  }
});
