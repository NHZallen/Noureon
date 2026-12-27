import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createSubmitInputPreparationLifecycle } from '../src/app/runtime/features/submit-input-preparation-lifecycle.js';
import { setBrowserOn } from '../src/app/runtime/server-reply/browser-switch.js';
import { SERVICES, provideService } from '../src/app/runtime/services.js';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);
const readSource = (path) => readFileSync(projectFile(path), 'utf8');

const createLoadingMessageElement = (calls) => ({
  querySelector(selector) {
    calls.push(['querySelector', selector]);
    return { id: 'content-div' };
  },
  scrollIntoView(options) {
    calls.push(['scrollIntoView', options]);
  }
});

const createHarness = (overrides = {}) => {
  const calls = [];
  let abortController = overrides.abortController ?? null;
  let uploadedFiles = overrides.uploadedFiles ?? [];
  const conversation = overrides.conversation ?? {
    archived: false,
    isTemporary: false,
    isWebSearchEnabled: false,
    messages: [],
    provider: 'gemini',
    unsentMessage: 'draft'
  };
  const elements = {
    messageInput: {
      value: overrides.messageValue ?? 'Hello',
      displayValue: overrides.displayValue,
      displaySegments: overrides.displaySegments
    }
  };

  const lifecycle = createSubmitInputPreparationLifecycle({
    elements,
    getAbortController: () => abortController,
    setAbortController: (value) => {
      abortController = value;
      calls.push(['setAbortController', value ? 'set' : null]);
    },
    createAbortController: overrides.createAbortController || (() => ({ signal: { aborted: false } })),
    getUploadedFiles: () => uploadedFiles,
    setUploadedFiles: (files) => {
      uploadedFiles = files;
      calls.push(['setUploadedFiles', files.length]);
    },
    getActiveConversation: overrides.getActiveConversation || (() => conversation),
    updateSubmitButtonState: (value) => calls.push(['updateSubmitButtonState', value]),
    getCouncilValidation: overrides.getCouncilValidation || (() => ({ ok: true })),
    showNotification: (message, type) => calls.push(['showNotification', message, type]),
    renderCouncilControls: () => calls.push(['renderCouncilControls']),
    isCouncilEnabled: overrides.isCouncilEnabled || (() => false),
    getCouncilRuntimeTexts: () => ({ searchManualNotice: 'manual search required' }),
    addMessageToUI: overrides.addMessageToUI || ((message, index, shouldSave) => {
      calls.push(['addMessageToUI', message.role, index, shouldSave]);
      if (message.role === 'model') return createLoadingMessageElement(calls);
      conversation.messages.push(message);
      return {
        id: 'user-message',
        scrollIntoView(options) {
          calls.push(['scrollIntoView', options]);
        }
      };
    }),
    renderHistorySidebar: () => calls.push(['renderHistorySidebar']),
    getAutoNaming: () => overrides.autoNaming ?? false,
    generateTitleAndSummary: (conv) => calls.push(['generateTitleAndSummary', conv === conversation]),
    saveAppData: overrides.saveAppData || (async () => calls.push(['saveAppData'])),
    getAutoWebSearchEnabled: () => overrides.autoWebSearch ?? false,
    canAutoEnableWebSearch: overrides.canAutoEnableWebSearch || (() => true),
    ...(overrides.canModelDecideWebSearch ? { canModelDecideWebSearch: overrides.canModelDecideWebSearch } : {}),
    getAutoSearchNotice: () => 'auto search on',
    renderInputIndicators: () => calls.push(['renderInputIndicators']),
    beginFirstSubmit: () => calls.push(['beginFirstSubmit']),
    adjustTextareaHeight: () => calls.push(['adjustTextareaHeight']),
    renderFilePreviews: () => calls.push(['renderFilePreviews']),
    requestFrame: (callback) => {
      calls.push(['requestFrame']);
      callback();
    },
    ...(overrides.requestDecisions ? { requestDecisions: overrides.requestDecisions } : {}),
    ...(overrides.onConversationStarted ? { onConversationStarted: overrides.onConversationStarted } : {})
  });

  return {
    calls,
    conversation,
    get abortController() {
      return abortController;
    },
    get uploadedFiles() {
      return uploadedFiles;
    },
    elements,
    lifecycle
  };
};

