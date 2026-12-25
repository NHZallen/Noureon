import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';
import { removeLastComposerIndicatorOnDelete } from '../src/app/runtime/features/composer-indicator-keyboard.js';
import {
  initializeComposerRichEditor,
  syncComposerInlineModeTokens
} from '../src/app/runtime/features/composer-rich-editor.js';
import { readSource } from './helpers/source-guards.js';

function createFixture(value = '') {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = `
    <textarea id="message-input"></textarea>
    <div id="input-indicator-container">
      <div class="input-indicator-item"><button id="close-first" type="button">first</button></div>
      <div class="input-indicator-item"><button id="close-last" type="button">last</button></div>
    </div>
  `;
  const messageInput = document.getElementById('message-input');
  messageInput.value = value;
  return {
    window,
    messageInput,
    inputIndicatorContainer: document.getElementById('input-indicator-container')
  };
}

test('Backspace removes the last active function when the composer is empty', () => {
  const fixture = createFixture();
  let firstClicks = 0;
  let lastClicks = 0;
  fixture.window.document.getElementById('close-first').addEventListener('click', () => { firstClicks += 1; });
  fixture.window.document.getElementById('close-last').addEventListener('click', () => { lastClicks += 1; });
  const event = new fixture.window.KeyboardEvent('keydown', { key: 'Backspace', cancelable: true });

  const removed = removeLastComposerIndicatorOnDelete({
    event,
    messageInput: fixture.messageInput,
    inputIndicatorContainer: fixture.inputIndicatorContainer
  });

  assert.equal(removed, true);
  assert.equal(event.defaultPrevented, true);
  assert.equal(firstClicks, 0);
  assert.equal(lastClicks, 1);
  fixture.window.close();
});

test('Delete also removes a function, while typing and modified shortcuts remain untouched', () => {
  const fixture = createFixture();
  let clicks = 0;
  fixture.window.document.getElementById('close-last').addEventListener('click', () => { clicks += 1; });

  const deleteEvent = new fixture.window.KeyboardEvent('keydown', { key: 'Delete', cancelable: true });
  assert.equal(removeLastComposerIndicatorOnDelete({
    event: deleteEvent,
    messageInput: fixture.messageInput,
    inputIndicatorContainer: fixture.inputIndicatorContainer
  }), true);

  fixture.messageInput.value = 'draft';
  const backspaceEvent = new fixture.window.KeyboardEvent('keydown', { key: 'Backspace', cancelable: true });
  assert.equal(removeLastComposerIndicatorOnDelete({
    event: backspaceEvent,
    messageInput: fixture.messageInput,
    inputIndicatorContainer: fixture.inputIndicatorContainer
  }), false);

  fixture.messageInput.value = '';
  const modifiedEvent = new fixture.window.KeyboardEvent('keydown', { key: 'Backspace', ctrlKey: true, cancelable: true });
  assert.equal(removeLastComposerIndicatorOnDelete({
    event: modifiedEvent,
    messageInput: fixture.messageInput,
    inputIndicatorContainer: fixture.inputIndicatorContainer
  }), false);

  assert.equal(clicks, 1);
  assert.equal(backspaceEvent.defaultPrevented, false);
  assert.equal(modifiedEvent.defaultPrevented, false);
  fixture.window.close();
});

