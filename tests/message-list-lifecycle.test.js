import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createDom } from './behaviours/helpers/create-dom.js';
import { createMessageListLifecycle } from '../src/app/runtime/messages/message-list-lifecycle.js';
import { expectArrival } from '../src/app/runtime/messages/arriving-messages.js';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);
const readSource = (path) => readFileSync(projectFile(path), 'utf8');

const createFixture = (overrides = {}) => {
  const dom = createDom(`
    <h1 id="title"></h1>
    <div id="models"></div>
    <div id="messages"></div>
    <div id="chat"></div>
  `);
  const conversation = {
    title: 'Untitled',
    messages: [],
    isTemporary: true,
    isRenamed: false,
    archived: false
  };
  const calls = [];
  const lifecycle = createMessageListLifecycle({
    document: dom.document,
    elements: {
      headerTitle: dom.document.querySelector('#title'),
      modelSwitcherContainer: dom.document.querySelector('#models'),
      messageList: dom.document.querySelector('#messages'),
      chatContainer: dom.document.querySelector('#chat')
    },
    getActiveConversation: () => conversation,
    getUiLanguage: () => 'en',
    getAutoNaming: () => true,
    getCurrentUserName: () => 'Astra',
    getText: (key) => ({
      newChat: 'New chat',
      howCanIHelp: 'How can I help?',
      copyContent: 'Copy'
    }[key]),
    buildMessageRenderView: ({ message }) => ({
      messageClassName: message.role === 'user' ? 'user-message' : 'model-message',
      messageHTML: `<div class="message-content">${message.parts[0]?.text || ''}</div>`,
      previewMediaParts: []
    }),
    buildMediaAttachmentView: () => ({ html: '', previewMediaParts: [] }),
    renderUserText: (text) => text,
    renderMarkdownWithFormulas: (text) => text,
    bindMediaPreviewButtons: () => calls.push('bindMedia'),
    saveAppData: async () => calls.push('save'),
    renderModelSwitcher: () => calls.push('modelSwitcher'),
    renderInputIndicators: () => calls.push('inputIndicators'),
    renderCouncilControls: () => calls.push('councilControls'),
    setupMessageIntersectionObserver: () => calls.push('observer'),
    updateInputState: () => calls.push('inputState'),
    scheduleFrame: (callback) => callback(),
    isAutoScrolling: () => false,
    ...overrides
  });
  return { ...dom, conversation, calls, lifecycle };
};

test('addMessageToUI persists, auto-names, renders, and appends a user message in order', async () => {
  const fixture = createFixture();
  try {
    const message = { role: 'user', parts: [{ text: 'A useful title beyond thirty characters' }] };

    const element = fixture.lifecycle.addMessageToUI(message, 0, true, false);
    await Promise.resolve();

    assert.deepEqual(fixture.conversation.messages, [message]);
    assert.equal(fixture.conversation.title, 'A useful title beyond thirty c');
    assert.equal(fixture.document.querySelector('#title').textContent, 'A useful title beyond thirty c');
    assert.equal(element.dataset.messageIndex, '0');
    assert.equal(element.className, 'user-message');
    assert.equal(fixture.document.querySelector('#messages').lastElementChild, element);
    assert.deepEqual(fixture.calls, ['save', 'bindMedia']);
  } finally {
    fixture.cleanup();
  }
});

test('addMessageToUI skips persistence and scrolls only when auto-scrolling is active', () => {
  const scrollCalls = [];
  const fixture = createFixture({
    isAutoScrolling: () => true
  });
  try {
    Object.defineProperty(fixture.document.querySelector('#chat'), 'scrollHeight', { value: 450 });
    fixture.document.querySelector('#chat').scrollTo = (options) => scrollCalls.push(options);
    const message = { role: 'model', parts: [{ text: 'Answer' }] };

    fixture.lifecycle.addMessageToUI(message, 4, false, true);

    assert.deepEqual(fixture.conversation.messages, []);
    assert.deepEqual(scrollCalls, [{ top: 450, behavior: 'smooth' }]);
  } finally {
    fixture.cleanup();
  }
});