test('prepares user text, uploaded files, temporary conversation, request-scoped auto search, and loading handoff', async () => {
  const harness = createHarness({
    autoNaming: true,
    autoWebSearch: true,
    conversation: {
      archived: false,
      isTemporary: true,
      isWebSearchEnabled: false,
      messages: [],
      provider: 'gemini',
      unsentMessage: 'draft'
    },
    messageValue: 'What is the weather today?',
    uploadedFiles: [{
      base64: 'data:image/png;base64,abc123',
      name: 'photo.png',
      size: 99,
      type: 'image/png'
    }]
  });

  const result = await harness.lifecycle.prepareSubmitResponse();

  assert.equal(result.shouldContinue, true);
  assert.equal(result.conversation, harness.conversation);
  assert.equal(result.userMessage, 'What is the weather today?');
  assert.deepEqual(result.userParts, [
    { text: 'What is the weather today?' },
    { inlineData: { data: 'abc123', mimeType: 'image/png', name: 'photo.png', size: 99 } }
  ]);
  assert.equal(result.userMessageObject.role, 'user');
  assert.deepEqual(result.contentDiv, { id: 'content-div' });
  assert.equal(harness.elements.messageInput.value, '');
  assert.deepEqual(harness.uploadedFiles, []);
  assert.equal(harness.conversation.isTemporary, false);
  assert.equal(harness.conversation.isNaming, true);
  assert.equal(harness.conversation.isWebSearchEnabled, false);
  assert.equal(result.webSearchEnabled, true);
  assert.equal(harness.conversation.unsentMessage, '');
  assert.deepEqual(harness.calls.map(([name]) => name), [
    'setAbortController',
    'updateSubmitButtonState',
    'beginFirstSubmit',
    'addMessageToUI',
    'requestFrame',
    'setUploadedFiles',
    'adjustTextareaHeight',
    'renderFilePreviews',
    'renderHistorySidebar',
    'generateTitleAndSummary',
    'saveAppData',
    'addMessageToUI',
    'querySelector',
    'showNotification'
  ]);
});

test('starts a temporary chat without adding it to history, naming it, or persisting it', async () => {
  const started = [];
  const harness = createHarness({
    conversation: {
      archived: false,
      isTemporary: true,
      retentionMode: 'ephemeral',
      memoryAccessEnabled: false,
      isWebSearchEnabled: false,
      messages: [],
      provider: 'gemini',
      unsentMessage: ''
    },
    onConversationStarted: conversation => started.push(conversation)
  });

  const result = await harness.lifecycle.prepareSubmitResponse();

  assert.equal(result.shouldContinue, true);
  assert.equal(harness.conversation.isTemporary, false);
  assert.equal(harness.conversation.isNaming, false);
  assert.equal(harness.conversation.retentionMode, 'ephemeral');
  assert.deepEqual(started, [harness.conversation]);
  assert.equal(harness.calls.some(([name]) => name === 'renderHistorySidebar'), false);
  assert.equal(harness.calls.some(([name]) => name === 'generateTitleAndSummary'), false);
  assert.equal(harness.calls.some(([name]) => name === 'saveAppData'), false);
});

