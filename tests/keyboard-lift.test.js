import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { installKeyboardLift } from '../src/app/runtime/features/keyboard-lift.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';

test('the trial moves the chat and the box itself: by a guess at once, by what the phone tells later, and back as the box is left', () => {
  const window = new Window({ url: 'https://example.test/', settings: { navigator: { userAgent: IPHONE } } });
  const listeners = {};
  window.visualViewport = { height: 700, offsetTop: 0, addEventListener: (name, fn) => { listeners[name] = fn; }, removeEventListener: () => {} };
  window.innerHeight = 700;
  window.requestAnimationFrame = (fn) => { fn(); return 1; };
  const document = window.document;
  document.body.innerHTML = '<div id="chat-container"><div id="message-list"><p></p></div></div><div id="input-bar-container"><div id="message-input" contenteditable="true" tabindex="0"></div></div>';
  const focus = window.HTMLElement.prototype.focus;
  const dispose = installKeyboardLift(window, document);
  assert.ok(document.documentElement.hasAttribute('data-kb-lift'));
  const box = document.getElementById('message-input');
  const bar = document.getElementById('input-bar-container');
  box.focus();
  assert.equal(document.activeElement, box);
  assert.equal(box.style.transform, 'translateY(-2000px)', 'away until the keyboard is up');
  assert.equal(bar.style.translate, '0px -336px', 'the share of the page a keyboard is taken to cover');
  window.visualViewport.height = 400;
  listeners.resize();
  assert.equal(bar.style.translate, '0px -300px', 'what the phone tells');
  assert.equal(box.style.transform, '', 'and it is back');
  box.blur();
  assert.equal(bar.style.translate, '0px 0px');
  window.visualViewport.height = 700;
  box.focus();
  assert.equal(bar.style.translate, '0px -300px', 'what it was the last time');
  dispose();
  assert.equal(window.HTMLElement.prototype.focus, focus);
  assert.equal(document.documentElement.hasAttribute('data-kb-lift'), false);
});