test('a pending response keeps its live element when switching away and back', () => {
  const original = {
    id: 'original', title: 'Original', archived: false,
    messages: [{ role: 'user', parts: [{ text: 'Question' }] }]
  };
  const other = { id: 'other', title: 'Other', archived: false, messages: [] };
  let active = original;
  const fixture = createFixture({ getActiveConversation: () => active });
  try {
    fixture.lifecycle.renderChat();
    const loading = fixture.lifecycle.addMessageToUI(
      { role: 'model', parts: [{ text: 'Thinking…' }] }, 1, false, false,
      { conversation: original }
    );
    original.__astraPendingResponse = { loadingMessageDiv: loading };

    active = other;
    fixture.lifecycle.renderChat();
    assert.equal(loading.isConnected, false);
    assert.equal(fixture.document.querySelector('#messages').textContent.includes('Thinking…'), false);

    active = original;
    fixture.lifecycle.renderChat();
    assert.equal(fixture.document.querySelector('#messages').lastElementChild, loading);
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true);
    loading.querySelector('.message-content').textContent = 'Streaming answer';
    assert.match(fixture.document.querySelector('#messages').textContent, /Streaming answer/);

    original.messages.push({ role: 'model', parts: [{ text: 'Finished answer' }] });
    fixture.lifecycle.renderChat();
    assert.equal(loading.isConnected, false);
    assert.match(fixture.document.querySelector('#messages').textContent, /Finished answer/);
  } finally {
    fixture.cleanup();
  }
});

test('tracks whether the rendered message list still matches the active conversation', () => {
  const fixture = createFixture();
  try {
    const message = { role: 'model', parts: [{ text: 'Answer' }] };
    fixture.conversation.messages.push(message);
    const element = fixture.lifecycle.addMessageToUI(message, 0, false, false);

    assert.ok(element.dataset.messageSignature);
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true);

    // Cloud sync may materialize storage-only fields without changing the visible message.
    message.id = 'storage-id';
    message.status = 'complete';
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true);

    fixture.conversation.messages[0] = {
      ...message,
      parts: [{ text: 'Updated elsewhere' }]
    };
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), false);

    fixture.lifecycle.markMessageElementAsCurrent(fixture.conversation.messages[0], 0, element);
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat renders greeting, populated messages, and no-conversation boundaries', () => {
  const fixture = createFixture();
  try {
    fixture.lifecycle.renderChat();
    assert.match(fixture.document.querySelector('#messages').innerHTML, /Astra, How can I help\?/);
    assert.equal(
      fixture.document.querySelector('#messages').classList.contains('chat-view-transition'),
      true
    );

    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Existing' }] });
    fixture.lifecycle.renderChat({ animate: true, reason: 'conversation-switch' });
    assert.equal(fixture.document.querySelectorAll('#messages .model-message').length, 1);
    assert.equal(
      fixture.document.querySelector('#messages').classList.contains('chat-view-transition'),
      true
    );
    assert.deepEqual(
      fixture.calls.filter((call) => ['modelSwitcher', 'inputIndicators', 'councilControls', 'observer', 'inputState'].includes(call)),
      [
        'modelSwitcher', 'inputIndicators', 'councilControls', 'observer', 'inputState',
        'modelSwitcher', 'inputIndicators', 'councilControls', 'observer', 'inputState'
      ]
    );
  } finally {
    fixture.cleanup();
  }

  const emptyFixture = createFixture({ getActiveConversation: () => null });
  try {
    emptyFixture.lifecycle.renderChat();
    assert.equal(emptyFixture.document.querySelector('#messages').innerHTML, '');
    assert.equal(emptyFixture.document.querySelector('#title').textContent, 'New chat');
    assert.deepEqual(emptyFixture.calls, ['inputIndicators', 'councilControls']);
  } finally {
    emptyFixture.cleanup();
  }
});

test('history reference buttons open only available source conversations', () => {
  const opened = [];
  const sourceId = '11111111-1111-4111-8111-111111111111';
  const fixture = createFixture({
    getHistorySourceViews: () => [{ id: sourceId, available: true }, { available: false }],
    openHistorySourceConversation: (id) => opened.push(id),
    buildMessageRenderView: () => ({
      messageClassName: 'model-message',
      messageHTML: '<button data-history-source-index="0"></button><button data-history-source-index="1"></button>',
      previewMediaParts: []
    })
  });
  try {
    const element = fixture.lifecycle.addMessageToUI({ role: 'model', parts: [{ text: 'Answer' }] }, 0, false, false);
    element.querySelector('[data-history-source-index="0"]').click();
    element.querySelector('[data-history-source-index="1"]').click();

    assert.deepEqual(opened, [sourceId]);
  } finally {
    fixture.cleanup();
  }
});