test('first message exposes its pending response before storage completes or the user switches chats', async () => {
  const original = {
    id: 'original', archived: false, isTemporary: true, isWebSearchEnabled: false,
    messages: [], provider: 'openrouter', unsentMessage: ''
  };
  const other = { id: 'other', messages: [] };
  let active = original;
  let finishSave;
  const saved = new Promise(resolve => { finishSave = resolve; });
  const rendered = [];
  const harness = createHarness({
    conversation: original,
    getActiveConversation: () => active,
    saveAppData: () => saved,
    addMessageToUI: (message, _index, shouldSave, _shouldScroll, options) => {
      rendered.push({ role: message.role, owner: options?.conversation || active });
      if (shouldSave) original.messages.push(message);
      return message.role === 'model'
        ? createLoadingMessageElement([])
        : { scrollIntoView() {} };
    }
  });

  const pendingSubmit = harness.lifecycle.prepareSubmitResponse();
  assert.ok(original.__astraPendingResponse?.loadingMessageDiv);
  assert.equal(rendered.length, 2);
  assert.equal(rendered[1].owner, original);
  active = other;
  finishSave();
  const prepared = await pendingSubmit;

  assert.equal(prepared.conversation, original);
  assert.equal(rendered.some(item => item.owner === other), false);
});

test('prepares an edited message without clearing the composer draft or its attachments', async () => {
  const composerFile = {
    base64: 'data:image/png;base64,composer', name: 'composer.png', size: 3, type: 'image/png'
  };
  const editedFile = {
    base64: 'data:image/png;base64,edited', name: 'edited.png', size: 4, type: 'image/png'
  };
  const harness = createHarness({ messageValue: 'Keep this draft', uploadedFiles: [composerFile] });

  const result = await harness.lifecycle.prepareSubmitResponse({
    userMessage: 'Replacement message',
    uploadedFiles: [editedFile],
    preserveComposer: true
  });

  assert.equal(result.shouldContinue, true);
  assert.equal(result.userMessage, 'Replacement message');
  assert.equal(harness.elements.messageInput.value, 'Keep this draft');
  assert.deepEqual(harness.uploadedFiles, [composerFile]);
  assert.deepEqual(result.userParts, [
    { text: 'Replacement message' },
    { inlineData: { data: 'edited', mimeType: 'image/png', name: 'edited.png', size: 4 } }
  ]);
  assert.equal(harness.calls.some(([name]) => name === 'setUploadedFiles'), false);
});

test('stores inline search and learning labels for user display without changing the request text', async () => {
  const displaySegments = [
    { type: 'mode', indicatorId: 'search-indicator', label: '網頁搜尋' },
    { type: 'text', text: ' ' },
    { type: 'mode', indicatorId: 'learning-mode-indicator', label: '學習' },
    { type: 'text', text: ' 看看天氣' }
  ];
  const harness = createHarness({
    messageValue: '看看天氣',
    displayValue: '🌐 網頁搜尋 📖 學習 看看天氣',
    displaySegments
  });

  const result = await harness.lifecycle.prepareSubmitResponse();

  assert.equal(result.userMessage, '看看天氣');
  assert.deepEqual(result.userParts[0], {
    text: '看看天氣',
    displayText: '🌐 網頁搜尋 📖 學習 看看天氣',
    displaySegments
  });
});

test('auto web search can be enabled for Tavily-backed providers through the runtime predicate', async () => {
  for (const provider of ['openrouter', 'nvidia']) {
    const harness = createHarness({
      autoWebSearch: true,
      messageValue: 'What are the latest news headlines?',
      conversation: {
        archived: false,
        isTemporary: false,
        isWebSearchEnabled: false,
        messages: [],
        provider,
        unsentMessage: 'draft'
      },
      canAutoEnableWebSearch: (conversation) => conversation.provider === provider
    });

    const result = await harness.lifecycle.prepareSubmitResponse();

    assert.equal(result.shouldContinue, true);
    assert.equal(result.webSearchEnabled, true);
    assert.equal(harness.conversation.isWebSearchEnabled, false);
    assert.ok(harness.calls.some(call => call[0] === 'showNotification' && call[1] === 'auto search on'));
  }
});

