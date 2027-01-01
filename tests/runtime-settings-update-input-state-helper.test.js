import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { chatsUnderVisionCheck } from '../src/app/runtime/features/vision-check-lock.js';
import { createSettingsUpdateInputStateHelper } from '../src/app/runtime/settings/settings-update-input-state-helper.js';
import { beginKeysSettling, keysLocalRead } from '../src/app/runtime/security/keys-settled.js';

// The keys of this device have been read (the tests below are about a box with no key).
keysLocalRead();

const projectFile = (path) => new URL(`../${path}`, import.meta.url);
const readSource = (path) => readFileSync(projectFile(path), 'utf8');

const createHarness = (overrides = {}) => {
  const conversation = {
    id: 'conv-1',
    model: 'gemini',
    provider: 'gemini',
    archived: false,
    ...overrides.conversation
  };
  const elements = {
    messageInput: {
      value: overrides.messageValue ?? 'hello',
      disabled: false,
      placeholder: 'previous placeholder'
    },
    submitButton: {
      disabled: false
    },
    submitButtonIcon: {
      innerHTML: 'previous icon'
    },
    ...overrides.elements
  };
  const state = {
    abortController: overrides.abortController ?? null,
    quoteReference: overrides.quoteReference ?? null
  };
  const config = {
    uiLanguage: 'en',
    ...overrides.config
  };
  const helper = createSettingsUpdateInputStateHelper({
    elements,
    getQuoteReference: () => state.quoteReference,
    getAbortController: () => state.abortController,
    getConfig: () => config,
    getUploadedFiles: () => overrides.uploadedFiles ?? [],
    i18n: {
      en: {
        enterMessagePlaceholder: 'Type a message',
        enterApiKeyPlaceholder: 'Enter API key',
        viewingArchived: 'Viewing archived conversation'
      },
      ...overrides.i18n
    },
    getActiveConversation: () => overrides.activeConversation === null ? null : conversation,
    normalizeConversationModel: (conv) => ({ provider: conv.provider || 'gemini', id: conv.model || 'gemini' }),
    getApiKeyForProvider: (provider) => (provider === 'gemini' ? 'gemini-key' : ''),
    conversationNeedsTavilySearch: () => false,
    getCouncilValidation: () => ({ ok: true }),
    isCouncilEnabled: () => false,
    ...overrides.dependencies
  });

  return {
    helper,
    elements,
    state,
    conversation
  };
};

const assertDisabledSubmitIcon = (iconHtml) => {
  assert.match(iconHtml, /<circle cx="12" cy="12" r="9">/);
  assert.match(iconHtml, /m5\.7 5\.7 12\.6 12\.6/);
};

const assertSendSubmitIcon = (iconHtml) => {
  assert.match(iconHtml, /<path d="M12 19V5">/);
  assert.match(iconHtml, /<path d="m5 12 7-7 7 7">/);
};

const assertStopSubmitIcon = (iconHtml) => {
  assert.match(iconHtml, /<rect x="3" y="3" width="18" height="18" rx="2" ry="2">/);
};

test('module exports createSettingsUpdateInputStateHelper', () => {
  assert.equal(typeof createSettingsUpdateInputStateHelper, 'function');
});

test('import is inert and avoids runtime wiring modules', () => {
  const source = readSource('src/app/runtime/settings/settings-update-input-state-helper.js');

  assert.match(source, /export\s+function\s+createSettingsUpdateInputStateHelper/);
  assert.doesNotMatch(source, /runtime-entry|legacy-core\.js|bootstrap|sidebar/);
  assert.doesNotMatch(source, /saveConfig|showNotification|toggleModal|sensitive-config-store|api-key-input-intent/);
});

test('updateInputState disables submit when no conversation is active', () => {
  const { helper, elements } = createHarness({ activeConversation: null });

  helper.updateInputState();

  assert.equal(elements.messageInput.disabled, false);
  assert.equal(elements.messageInput.placeholder, 'previous placeholder');
  assert.equal(elements.submitButton.disabled, true);
  assertDisabledSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState disables archived conversations without changing the icon', () => {
  const { helper, elements } = createHarness({
    conversation: { archived: true }
  });

  helper.updateInputState();

  assert.equal(elements.messageInput.disabled, true);
  assert.equal(elements.messageInput.placeholder, 'Viewing archived conversation');
  assert.equal(elements.submitButton.disabled, true);
  assert.equal(elements.submitButtonIcon.innerHTML, 'previous icon');
});