test('the composer keydown binding removes an indicator before handling Enter submission', () => {
  const source = readSource('src/app/runtime/features/composer-input-bindings.js');
  const keydownStart = source.indexOf("ALL_ELEMENTS.messageInput.addEventListener('keydown'");
  const keydownBody = source.slice(keydownStart, source.indexOf("ALL_ELEMENTS.messageInput.addEventListener('focus'", keydownStart));

  assert.notEqual(keydownStart, -1);
  assert.match(source, /import\s*\{\s*removeLastComposerIndicatorOnDelete\s*\}\s*from\s*['"]\.\/composer-indicator-keyboard\.js['"]/);
  assert.match(keydownBody, /removeLastComposerIndicatorOnDelete\(\{[\s\S]*inputIndicatorContainer:\s*ALL_ELEMENTS\.inputIndicatorContainer[\s\S]*if\s*\(removedIndicator\)\s*return;[\s\S]*e\.key\s*===\s*'Enter'/);
});

function createRichEditorFixture(text = '前文 後文') {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = `
    <div id="message-input" data-composer-editor contenteditable="true">${text}</div>
    <div id="input-indicator-container">
      <div id="search-indicator" class="input-indicator-item">
        <span class="input-indicator-content"><svg></svg><span>網頁搜尋</span></span>
        <button id="close-search-btn-input" type="button">close</button>
      </div>
    </div>`;
  const editor = document.getElementById('message-input');
  const inputIndicatorContainer = document.getElementById('input-indicator-container');
  initializeComposerRichEditor({ editor, document });
  return { window, document, editor, inputIndicatorContainer };
}

test('desktop function tokens insert at the current caret and remain copyable display text', () => {
  const fixture = createRichEditorFixture();
  const range = fixture.document.createRange();
  range.setStart(fixture.editor.firstChild, 2);
  range.collapse(true);
  const selection = fixture.document.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  syncComposerInlineModeTokens({
    editor: fixture.editor,
    inputIndicatorContainer: fixture.inputIndicatorContainer,
    activeIndicatorIds: ['search-indicator'],
    desktop: true,
    document: fixture.document
  });

  const token = fixture.editor.querySelector('.composer-inline-mode-token');
  assert.equal(token?.dataset.indicatorId, 'search-indicator');
  assert.equal(token?.textContent.trim(), '網頁搜尋');
  assert.equal(fixture.editor.value, '前文 後文');
  assert.equal(fixture.editor.displayValue, '前文🌐 網頁搜尋 後文');
  assert.equal(fixture.editor.textContent, '前文網頁搜尋 後文');
  fixture.window.close();
});

test('Backspace removes the managed space before removing its inline function token', () => {
  const fixture = createRichEditorFixture('內容');
  syncComposerInlineModeTokens({
    editor: fixture.editor,
    inputIndicatorContainer: fixture.inputIndicatorContainer,
    activeIndicatorIds: ['search-indicator'],
    desktop: true,
    document: fixture.document
  });
  let closeClicks = 0;
  fixture.document.getElementById('close-search-btn-input').addEventListener('click', () => { closeClicks += 1; });

  const separator = fixture.editor.querySelector('.composer-inline-mode-separator');
  const range = fixture.document.createRange();
  range.setStartAfter(separator);
  range.collapse(true);
  const selection = fixture.document.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);

  const firstBackspace = new fixture.window.KeyboardEvent('keydown', { key: 'Backspace', cancelable: true });
  assert.equal(removeLastComposerIndicatorOnDelete({
    event: firstBackspace,
    messageInput: fixture.editor,
    inputIndicatorContainer: fixture.inputIndicatorContainer
  }), true);
  assert.equal(fixture.editor.querySelector('.composer-inline-mode-separator'), null);
  assert.ok(fixture.editor.querySelector('.composer-inline-mode-token'));
  assert.equal(closeClicks, 0);

  const secondBackspace = new fixture.window.KeyboardEvent('keydown', { key: 'Backspace', cancelable: true });
  assert.equal(removeLastComposerIndicatorOnDelete({
    event: secondBackspace,
    messageInput: fixture.editor,
    inputIndicatorContainer: fixture.inputIndicatorContainer
  }), true);
  assert.equal(fixture.editor.querySelector('.composer-inline-mode-token'), null);
  assert.equal(closeClicks, 1);
  fixture.window.close();
});

test('display value includes search and learning modes but omits model council', () => {
  const fixture = createRichEditorFixture('內容');
  fixture.inputIndicatorContainer.insertAdjacentHTML('beforeend', `
    <div id="learning-mode-indicator" class="input-indicator-item"><span class="input-indicator-content">學習</span></div>
    <div id="model-council-indicator" class="input-indicator-item"><span class="input-indicator-content">理事會</span></div>`);
  syncComposerInlineModeTokens({
    editor: fixture.editor,
    inputIndicatorContainer: fixture.inputIndicatorContainer,
    activeIndicatorIds: ['search-indicator', 'learning-mode-indicator', 'model-council-indicator'],
    desktop: true,
    document: fixture.document
  });

  assert.match(fixture.editor.displayValue, /🌐 網頁搜尋/);
  assert.match(fixture.editor.displayValue, /📖 學習/);
  assert.doesNotMatch(fixture.editor.displayValue, /理事會/);
  fixture.window.close();
});

test('a function can be inserted immediately after the previous message clears', () => {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = `
    <div id="message-input" data-composer-editor contenteditable="true">已送出的內容</div>
    <div id="input-indicator-container"></div>`;
  const editor = document.getElementById('message-input');
  const inputIndicatorContainer = document.getElementById('input-indicator-container');

  initializeComposerRichEditor({ editor, inputIndicatorContainer, document });
  editor.value = '';
  inputIndicatorContainer.innerHTML = `
    <div id="search-indicator" class="input-indicator-item">
      <span class="input-indicator-content"><img alt=""><span>網頁搜尋</span></span>
      <button id="close-search-btn-input" type="button">close</button>
    </div>`;
  editor.syncInlineModeTokens();

  assert.equal(editor.value.trim(), '');
  assert.equal(editor.querySelector('.composer-inline-mode-token')?.dataset.indicatorId, 'search-indicator');
  // (After it the character without width that the caret stands in: composer-caret-place.js.)
  assert.equal(editor.textContent.trim().replace(/ \u200b$/, ''), '網頁搜尋');
  window.close();
});

test('the caret has a place after a tag, which is part of no text and goes with the tag', () => {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = `<form id="chat-form"><div id="message-input" data-composer-editor contenteditable="false" aria-disabled="true" data-placeholder="Ask"></div></form><div id="input-indicator-container"></div>`;
  const editor = document.getElementById('message-input');
  const form = document.getElementById('chat-form');
  const inputIndicatorContainer = document.getElementById('input-indicator-container');
  initializeComposerRichEditor({ editor, inputIndicatorContainer, document });
  assert.deepEqual([form.querySelector('.composer-ask').textContent, form.hasAttribute('data-asks')], ['Ask', false], 'a box that is shut keeps its words');
  editor.disabled = false;
  assert.equal(form.hasAttribute('data-asks'), true);
  inputIndicatorContainer.innerHTML = '<div id="search-indicator" class="input-indicator-item"><span class="input-indicator-content"><span>Search</span></span><button id="close-search-btn-input" type="button">close</button></div>';
  editor.syncInlineModeTokens();
  const last = () => editor.lastChild;
  assert.equal(last().nodeType, 3, 'WebKit draws no caret after what cannot be edited');
  assert.equal(last().data, '\u200b');
  assert.deepEqual([editor.value, editor.displayValue], [' ', '🌐 Search ']);
  last().data = '\u200bwords';
  assert.equal(editor.value, ' words');
  editor.value = '';
  assert.equal(last().data, '\u200b', 'also after a message was sent');

  // The first press takes the space after the tag (one press too many does not take the function), the next one the tag, and the box is empty again.
  window.matchMedia = (query) => ({ matches: query.includes('coarse'), addEventListener() {}, removeEventListener() {} });
  document.getElementById('close-search-btn-input').addEventListener('click', () => document.getElementById('search-indicator').remove());
  const selection = document.getSelection();
  const range = document.createRange();
  range.setStart(last(), 1);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
  const press = () => removeLastComposerIndicatorOnDelete({ event: new window.KeyboardEvent('keydown', { key: 'Backspace', cancelable: true }), messageInput: editor, inputIndicatorContainer });
  assert.equal(press(), true);
  assert.deepEqual([...editor.childNodes].map((node) => (node.nodeType === 3 ? node.data : node.className)), ['composer-inline-mode-token', '\u200b']);
  assert.ok(document.getElementById('search-indicator'), 'the function is still on');
  // (Said by a keyboard that does not name its keys.)
  const before = Object.assign(new window.Event('beforeinput', { bubbles: true, cancelable: true }), { inputType: 'deleteContentBackward' });
  editor.dispatchEvent(before);
  assert.equal(before.defaultPrevented, true);
  assert.equal(document.getElementById('search-indicator'), null);
  assert.equal(editor.childNodes.length, 0);
  assert.equal(editor.value, '');
  window.close();
});

test('a tag that the phone deletes by itself switches its function off, once, and a tag put into a text leaves no empty pieces', () => {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = `<div id="message-input" data-composer-editor contenteditable="true">@</div><div id="input-indicator-container">
    <div id="cli-indicator-office" class="input-indicator-item"><span class="input-indicator-content">Office</span><button id="close-cli-btn-input-office" type="button">close</button></div></div>`;
  const editor = document.getElementById('message-input');
  const inputIndicatorContainer = document.getElementById('input-indicator-container');
  let closed = 0;
  document.getElementById('close-cli-btn-input-office').addEventListener('click', () => { closed += 1; });
  // (The "@" is taken out of its text node and the caret stays in it, as the lists of tools and skills do.)
  const range = document.createRange();
  range.setStart(editor.firstChild, 0);
  range.setEnd(editor.firstChild, 1);
  range.deleteContents();
  document.getSelection().removeAllRanges();
  document.getSelection().addRange(range);
  initializeComposerRichEditor({ editor, inputIndicatorContainer, document });
  assert.deepEqual([...editor.childNodes].map((node) => (node.nodeType === 3 ? node.data : node.className)), ['composer-inline-mode-token', 'composer-inline-mode-separator', '\u200b']);

  const typed = () => editor.dispatchEvent(Object.assign(new window.Event('input', { bubbles: true }), { inputType: 'deleteContentBackward' }));
  typed();
  assert.equal(closed, 0, 'the tag is still there');
  editor.querySelector('.composer-inline-mode-token').remove();
  typed();
  typed();
  assert.equal(closed, 1);
  window.close();
});

test('on a phone, tags put in while the box is not typed in stand one after the other, and the caret comes after them', () => {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  window.matchMedia = (query) => ({ matches: query.includes('coarse'), addEventListener() {}, removeEventListener() {} });
  const chip = (id, label) => `<div id="${id}" class="input-indicator-item"><span class="input-indicator-content">${label}</span><button id="close-${id}" type="button">close</button></div>`;
  document.body.innerHTML = '<div id="message-input" data-composer-editor contenteditable="true" tabindex="0"></div><div id="input-indicator-container"></div>';
  const editor = document.getElementById('message-input');
  const inputIndicatorContainer = document.getElementById('input-indicator-container');
  initializeComposerRichEditor({ editor, inputIndicatorContainer, document });
  // (The selection of the page stays at the start of the box after the keyboard has gone.)
  editor.focus();
  const start = document.createRange();
  start.setStart(editor, 0);
  document.getSelection().removeAllRanges();
  document.getSelection().addRange(start);
  editor.blur();
  inputIndicatorContainer.innerHTML = chip('search-indicator', 'Search');
  editor.syncInlineModeTokens();
  inputIndicatorContainer.insertAdjacentHTML('beforeend', chip('model-council-indicator', 'Council'));
  editor.syncInlineModeTokens();
  assert.deepEqual([...editor.querySelectorAll('.composer-inline-mode-token')].map((token) => token.dataset.indicatorId), ['search-indicator', 'model-council-indicator']);
  const kept = editor.__composerSavedRange;
  assert.equal(kept.startContainer === editor.lastChild || (kept.startContainer === editor && kept.startOffset === editor.childNodes.length), true, 'what is typed next comes after the tags');
  window.close();
});