test('a message with a web address enables the search whatever the auto search setting is, and one without it follows the setting', async () => {
  const conversation = () => ({ archived: false, isTemporary: false, isWebSearchEnabled: false, messages: [], provider: 'openrouter', unsentMessage: '' });
  const withAddress = createHarness({ autoWebSearch: true, messageValue: 'Summarise https://example.org/article for me', conversation: conversation() });
  assert.equal((await withAddress.lifecycle.prepareSubmitResponse()).webSearchEnabled, true);
  assert.ok(withAddress.calls.some(call => call[0] === 'showNotification' && call[1] === 'auto search on'));

  const plain = createHarness({ autoWebSearch: true, messageValue: 'Tell me a story', conversation: conversation() });
  assert.equal((await plain.lifecycle.prepareSubmitResponse()).webSearchEnabled, false);

  const switchedOff = createHarness({ autoWebSearch: false, messageValue: 'Summarise https://example.org/article', conversation: conversation() });
  assert.equal((await switchedOff.lifecycle.prepareSubmitResponse()).webSearchEnabled, true, 'auto search off: an address turns it on all the same');
  assert.ok(switchedOff.calls.some(call => call[0] === 'showNotification' && call[1] === 'auto search on'));

  const switchedOffNoAddress = createHarness({ autoWebSearch: false, messageValue: 'What are the latest news headlines?', conversation: conversation() });
  assert.equal((await switchedOffNoAddress.lifecycle.prepareSubmitResponse()).webSearchEnabled, false, 'without an address, auto search off means no search');

  const alreadyOn = createHarness({ autoWebSearch: false, messageValue: 'Summarise https://example.org/article', conversation: { ...conversation(), isWebSearchEnabled: true } });
  assert.equal(alreadyOn.calls.some(call => call[0] === 'showNotification' && call[1] === 'auto search on'), false, 'search already on: nothing is announced');

  const noAccess = createHarness({ autoWebSearch: true, messageValue: 'Summarise https://example.org/article', conversation: conversation(), canAutoEnableWebSearch: () => false });
  assert.equal((await noAccess.lifecycle.prepareSubmitResponse()).webSearchEnabled, false, 'and not where search cannot work');
});

test('a message that asks for a space is marked for the reply, by the Decisions model or else by its words, and turns no search on by itself', async () => {
  const send = async (messageValue, requestDecisions) => {
    const conversation = { archived: false, isTemporary: false, isWebSearchEnabled: false, messages: [], provider: 'openrouter', unsentMessage: '' };
    await createHarness({ messageValue, conversation, requestDecisions }).lifecycle.prepareSubmitResponse();
    return conversation.__astraPendingResponse.makesSpace;
  };
  assert.equal(await send('讓我看雲端還剩多少的那種頁面', async () => ({ search: 0, file: 0, chart: 0, tool: null, space: 0.55 })), true);
  assert.equal(await send('幫我做一個空間', async () => ({ search: 0, file: 0, chart: 0, tool: null, space: 0.1 })), false, 'its judgement goes before the words');
  assert.equal(await send('創一個空間讓我看雲端還剩多少', async () => null), true);
  assert.equal(await send('雲端空間還剩多少', async () => null), false);
});