test('history source disclosure augments a streamed message without replacing its DOM node', () => {
  const opened = [];
  const sourceId = '11111111-1111-4111-8111-111111111111';
  const fixture = createFixture({
    getHistorySourceViews: () => [{ id: sourceId, available: true }],
    openHistorySourceConversation: (id) => opened.push(id),
    buildMessageRenderView: ({ message, historySources = [] }) => ({
      messageClassName: 'model-message',
      messageHTML: `<div class="message-stack"><div class="message-content">${message.parts[0]?.text || ''}</div>${historySources.length ? '<details class="history-source-references"><button data-history-source-index="0"></button></details>' : ''}</div>`,
      previewMediaParts: []
    })
  });
  try {
    const loadingMessage = { role: 'model', parts: [{ text: '...' }] };
    fixture.conversation.messages.push(loadingMessage);
    const messageElement = fixture.lifecycle.addMessageToUI(loadingMessage, 0, false, false);
    const finalMessage = {
      role: 'model',
      parts: [{ text: 'The final answer' }],
      metadata: { historySourceConversationIds: [sourceId] }
    };
    fixture.conversation.messages[0] = finalMessage;
    messageElement.querySelector('.message-content').textContent = 'The final answer';

    const result = fixture.lifecycle.refreshMessageHistorySources(messageElement, finalMessage);

    assert.equal(result, messageElement);
    assert.equal(fixture.document.querySelector('#messages').firstElementChild, messageElement);
    assert.equal(messageElement.querySelector('.message-content').textContent, 'The final answer');
    messageElement.querySelector('[data-history-source-index="0"]').click();
    assert.deepEqual(opened, [sourceId]);
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat can update controls without rebuilding or restyling the message list', () => {
  const fixture = createFixture();
  try {
    const messageList = fixture.document.querySelector('#messages');
    const chatContainer = fixture.document.querySelector('#chat');
    const scrollCalls = [];
    messageList.innerHTML = '<article data-existing-message>Keep this node</article>';
    messageList.classList.add('chat-view-transition');
    const existingMessage = messageList.firstElementChild;
    chatContainer.scrollTop = 275;
    chatContainer.scrollTo = (options) => scrollCalls.push(options);
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Replacement' }] });

    fixture.lifecycle.renderChat({
      renderMessages: false,
      scrollMode: 'bottom',
      reason: 'cloud-config-changed'
    });

    assert.equal(messageList.firstElementChild, existingMessage);
    assert.equal(messageList.textContent, 'Keep this node');
    assert.equal(messageList.classList.contains('chat-view-transition'), true);
    assert.equal(chatContainer.scrollTop, 275);
    assert.deepEqual(scrollCalls, []);
    assert.deepEqual(fixture.calls, [
      'modelSwitcher',
      'inputIndicators',
      'councilControls',
      'inputState'
    ]);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat scrollMode bottom waits for the render frame before showing the newest message', () => {
  const scheduledFrames = [];
  const scrollCalls = [];
  const fixture = createFixture({
    scheduleFrame: (callback) => scheduledFrames.push(callback)
  });
  try {
    const chatContainer = fixture.document.querySelector('#chat');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Newest' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: { configurable: true, value: 900 },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTop = 0;
    chatContainer.scrollTo = (options) => {
      scrollCalls.push(options);
      chatContainer.scrollTop = options.top;
    };

    fixture.lifecycle.renderChat({
      animate: true,
      scrollMode: 'bottom',
      reason: 'conversation-switch'
    });

    assert.equal(chatContainer.scrollTop, 0);
    assert.deepEqual(scrollCalls, []);
    assert.equal(scheduledFrames.length, 1);

    scheduledFrames.shift()();

    assert.equal(chatContainer.scrollTop, 900);
    assert.deepEqual(scrollCalls, []);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat ignores a stale bottom frame after a rapid conversation switch', () => {
  const scheduledFrames = [];
  const scrollCalls = [];
  let scrollHeight = 700;
  let activeConversation = {
    title: 'First',
    messages: [{ role: 'model', parts: [{ text: 'First answer' }] }],
    archived: false
  };
  const fixture = createFixture({
    getActiveConversation: () => activeConversation,
    scheduleFrame: (callback) => scheduledFrames.push(callback)
  });
  try {
    const chatContainer = fixture.document.querySelector('#chat');
    Object.defineProperty(chatContainer, 'scrollHeight', {
      configurable: true,
      get: () => scrollHeight
    });
    chatContainer.scrollTo = (options) => {
      scrollCalls.push(options);
      chatContainer.scrollTop = options.top;
    };

    fixture.lifecycle.renderChat({ scrollMode: 'bottom', reason: 'conversation-switch' });
    activeConversation = {
      title: 'Second',
      messages: [{ role: 'model', parts: [{ text: 'Second answer' }] }],
      archived: false
    };
    scrollHeight = 1100;
    fixture.lifecycle.renderChat({ scrollMode: 'bottom', reason: 'conversation-switch' });

    assert.equal(scheduledFrames.length, 2);
    scheduledFrames.shift()();
    assert.deepEqual(scrollCalls, []);

    scheduledFrames.shift()();
    assert.equal(chatContainer.scrollTop, 1100);
    assert.deepEqual(scrollCalls, []);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat scrollMode preserve restores a reader position after the render frame', () => {
  let chatContainer;
  const scheduledFrames = [];
  const fixture = createFixture({
    scheduleFrame: (callback) => scheduledFrames.push(callback),
    buildMessageRenderView: ({ message }) => {
      chatContainer.scrollTop = 0;
      return {
        messageClassName: 'model-message',
        messageHTML: `<div class="message-content">${message.parts[0]?.text || ''}</div>`,
        previewMediaParts: []
      };
    }
  });
  try {
    chatContainer = fixture.document.querySelector('#chat');
    const messageList = fixture.document.querySelector('#messages');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Existing' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTop = 250;
    messageList.classList.add('chat-view-transition');

    fixture.lifecycle.renderChat({
      animate: false,
      scrollMode: 'preserve',
      reason: 'cloud-current-conversation-changed'
    });

    assert.equal(messageList.classList.contains('chat-view-transition'), false);
    assert.equal(chatContainer.scrollTop, 0);
    assert.equal(scheduledFrames.length, 1);

    scheduledFrames.shift()();

    assert.equal(chatContainer.scrollTop, 250);
  } finally {
    fixture.cleanup();
  }
});

test('a long chat that is drawn again where it stood (the cloud brought a change) draws what was drawn, and what is new', () => {
  const fixture = createFixture();
  try {
    const chat = fixture.document.querySelector('#chat');
    const list = fixture.document.querySelector('#messages');
    const drawn = () => [...list.children].filter((item) => item.querySelector('.message-content')).map((item) => Number(item.dataset.messageIndex));
    Object.defineProperty(list, 'offsetHeight', { configurable: true, get: () => drawn().length * 200 });
    Object.defineProperties(chat, { clientHeight: { configurable: true, value: 500 }, scrollHeight: { configurable: true, value: 5000 } });
    const message = (id) => ({ id, role: 'model', parts: [{ text: id }] });
    fixture.conversation.id = 'long';
    fixture.conversation.messages = Array.from({ length: 20 }, (_, index) => message(`m${index}`));
    fixture.lifecycle.renderChat({ animate: false, scrollMode: 'bottom' });
    assert.deepEqual(drawn(), [16, 17, 18, 19]);

    chat.scrollTop = 1000;
    // (The objects of the messages are new ones: they are known by their ids.)
    fixture.conversation.messages = [...Array.from({ length: 20 }, (_, index) => message(`m${index}`)), message('m20')];
    fixture.lifecycle.renderChat({ animate: false, scrollMode: 'preserve' });
    assert.deepEqual(drawn(), [16, 17, 18, 19, 20]);
    assert.equal(list.children.length, 21);
    assert.ok([...list.children].slice(0, 16).every((item) => item.hidden));
    assert.equal(chat.scrollTop, 1000);

    // Another chat has nothing of it.
    fixture.conversation.id = 'other';
    fixture.lifecycle.renderChat({ animate: false, scrollMode: 'preserve' });
    assert.equal(drawn().length, 21);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat scrollMode preserve keeps a near-bottom reader pinned after refresh', () => {
  let rebuilt = false;
  let chatContainer;
  const fixture = createFixture({
    buildMessageRenderView: ({ message }) => {
      rebuilt = true;
      chatContainer.scrollTop = 0;
      return {
        messageClassName: 'model-message',
        messageHTML: `<div class="message-content">${message.parts[0]?.text || ''}</div>`,
        previewMediaParts: []
      };
    }
  });
  try {
    chatContainer = fixture.document.querySelector('#chat');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Existing' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: {
        configurable: true,
        get: () => (rebuilt ? 1200 : 1000)
      },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTop = 590;
    chatContainer.scrollTo = (options) => {
      chatContainer.scrollTop = options.top;
    };

    fixture.lifecycle.renderChat({
      animate: false,
      scrollMode: 'preserve',
      reason: 'cloud-current-conversation-changed'
    });

    assert.equal(chatContainer.scrollTop, 1200);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat scrollMode none leaves the existing scroll position untouched', () => {
  const scrollCalls = [];
  const fixture = createFixture();
  try {
    const chatContainer = fixture.document.querySelector('#chat');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Existing' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTop = 325;
    chatContainer.scrollTo = (options) => scrollCalls.push(options);

    fixture.lifecycle.renderChat({
      scrollMode: 'none',
      reason: 'controls-refresh'
    });

    assert.equal(chatContainer.scrollTop, 325);
    assert.deepEqual(scrollCalls, []);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat keeps bottom anchoring while delayed media changes the conversation height', () => {
  const scheduledFrames = [];
  const scrollCalls = [];
  let scrollHeight = 700;
  const fixture = createFixture({
    scheduleFrame: (callback) => scheduledFrames.push(callback),
    buildMessageRenderView: () => ({
      messageClassName: 'model-message',
      messageHTML: '<div class="message-content"><img src="delayed.png" alt="Delayed"><video src="delayed.mp4"></video></div>',
      previewMediaParts: []
    })
  });
  try {
    const chatContainer = fixture.document.querySelector('#chat');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Image' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: { configurable: true, get: () => scrollHeight },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTo = (options) => {
      scrollCalls.push(options);
      chatContainer.scrollTop = options.top;
    };

    fixture.lifecycle.renderChat({ scrollMode: 'bottom', reason: 'conversation-switch' });
    const image = fixture.document.querySelector('#messages img');
    const video = fixture.document.querySelector('#messages video');
    Object.defineProperty(image, 'complete', { configurable: true, value: false });
    Object.defineProperty(video, 'readyState', { configurable: true, value: 0 });

    scheduledFrames.shift()();
    assert.equal(chatContainer.scrollTop, 700);

    scrollHeight = 900;
    image.dispatchEvent(new fixture.window.Event('load'));
    assert.equal(chatContainer.scrollTop, 900);

    scrollHeight = 1100;
    video.dispatchEvent(new fixture.window.Event('loadedmetadata'));
    while (scheduledFrames.length > 0) scheduledFrames.shift()();

    assert.equal(chatContainer.scrollTop, 1100);
    assert.deepEqual(scrollCalls, []);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat keeps a near-bottom preserved reader anchored while delayed media loads', () => {
  const scheduledFrames = [];
  const scrollCalls = [];
  let scrollHeight = 700;
  const fixture = createFixture({
    scheduleFrame: (callback) => scheduledFrames.push(callback),
    buildMessageRenderView: () => ({
      messageClassName: 'model-message',
      messageHTML: '<div class="message-content"><img src="delayed.png" alt="Delayed"></div>',
      previewMediaParts: []
    })
  });
  try {
    const chatContainer = fixture.document.querySelector('#chat');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Image' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: { configurable: true, get: () => scrollHeight },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTop = 290;
    chatContainer.scrollTo = (options) => {
      scrollCalls.push(options);
      chatContainer.scrollTop = options.top;
    };

    fixture.lifecycle.renderChat({
      animate: false,
      scrollMode: 'preserve',
      reason: 'cloud-current-conversation-changed'
    });
    const image = fixture.document.querySelector('#messages img');
    Object.defineProperty(image, 'complete', { configurable: true, value: false });

    assert.equal(chatContainer.scrollTop, 290);
    scheduledFrames.shift()();
    assert.equal(chatContainer.scrollTop, 700);

    scrollHeight = 1100;
    image.dispatchEvent(new fixture.window.Event('load'));
    while (scheduledFrames.length > 0) scheduledFrames.shift()();

    assert.equal(chatContainer.scrollTop, 1100);
    assert.deepEqual(scrollCalls, []);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat treats a generated image without src as pending even when complete is true', () => {
  const scheduledFrames = [];
  const scrollCalls = [];
  let scrollHeight = 600;
  const fixture = createFixture({
    scheduleFrame: (callback) => scheduledFrames.push(callback),
    buildMessageRenderView: () => ({
      messageClassName: 'model-message',
      messageHTML: '<div class="message-content"><img data-generated-image-id="asset-1" alt="Generated"></div>',
      previewMediaParts: []
    })
  });
  try {
    const chatContainer = fixture.document.querySelector('#chat');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Generated image' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: { configurable: true, get: () => scrollHeight },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTo = (options) => {
      scrollCalls.push(options);
      chatContainer.scrollTop = options.top;
    };

    fixture.lifecycle.renderChat({ scrollMode: 'bottom', reason: 'conversation-switch' });
    const image = fixture.document.querySelector('#messages img');
    Object.defineProperty(image, 'complete', { configurable: true, value: true });
    assert.equal(image.hasAttribute('src'), false);

    scheduledFrames.shift()();
    assert.equal(chatContainer.scrollTop, 600);

    scrollHeight = 1000;
    image.setAttribute('src', 'blob:generated-image');
    image.dispatchEvent(new fixture.window.Event('load'));
    while (scheduledFrames.length > 0) scheduledFrames.shift()();

    assert.equal(chatContainer.scrollTop, 1000);
    assert.deepEqual(scrollCalls, []);
  } finally {
    fixture.cleanup();
  }
});

test('renderChat cancels delayed-media bottom anchoring after the reader scrolls upward', () => {
  const scheduledFrames = [];
  let scrollHeight = 700;
  const fixture = createFixture({
    scheduleFrame: (callback) => scheduledFrames.push(callback),
    buildMessageRenderView: () => ({
      messageClassName: 'model-message',
      messageHTML: '<div class="message-content"><img src="delayed.png" alt="Delayed"></div>',
      previewMediaParts: []
    })
  });
  try {
    const chatContainer = fixture.document.querySelector('#chat');
    fixture.conversation.messages.push({ role: 'model', parts: [{ text: 'Image' }] });
    Object.defineProperties(chatContainer, {
      scrollHeight: { configurable: true, get: () => scrollHeight },
      clientHeight: { configurable: true, value: 400 }
    });
    chatContainer.scrollTo = (options) => {
      chatContainer.scrollTop = options.top;
    };

    fixture.lifecycle.renderChat({ scrollMode: 'bottom', reason: 'conversation-switch' });
    const image = fixture.document.querySelector('#messages img');
    Object.defineProperty(image, 'complete', { configurable: true, value: false });
    scheduledFrames.shift()();
    assert.equal(chatContainer.scrollTop, 700);

    chatContainer.scrollTop = 100;
    chatContainer.dispatchEvent(new fixture.window.Event('scroll'));
    scrollHeight = 1100;
    image.dispatchEvent(new fixture.window.Event('load'));
    while (scheduledFrames.length > 0) scheduledFrames.shift()();

    assert.equal(chatContainer.scrollTop, 100);
  } finally {
    fixture.cleanup();
  }
});

test('message list lifecycle source avoids provider, storage schema, package, and Vite coupling', () => {
  const source = readSource('src/app/runtime/messages/message-list-lifecycle.js');
  for (const token of [
    'streamApiCall',
    'TextDecoder',
    'indexedDB',
    'localStorage',
    'sessionStorage',
    'package.json',
    'vite.config',
    'virtual:legacy-app-runtime'
  ]) {
    assert.equal(source.includes(token), false, token);
  }
});

const drawn = (fixture, messages) => {
  messages.forEach((message, index) => { fixture.conversation.messages.push(message); fixture.lifecycle.addMessageToUI(message, index, false, false); });
};
const texts = (fixture) => [...fixture.document.querySelectorAll('#messages > *')].map((element) => element.textContent);

test('a message that came after the last one drawn is added below it and nothing else is drawn again; one that was expected is typed in', () => {
  const fixture = createFixture();
  try {
    drawn(fixture, [{ role: 'user', parts: [{ text: 'Make a deck' }] }, { id: 'a1', role: 'model', parts: [{ text: 'Here it is' }] }]);
    const before = [...fixture.document.querySelectorAll('#messages > *')];
    fixture.conversation.messages.push({ id: 'r1', role: 'model', parts: [{ text: 'Found two problems' }] });
    fixture.conversation.messages.push({ id: 'r2', role: 'model', parts: [{ text: 'A second note' }] });
    expectArrival('r1');
    assert.equal(fixture.lifecycle.appendMissingMessages(), true);
    const after = [...fixture.document.querySelectorAll('#messages > *')];
    assert.equal(after.length, 4);
    assert.equal(before.every((element, index) => element === after[index]), true, 'the messages already there are the same elements');
    assert.deepEqual(texts(fixture), ['Make a deck', 'Here it is', 'Found two problems', 'A second note']);
    assert.equal(after[2].classList.contains('is-awaiting-files'), false, 'typed in, and over');
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true);
  } finally {
    fixture.cleanup?.();
  }
});

test('a message that says something else now is drawn again in its place and the others stay; another one in its place, or one less, has the chat drawn again', () => {
  const fixture = createFixture();
  try {
    drawn(fixture, [{ id: 'q1', role: 'user', parts: [{ text: 'Q' }] }, { id: 'a1', role: 'model', parts: [{ text: 'A' }] }]);
    assert.equal(fixture.lifecycle.appendMissingMessages(), false, 'nothing new');
    const before = [...fixture.document.querySelectorAll('#messages > *')];
    fixture.conversation.messages[1] = { id: 'a1', role: 'model', parts: [{ text: 'A, changed elsewhere' }] };
    fixture.conversation.messages.push({ id: 'r1', role: 'model', parts: [{ text: 'new' }] });
    const [first] = before;
    first.firstElementChild.dataset.kept = '1';
    assert.equal(fixture.lifecycle.appendMissingMessages(), true);
    const after = [...fixture.document.querySelectorAll('#messages > *')];
    assert.deepEqual(texts(fixture), ['Q', 'A, changed elsewhere', 'new']);
    assert.equal(before.every((element, index) => element === after[index]), true);
    assert.equal(first.firstElementChild.dataset.kept, '1', 'the first was not touched');
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true);
    fixture.conversation.messages[1] = { id: 'other', role: 'model', parts: [{ text: 'Another' }] };
    assert.equal(fixture.lifecycle.appendMissingMessages(), false, 'another message');
    fixture.conversation.messages = fixture.conversation.messages.slice(0, 1);
    assert.equal(fixture.lifecycle.appendMissingMessages(), false, 'a message was deleted');
  } finally {
    fixture.cleanup?.();
  }
});

test('the reply of the visual check is typed in as a draft with a grey card, the message that comes takes its place, and another ending takes it away', () => {
  const fixture = createFixture();
  try {
    drawn(fixture, [{ role: 'user', parts: [{ text: 'Make a deck' }] }, { id: 'a1', role: 'model', parts: [{ text: 'Here it is' }] }]);
    const view = fixture.document.defaultView;
    fixture.conversation.id = 'c1';
    view.dispatchEvent(new view.CustomEvent('astra:result-draft', { detail: { conversationId: 'another', id: 'r1', text: 'Found two problems', label: 'Redoing' } }));
    assert.equal(fixture.document.querySelectorAll('[data-arrival-draft]').length, 0, 'a draft for another conversation is not drawn');
    let told = null;
    view.dispatchEvent(new view.CustomEvent('astra:result-draft', { detail: { conversationId: 'c1', id: 'r1', text: 'Found two problems', label: 'Redoing', onDrawn: (container) => { told = container; } } }));
    const draft = fixture.document.querySelector('[data-arrival-draft="r1"]');
    assert.ok(told && draft.contains(told), 'the page is told where the words begin (the line goes there)');
    assert.ok(draft);
    assert.equal(draft.dataset.messageIndex, undefined, 'not one of the conversation messages');
    assert.match(draft.textContent, /Found two problems/);
    assert.equal(draft.querySelectorAll('.file-skeleton').length, 1, 'a grey card holds the deck place');
    assert.equal(fixture.lifecycle.isActiveConversationViewCurrent(), true, 'the draft does not make the view look out of date');

    fixture.conversation.messages.push({ id: 'r1', role: 'model', parts: [{ text: 'Found two problems' }] });
    assert.equal(fixture.lifecycle.appendMissingMessages(), true);
    assert.equal(fixture.document.querySelectorAll('[data-arrival-draft]').length, 0, 'the draft is gone');
    const all = [...fixture.document.querySelectorAll('#messages > *')];
    assert.equal(all.length, 3);
    assert.equal(all[2].classList.contains('is-arriving-files'), true, 'the deck comes in');
    assert.equal(all[2].classList.contains('is-awaiting-files'), false);
    assert.equal(all[2].classList.contains('is-history'), true, 'the message does not come in again: the draft did');

    const second = createFixture();
    try {
      drawn(second, [{ role: 'user', parts: [{ text: 'Q' }] }, { id: 'a2', role: 'model', parts: [{ text: 'A' }] }]);
      second.conversation.id = 'c2';
      const other = second.document.defaultView;
      other.dispatchEvent(new other.CustomEvent('astra:result-draft', { detail: { conversationId: 'c2', id: 'r9', text: 'Found one', label: 'Redoing' } }));
      assert.equal(second.document.querySelectorAll('[data-arrival-draft]').length, 1);
      other.dispatchEvent(new other.CustomEvent('astra:result-draft-discard', { detail: { id: 'r9' } }));
      assert.equal(second.document.querySelectorAll('[data-arrival-draft]').length, 0);
      // The browser agent's result, being written: words only, no card of a file.
      other.dispatchEvent(new other.CustomEvent('astra:result-draft', { detail: { conversationId: 'c2', id: 'r10', text: 'Rain in', plain: true } }));
      other.dispatchEvent(new other.CustomEvent('astra:result-draft', { detail: { conversationId: 'c2', id: 'r10', text: 'Rain in Taipei', plain: true } }));
      const words = second.document.querySelector('[data-arrival-draft="r10"]');
      assert.match(words.textContent, /Rain in Taipei/);
      assert.equal(words.querySelectorAll('.file-skeleton').length, 0);
    } finally {
      second.cleanup?.();
    }
  } finally {
    fixture.cleanup?.();
  }
});

test('the draft of the check grows as its words are told again: the lines before the new one stay as they are, and the line goes where it was told', () => {
  const fixture = createFixture();
  try {
    drawn(fixture, [{ role: 'user', parts: [{ text: 'Make a deck' }] }, { id: 'a1', role: 'model', parts: [{ text: 'Here it is' }] }]);
    const view = fixture.document.defaultView;
    fixture.conversation.id = 'c1';
    const tell = (text) => view.dispatchEvent(new view.CustomEvent('astra:result-draft', { detail: { conversationId: 'c1', id: 'r1', text, label: 'Redoing', onDrawn: () => { throw new Error('told again'); } } }));
    let root = null;
    view.dispatchEvent(new view.CustomEvent('astra:result-draft', { detail: { conversationId: 'c1', id: 'r1', text: '<p>Heading</p><ul><li>one</li></ul>', label: 'Redoing', onDrawn: (container) => { root = container; } } }));
    const draft = fixture.document.querySelector('[data-arrival-draft="r1"]');
    assert.ok(root && draft.contains(root), 'told where the words begin');
    const heading = draft.querySelector('p');
    const item = draft.querySelector('li');
    assert.equal(draft.querySelectorAll('.result-draft-text').length, 1, 'the words have a place of their own');
    assert.equal(draft.querySelectorAll('.file-skeleton').length, 1);
    assert.equal(draft.querySelector('.result-draft-text').nextElementSibling?.classList.contains('file-skeleton'), true, 'the card is below the words');

    tell('<p>Heading</p><ul><li>one</li><li>two</li></ul>');
    assert.equal(fixture.document.querySelectorAll('[data-arrival-draft="r1"]').length, 1, 'the same draft, not another');
    assert.equal(draft.querySelector('p'), heading, 'the heading stays the same element');
    assert.equal(draft.querySelector('li'), item, 'so does the first item');
    assert.deepEqual([...draft.querySelectorAll('li')].map((node) => node.textContent), ['one', 'two']);
    assert.equal(draft.querySelectorAll('.file-skeleton').length, 1, 'one card');
  } finally {
    fixture.cleanup?.();
  }
});

test('a draft that grows follows a reader who is at the end (also when the content grew below them first), and lets go of one who scrolled up, until they come back', () => {
  const fixture = createFixture();
  try {
    drawn(fixture, [{ role: 'user', parts: [{ text: 'Make a deck' }] }, { id: 'a1', role: 'model', parts: [{ text: 'Here it is' }] }]);
    const view = fixture.document.defaultView;
    fixture.conversation.id = 'c1';
    const chat = fixture.document.querySelector('#chat');
    assert.ok(chat, 'the chat box of the fixture');
    // A chat of fixed size whose content height is told by the test.
    let content = 1000;
    let top = 500;
    Object.defineProperty(chat, 'scrollHeight', { configurable: true, get: () => content });
    Object.defineProperty(chat, 'clientHeight', { configurable: true, get: () => 500 });
    Object.defineProperty(chat, 'scrollTop', { configurable: true, get: () => top, set: (value) => { top = value; } });
    chat.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500 });
    const scrolled = () => chat.dispatchEvent(new view.Event('scroll'));
    const tell = (text) => view.dispatchEvent(new view.CustomEvent('astra:result-draft', { detail: { conversationId: 'c1', id: 'r1', text, label: 'Redoing' } }));
    const draftBottom = (bottom) => { fixture.document.querySelector('[data-arrival-draft="r1"]').getBoundingClientRect = () => ({ top: bottom - 100, bottom, height: 100 }); };

    // The reader is at the end, and the content grows below them before the words come (a step list opening): they are still followed.
    scrolled();
    content += 200;
    tell('<p>One</p>');
    draftBottom(900);
    tell('<p>One</p><p>Two</p>');
    assert.ok(top > 500, 'the chat followed the words down, though it was no longer at the end when they began');
    const followed = top;
    scrolled();

    // The reader scrolls up to read what is above.
    top = 100;
    scrolled();
    content += 100;
    draftBottom(1100);
    tell('<p>One</p><p>Two</p><p>Three</p>');
    assert.equal(top, 100, 'a reader who moved the chat is not pulled back');
    content += 100;
    draftBottom(1200);
    tell('<p>One</p><p>Two</p><p>Three</p><p>Four</p>');
    assert.equal(top, 100, 'and still not');

    // The reader comes back to the end: followed again.
    top = content - 500;
    scrolled();
    content += 150;
    draftBottom(1500);
    tell('<p>One</p><p>Two</p><p>Three</p><p>Four</p><p>Five</p>');
    assert.ok(top > content - 500 - 400 && top > followed, 'followed again');
  } finally {
    fixture.cleanup?.();
  }
});

test('a message sent an hour or more after the last one is drawn with its time, and drawn again it keeps it', () => {
  const marks = [];
  const fixture = createFixture({
    getText: (key) => ({ uiLanguage: 'en' }[key]),
    buildMessageRenderView: ({ message, timeMark }) => { marks.push([message.parts[0].text, timeMark.replace(/<[^>]+>/g, '').replace(/\s/g, ' ')]); return { messageClassName: 'message-item', messageHTML: timeMark, previewMediaParts: [] }; }
  });
  try {
    const say = (role, text, time) => ({ role, parts: [{ text }], createdAt: new Date(`${new Date().getFullYear()}-06-03T${time}:00`).toISOString() });
    for (const message of [say('user', 'first', '09:00'), say('model', 'answer', '09:01'), say('user', 'soon', '09:30'), say('user', 'late', '15:44')]) fixture.lifecycle.addMessageToUI(message, fixture.conversation.messages.length, true, false);
    assert.deepEqual(marks.slice(0, 3).map(([, mark]) => mark), ['', '', '']);
    assert.match(marks[3][1], /3:44 PM$/);
    const sent = marks.splice(0);
    fixture.lifecycle.renderChat({ animate: false });
    assert.deepEqual(marks, sent);
  } finally {
    fixture.cleanup();
  }
});
