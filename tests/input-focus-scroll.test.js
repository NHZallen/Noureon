import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { bindComposerInput } from '../src/app/runtime/features/composer-input-bindings.js';

/** The message box is focused in a browser that tells what is seen of the page (`told`), or in one that does not. What was moved, and how. */
const focused = (told) => {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = '<div id="input-bar-container"><div class="input-wrapper"><textarea id="box"></textarea><button id="send"></button></div></div>';
  const moves = [];
  const listeners = [];
  window.visualViewport = told ? { height: 400, offsetTop: 0, addEventListener: (name) => listeners.push(name) } : undefined;
  window.scrollTo = () => moves.push('page');
  document.getElementById('input-bar-container').scrollIntoView = ({ block }) => moves.push(`box to the ${block}`);
  const timers = [];
  bindComposerInput({
    window, document, elements: { messageInput: document.getElementById('box'), submitButton: document.getElementById('send') },
    setSendConfirmed() {}, updateInputState() {}, adjustTextareaHeight() {}, submitChatForm() {}, getActiveConversation: () => null, getAbortController: () => null,
    scheduleTimeout: (run) => timers.push(run)
  });
  document.getElementById('box').dispatchEvent(new window.Event('focus'));
  timers.forEach((run) => run());
  document.getElementById('box').dispatchEvent(new window.Event('blur')); // (it looks at its height a few times a second until then)
  return { moves, listeners };
};

test('the message box does not move the page for the keyboard where the lock of the viewport does it (two of them pulled at the page and it jumped)', () => {
  assert.deepEqual(focused(true), { moves: [], listeners: [] });
});

test('a browser that does not tell what is seen gets the box brought into view', () => {
  assert.deepEqual(focused(false).moves, ['box to the end']);
});