test('a wish for a space opens the browser only when a website plainly has to be worked for it, or a browser is asked for in words', async () => {
  const opened = [];
  const kept = new Map();
  const before = globalThis.localStorage;
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => { kept.set(key, value); } };
  provideService(SERVICES.browserAutoOn, (text) => { opened.push(text); return null; });
  const send = async (messageValue, decisions, isOn = false) => {
    const conversation = { id: 'space-or-browser', archived: false, isTemporary: false, isWebSearchEnabled: false, messages: [], provider: 'openrouter', unsentMessage: '' };
    setBrowserOn(conversation.id, isOn);
    await createHarness({ messageValue, conversation, requestDecisions: async () => decisions }).lifecycle.prepareSubmitResponse();
    const { makesSpace, browserFirst } = conversation.__astraPendingResponse;
    return { makesSpace, browserFirst, opened: opened.splice(0).length };
  };
  const judged = (browser, space = 0.9) => ({ search: 0.2, file: 0, chart: 0, tool: null, space, browser });
  const only = { makesSpace: true, browserFirst: false, opened: 0 };
  try {
    // (Allen's own message, 2026-12-27: the browser was opened and no space was made.)
    assert.deepEqual(await send('創一個空間讓我可以看一下我剩餘的雲端儲存空間還有多少', judged(0.7)), only);
    assert.deepEqual(await send('創一個空間讓我可以看一下我剩餘的雲端儲存空間還有多少', judged(null), true), only, 'nor does it begin with one that is on already');
    assert.deepEqual(await send('不要開瀏覽器，做一個空間給我', judged(0.5)), only);
    assert.deepEqual(await send('做一個用瀏覽器就能玩的遊戲空間', judged(0.1)), only);
    assert.equal((await send('做一個空間整理我推特時間軸上的貼文', judged(0.95))).opened, 1, 'it is not locked: what only a website behind a login has is got there');
    assert.deepEqual(await send('開瀏覽器登入推特，再做一個空間整理', judged(null), true), { makesSpace: true, browserFirst: true, opened: 1 });
    assert.deepEqual(await send('打開瀏覽器看推特', judged(0.9, 0.05)), { makesSpace: false, browserFirst: false, opened: 1 });
  } finally {
    if (before === undefined) delete globalThis.localStorage; else globalThis.localStorage = before;
    provideService(SERVICES.browserAutoOn, null);
  }
});

test('a judgement of the Decisions model about the message beats the word list for the auto search, and none (null or a failure) leaves the word list in charge', async () => {
  const conversation = () => ({ archived: false, isTemporary: false, isWebSearchEnabled: false, messages: [], provider: 'openrouter', unsentMessage: '' });
  const asked = [];
  const no = createHarness({
    autoWebSearch: true,
    messageValue: 'What are the latest news headlines?',
    conversation: conversation(),
    requestDecisions: async (input) => { asked.push(input); return { search: 0.1, file: 0, chart: 0, tool: null }; }
  });
  assert.equal((await no.lifecycle.prepareSubmitResponse()).webSearchEnabled, false, 'judged not to need the web: no search although the words say news');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].userMessage, 'What are the latest news headlines?');

  const yes = createHarness({
    autoWebSearch: true,
    messageValue: 'Tell me a story',
    conversation: conversation(),
    requestDecisions: async () => ({ search: 0.9, file: 0, chart: 0, tool: null })
  });
  assert.equal((await yes.lifecycle.prepareSubmitResponse()).webSearchEnabled, true, 'judged to need the web: search although no word says so');

  for (const answer of [async () => null, async () => { throw new Error('offline'); }]) {
    const fallback = createHarness({
      autoWebSearch: true,
      messageValue: 'What are the latest news headlines?',
      conversation: conversation(),
      requestDecisions: answer
    });
    assert.equal((await fallback.lifecycle.prepareSubmitResponse()).webSearchEnabled, true, 'no judgement: the word list decides as before');
  }

  const off = createHarness({
    autoWebSearch: false,
    messageValue: 'Tell me a story',
    conversation: conversation(),
    requestDecisions: async () => ({ search: 0.95, file: 0, chart: 0, tool: null })
  });
  assert.equal((await off.lifecycle.prepareSubmitResponse()).webSearchEnabled, false, 'auto search off stays off whatever the judgement says');
});

test('local auto web search detection does not wait for a model classifier', async () => {
  const harness = createHarness({
    autoWebSearch: true,
    messageValue: '最新股價是多少？',
    uploadedFiles: [{
      base64: 'data:image/png;base64,abc123', name: 'photo.png', size: 99, type: 'image/png'
    }]
  });

  const result = await harness.lifecycle.prepareSubmitResponse();

  assert.equal(result.shouldContinue, true);
  assert.equal(result.webSearchEnabled, true);
  assert.equal(harness.elements.messageInput.value, '');
  assert.deepEqual(harness.uploadedFiles, []);
});