test('updateInputState disables input and submit when model provider key is missing', () => {
  const { helper, elements } = createHarness({
    dependencies: {
      getApiKeyForProvider: () => ''
    }
  });

  helper.updateInputState();

  assert.equal(elements.messageInput.disabled, true);
  assert.equal(elements.messageInput.placeholder, 'Enter API key');
  assert.equal(elements.submitButton.disabled, true);
  assertDisabledSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState allows a quote-only submission with an empty textarea', () => {
  const { helper, elements } = createHarness({
    messageValue: '',
    quoteReference: { text: 'Selected model output', sourceMessageIndex: 1 }
  });

  helper.updateInputState();

  assert.equal(elements.submitButton.disabled, false);
  assertSendSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState blocks submit but keeps input enabled when Tavily key is missing', () => {
  const { helper, elements } = createHarness({
    dependencies: {
      conversationNeedsTavilySearch: () => true,
      getApiKeyForProvider: (provider) => (provider === 'gemini' ? 'gemini-key' : '')
    }
  });

  helper.updateInputState();

  assert.equal(elements.messageInput.disabled, false);
  assert.equal(elements.messageInput.placeholder, 'Type a message');
  assert.equal(elements.submitButton.disabled, true);
  assertDisabledSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState blocks council validation failures with validation message', () => {
  const { helper, elements } = createHarness({
    dependencies: {
      isCouncilEnabled: () => true,
      getCouncilValidation: () => ({ ok: false, reason: 'tooFewModels', message: 'Choose at least two models' })
    }
  });

  helper.updateInputState();

  assert.equal(elements.messageInput.disabled, false);
  assert.equal(elements.messageInput.placeholder, 'Choose at least two models');
  assert.equal(elements.submitButton.disabled, true);
  assertDisabledSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState enables submit when content and key checks pass', () => {
  const { helper, elements } = createHarness();

  helper.updateInputState();

  assert.equal(elements.messageInput.disabled, false);
  assert.equal(elements.messageInput.placeholder, 'Type a message');
  assert.equal(elements.submitButton.disabled, false);
  assertSendSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState enables submit for uploaded files without typed text', () => {
  const { helper, elements } = createHarness({
    messageValue: '',
    uploadedFiles: [{ name: 'note.txt' }]
  });

  helper.updateInputState();

  assert.equal(elements.submitButton.disabled, false);
  assertSendSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState shows stop icon while generation is abortable', () => {
  const { helper, elements } = createHarness({
    messageValue: '',
    activeConversation: null,
    abortController: { abort() {} }
  });

  helper.updateInputState();

  assert.equal(elements.submitButton.disabled, false);
  assertStopSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('updateInputState remains safe with injected default DOM fallbacks', () => {
  const defaultElement = {
    value: '',
    disabled: false,
    placeholder: '',
    innerHTML: ''
  };
  const elements = new Proxy({}, {
    get(target, property) {
      if (!(property in target)) target[property] = { ...defaultElement };
      return target[property];
    }
  });
  const helper = createSettingsUpdateInputStateHelper({
    elements,
    getQuoteReference: () => null,
    getAbortController: () => null,
    getConfig: () => ({ uiLanguage: 'en' }),
    getUploadedFiles: () => [],
    i18n: { en: {} },
    getActiveConversation: () => null,
    normalizeConversationModel: (conv) => conv,
    getApiKeyForProvider: () => '',
    conversationNeedsTavilySearch: () => false,
    getCouncilValidation: () => ({ ok: true }),
    isCouncilEnabled: () => false
  });

  assert.doesNotThrow(() => helper.updateInputState());
  assert.equal(elements.submitButton.disabled, true);
  assertDisabledSubmitIcon(elements.submitButtonIcon.innerHTML);
});

test('a chat whose last message is under its visual check cannot send until it is done or stopped', () => {
  chatsUnderVisionCheck.clear();
  chatsUnderVisionCheck.add('conv-1');
  try {
    const locked = createHarness();
    locked.helper.updateInputState();
    assert.equal(locked.elements.submitButton.disabled, true);
    assertDisabledSubmitIcon(locked.elements.submitButtonIcon.innerHTML);
    assert.match(locked.elements.messageInput.placeholder, /visual check is running/i);
    assert.equal(locked.elements.messageInput.disabled, false, 'a draft can still be written');

    chatsUnderVisionCheck.clear();
    chatsUnderVisionCheck.add('another-chat');
    const elsewhere = createHarness();
    elsewhere.helper.updateInputState();
    assert.equal(elsewhere.elements.submitButton.disabled, false, 'a check in another chat does not lock this one');

    chatsUnderVisionCheck.clear();
    const done = createHarness();
    done.helper.updateInputState();
    assert.equal(done.elements.submitButton.disabled, false);
  } finally {
    chatsUnderVisionCheck.clear();
  }
});

test('a tap on the box that is shut for want of a key says why (and not twice in a row), a model with a key says nothing', () => {
  const listeners = [];
  const notices = [];
  const { helper, elements, conversation } = createHarness({
    elements: { messageInput: { value: '', disabled: false, placeholder: '', addEventListener: (type, listener) => listeners.push([type, listener]) } },
    i18n: { en: { enterMessagePlaceholder: 'Type a message', enterApiKeyPlaceholder: 'Enter API key', modelNeedsKeyNotice: 'No key for "{model}"' } },
    dependencies: { notify: (message, type) => notices.push([message, type]) },
    conversation: { provider: 'openai', model: 'gpt-x' }
  });
  assert.deepEqual(listeners.map(([type]) => type), ['pointerdown']);
  const tap = listeners[0][1];
  tap();
  assert.deepEqual(notices, [], 'nothing is said before the state is known');
  helper.updateInputState();
  assert.equal(elements.messageInput.disabled, true);
  tap();
  assert.deepEqual(notices, [['No key for "gpt-x"', 'warning']]);
  tap();
  assert.equal(notices.length, 1, 'not twice in a row');
  conversation.provider = 'gemini';
  helper.updateInputState();
  assert.equal(elements.messageInput.disabled, false);
  notices.length = 0;
  tap();
  assert.deepEqual(notices, [], 'a model with a key says nothing');
});

test('while the keys have not answered yet the box stays open (no flash for a person whose keys are about to arrive); the send button still follows the real keys; once they answered the box shuts', () => {
  const { helper, elements } = createHarness({
    elements: { messageInput: { value: '', disabled: false, placeholder: '' } },
    i18n: { en: { enterMessagePlaceholder: 'Type a message', enterApiKeyPlaceholder: 'Enter API key' } },
    conversation: { provider: 'openai', model: 'gpt-x' }
  });
  beginKeysSettling();
  try {
    helper.updateInputState();
    assert.equal(elements.messageInput.disabled, false);
    assert.equal(elements.messageInput.placeholder, 'Type a message');
    assert.equal(elements.submitButton.disabled, true, 'nothing can be sent without a key');
  } finally {
    keysLocalRead();
  }
  helper.updateInputState();
  assert.equal(elements.messageInput.disabled, true);
  assert.equal(elements.messageInput.placeholder, 'Enter API key');
});

test('the button is the send button again from the press of Stop on, while the stopped reply is still being written down', () => {
  const abortController = new AbortController();
  const { helper, elements } = createHarness({ messageValue: 'next', abortController });
  helper.updateInputState();
  abortController.abort();
  helper.updateInputState();
  assert.equal(elements.submitButton.disabled, false, 'something is written: it can be sent');
  const empty = createHarness({ messageValue: '', abortController });
  empty.helper.updateInputState();
  assert.equal(empty.elements.submitButton.disabled, true);
  assert.doesNotMatch(empty.elements.submitButtonIcon.innerHTML, /<rect/, 'no square any more');
  const running = createHarness({ messageValue: '', abortController: new AbortController() });
  running.helper.updateInputState();
  assert.match(running.elements.submitButtonIcon.innerHTML, /<rect/);
});

test('while the browser agent works in the chat shown, an empty box has a stop button for it; words in the box are sent as ever', async () => {
  const { browserWorkBegan, browserWorkEnded } = await import('../src/app/runtime/browser-agent/browser-running.js');
  const attributes = new Set();
  const submitButton = { disabled: true, getAttribute: () => null, setAttribute: (name) => { attributes.add(name); }, removeAttribute: (name) => { attributes.delete(name); }, toggleAttribute: () => {} };
  const idle = createHarness({ messageValue: '', elements: { submitButton } });
  const card = { isConnected: true };
  browserWorkBegan('run-1', { element: card, stop: () => {} });
  try {
    idle.helper.updateInputState();
    assert.equal(submitButton.disabled, false);
    assert.match(idle.elements.submitButtonIcon.innerHTML, /<rect /, 'the stop square');
    assert.equal(attributes.has('data-stops-browser'), true);
    const writing = createHarness({ messageValue: 'and only Taiwan', elements: { submitButton } });
    writing.helper.updateInputState();
    assert.doesNotMatch(writing.elements.submitButtonIcon.innerHTML, /<rect /);
    assert.equal(attributes.has('data-stops-browser'), false);
    card.isConnected = false; // another chat is shown
    idle.helper.updateInputState();
    assert.equal(attributes.has('data-stops-browser'), false);
  } finally {
    browserWorkEnded('run-1');
  }
});