test('auto web search remains off when the current model cannot use search', async () => {
  const harness = createHarness({
    autoWebSearch: true,
    messageValue: 'What is the weather today?',
    canAutoEnableWebSearch: () => false
  });

  const result = await harness.lifecycle.prepareSubmitResponse();

  assert.equal(result.shouldContinue, true);
  assert.equal(harness.conversation.isWebSearchEnabled, false);
  assert.equal(result.webSearchEnabled, false);
});

test('preserves targeted edit metadata on annotated image attachments', () => {
  const harness = createHarness();
  assert.deepEqual(harness.lifecycle.buildUserParts('change the marked area', [{
    base64: 'data:image/png;base64,marked',
    name: 'targeted.png',
    size: 123,
    type: 'image/png',
    targetedEdit: true
  }]), [
    { text: 'change the marked area' },
    { inlineData: {
      data: 'marked',
      mimeType: 'image/png',
      name: 'targeted.png',
      size: 123,
      targetedEdit: true
    } }
  ]);
});

test('invalid council validation resets submit state and does not add messages', async () => {
  const harness = createHarness({
    getCouncilValidation: () => ({ ok: false, message: 'bad council' })
  });

  const result = await harness.lifecycle.prepareSubmitResponse();

  assert.deepEqual(result, { shouldContinue: false, reason: 'council-validation' });
  assert.equal(harness.abortController, null);
  assert.deepEqual(harness.conversation.messages, []);
  assert.deepEqual(harness.calls, [
    ['setAbortController', 'set'],
    ['updateSubmitButtonState', true],
    ['showNotification', 'bad council', 'warning'],
    ['setAbortController', null],
    ['updateSubmitButtonState', false],
    ['renderCouncilControls']
  ]);
});

test('empty, archived, and already-generating submissions remain no-op boundaries', async () => {
  const emptyHarness = createHarness({ messageValue: '', uploadedFiles: [] });
  assert.deepEqual(await emptyHarness.lifecycle.prepareSubmitResponse(), { shouldContinue: false, reason: 'empty' });
  assert.deepEqual(emptyHarness.calls, []);

  const archivedHarness = createHarness({ conversation: { archived: true, messages: [] } });
  assert.deepEqual(await archivedHarness.lifecycle.prepareSubmitResponse(), { shouldContinue: false, reason: 'archived' });
  assert.deepEqual(archivedHarness.calls, []);

  const generatingHarness = createHarness({ abortController: { signal: { aborted: false } } });
  assert.deepEqual(await generatingHarness.lifecycle.prepareSubmitResponse(), { shouldContinue: false, reason: 'already-generating' });
  assert.deepEqual(generatingHarness.calls, []);
});

test('submit preparation helper source avoids provider parser, storage schema, package, and Vite coupling', () => {
  const source = readSource('src/app/runtime/features/submit-input-preparation-lifecycle.js');

  for (const forbidden of [
    'TextDecoder',
    'response.body',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'streamApiCall',
    'virtual:legacy-app-runtime',
    'vite.config',
    'package.json',
    'REFACTOR_PLAN'
  ]) {
    assert.equal(source.includes(forbidden), false, `source should not include ${forbidden}`);
  }
});

test('a model that decides for itself whether to search is given the search with every message, without an announcement', async () => {
  const conversation = () => ({ archived: false, isTemporary: false, isWebSearchEnabled: false, messages: [], provider: 'openrouter', unsentMessage: '' });
  const offered = createHarness({ autoWebSearch: true, messageValue: 'Tell me a story', conversation: conversation(), canModelDecideWebSearch: () => true });
  assert.equal((await offered.lifecycle.prepareSubmitResponse()).webSearchEnabled, true, 'a question with none of the words that need current facts');
  assert.equal(offered.calls.some((call) => call[0] === 'showNotification'), false, 'the step list shows what it searches; nothing to announce');

  const settingOff = createHarness({ autoWebSearch: false, messageValue: 'Tell me a story', conversation: conversation(), canModelDecideWebSearch: () => true });
  assert.equal((await settingOff.lifecycle.prepareSubmitResponse()).webSearchEnabled, false, 'smart search off: no search unless asked for');

  const cannot = createHarness({ autoWebSearch: true, messageValue: 'Tell me a story', conversation: conversation(), canModelDecideWebSearch: () => false });
  assert.equal((await cannot.lifecycle.prepareSubmitResponse()).webSearchEnabled, false, 'a model that cannot call tools still needs the words');

  const latest = createHarness({ autoWebSearch: true, messageValue: 'What are the latest news headlines?', conversation: conversation(), canModelDecideWebSearch: () => true });
  assert.equal((await latest.lifecycle.prepareSubmitResponse()).webSearchEnabled, true);
  assert.ok(latest.calls.some((call) => call[0] === 'showNotification' && call[1] === 'auto search on'), 'the words that need current facts are still announced');
});

test('an address in a message that chose a CLI tool with "@" does not force the search on (it is the tool\'s); the model that decides for itself is given the search instead', async () => {
  const { registerCliMode } = await import('../src/app/runtime/cli/cli-bridge.js');
  const conversation = () => ({ archived: false, isTemporary: false, isWebSearchEnabled: false, messages: [], provider: 'openrouter', unsentMessage: '' });
  const message = 'download https://x.com/someone/status/1';
  try {
    registerCliMode({ selection: () => [{ id: 'twitter-cli', indicatorId: 'cli-indicator-twitter-cli', label: 'twitter-cli' }], clear: () => {} });
    // Smart search off, even: the address does not decide, but the model is given the search to use if the work needs it.
    const tool = createHarness({ autoWebSearch: false, messageValue: message, conversation: conversation(), canModelDecideWebSearch: () => true });
    assert.equal((await tool.lifecycle.prepareSubmitResponse()).webSearchEnabled, true);
    assert.equal(tool.calls.some((call) => call[0] === 'showNotification'), false, 'nothing announced: the search is not turned on, it is offered');
    // A model that cannot decide for itself keeps the old rule: the address turns the search on.
    const cannot = createHarness({ autoWebSearch: false, messageValue: message, conversation: conversation(), canModelDecideWebSearch: () => false });
    assert.equal((await cannot.lifecycle.prepareSubmitResponse()).webSearchEnabled, true);
    assert.ok(cannot.calls.some((call) => call[0] === 'showNotification' && call[1] === 'auto search on'));
  } finally {
    registerCliMode(null);
  }
  // No tool chosen: an address still turns the search on, as before.
  const plain = createHarness({ autoWebSearch: false, messageValue: message, conversation: conversation(), canModelDecideWebSearch: () => true });
  assert.equal((await plain.lifecycle.prepareSubmitResponse()).webSearchEnabled, true);
  assert.ok(plain.calls.some((call) => call[0] === 'showNotification' && call[1] === 'auto search on'), 'announced as before');
});

test('Stop while the message is being judged does not wait for the judgement, and switches nothing on', async () => {
  let ask = null;
  const asked = new Promise((resolve) => { ask = resolve; });
  const harness = createHarness({
    autoWebSearch: true,
    messageValue: 'What are the latest news headlines?',
    createAbortController: () => new AbortController(),
    conversation: { archived: false, isTemporary: false, isWebSearchEnabled: false, messages: [], provider: 'openrouter', unsentMessage: '' },
    requestDecisions: () => { ask(); return new Promise(() => {}); }
  });
  const preparing = harness.lifecycle.prepareSubmitResponse();
  await asked;
  await new Promise((resolve) => setTimeout(resolve, 5));
  harness.abortController.abort();
  const prepared = await preparing;
  assert.equal(prepared.shouldContinue, true, 'the one who makes the reply sees the signal and ends it');
  assert.equal(prepared.webSearchEnabled, false);
  assert.equal(harness.calls.some(([name]) => name === 'showNotification'), false);
});
