import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createDom } from './behaviours/helpers/create-dom.js';
import { createCouncilControlsLifecycle } from '../src/app/runtime/council/council-controls-lifecycle.js';
import { createPhonePicker } from '../src/app/runtime/council/council-controls-phone.js';
import { MODEL_PICKER_LANGUAGES, MODEL_PICKER_TEXT_KEYS, modelPickerText } from '../src/app/ui/model-picker/model-picker-texts.js';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);
const readSource = (path) => readFileSync(projectFile(path), 'utf8');
const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const MODELS = [
  { id: 'model-a', name: 'Model A', provider: 'gemini', descriptionKey: 'desc_a', tier: ['paid'] },
  { id: 'model-b', name: 'Model B', provider: 'openrouter', descriptionKey: 'desc_b', tier: ['free'] },
  { id: 'vendor/model-c', name: 'Model C', provider: 'openrouter', descriptionKey: 'desc_c', tier: ['paid'] },
  { id: 'beta-d', name: 'Model D', provider: 'openrouter', descriptionKey: 'desc_d', isBeta: true, tier: [] }
];
const REASONING = { options: ['low', 'medium', 'high'], defaultEffort: 'medium' };

const dialogs = [];
const createHarness = (overrides = {}) => {
  const { document, cleanup } = createDom(`
    <div id="input-controls">
      <div id="file-input"></div>
      <button id="voice"></button>
    </div>
  `);
  const calls = [];
  const conversation = overrides.conversation ?? {
    archived: false,
    council: {
      enabled: true,
      mode: 'consensus',
      participantModelIds: ['model-a'],
      synthesizerModelId: 'model-b',
      showRawResponses: false,
      showComparisonTable: false
    },
    isWebSearchEnabled: false,
    model: 'model-a'
  };
  const config = {
    isLearningMode: false,
    uiLanguage: overrides.uiLanguage || 'en',
    modelSettings: MODELS.map((model, order) => ({ id: model.id, order, hidden: false })),
    acknowledgedStealthModelTerms: []
  };
  const lifecycle = createCouncilControlsLifecycle({
    closeAllPopovers: () => {
      calls.push(['closeAllPopovers']);
      document.querySelectorAll('.popover.visible').forEach((popover) => popover.classList.remove('visible'));
    },
    councilMaxModels: 4,
    document,
    escapeHTML,
    getActiveConversation: () => overrides.noConversation ? null : conversation,
    getComposerAnchor: () => (overrides.noAnchor ? null : document.querySelector('#voice')),
    getConfig: () => config,
    getCouncilModelList: () => MODELS.filter((model) => !model.isBeta),
    getCouncilRuntimeTexts: () => ({
      comparisonToggle: 'Comparison',
      councilLocked: 'Council locked',
      searchEnabledNote: 'Search enabled',
      searchManualNotice: 'Search must be enabled manually'
    }),
    getCouncilTexts: () => ({
      consensus: 'Consensus',
      deliberation: 'Discussion',
      rawNotes: 'Raw',
      ready: 'Ready',
      required: 'Required',
      selectSynthesizer: 'Select synthesizer',
      title: 'Council',
      tooMany: 'Too many'
    }),
    getCouncilValidation: () => ({ message: 'Choose members', ok: overrides.valid ?? true }),
    getI18n: () => overrides.i18n || ({ en: { desc_a: 'Paid: $1', desc_b_tier_free: 'Free tier' } }),
    getFileInputContainer: () => document.querySelector('#file-input'),
    getIsCouncilRunning: () => overrides.isCouncilRunning ?? false,
    getModelApiId: (model) => model.id,
    getModelReasoningConfig: (model) => (model?.id === 'model-a' && !overrides.noReasoning ? REASONING : null),
    getModelRetirementLabel: () => '',
    getModelTiers: (model) => model.tier || [],
    getModelsByIds: (ids) => MODELS.filter((model) => ids.includes(model.id)),
    getProviderLabel: (provider) => provider.toUpperCase(),
    getReasoningEffortLabel: (value) => ({ low: 'Low', medium: 'Medium', high: 'High' }[value] || value),
    getSingleDocumentTranslatorModel: overrides.getSingleDocumentTranslatorModel || (() => null),
    hasCouncilWebSearchAccess: () => true,
    isImageConversation: () => Boolean(overrides.image),
    modelSupportsDocumentUpload: () => false,
    modelSupportsVision: (model) => model.provider === 'gemini',
    modelSupportsWebSearch: () => true,
    models: MODELS,
    normalizeConversationModel: () => MODELS[0],
    normalizeCouncilConfig: (value = {}) => ({ enabled: false, mode: 'consensus', participantModelIds: [], ...value }),
    normalizeReasoningEffort: (model, value) => (REASONING.options.includes(value) ? value : REASONING.defaultEffort),
    persistCouncilConfig: overrides.persistCouncilConfig || (async () => calls.push(['persistCouncilConfig'])),
    renderInputIndicators: () => calls.push(['renderInputIndicators']),
    updateInputState: () => calls.push(['updateInputState']),
    updateApiKeyWarningBadge: () => calls.push(['updateApiKeyWarningBadge']),
    getApiKeyForProvider: overrides.getApiKeyForProvider || (() => 'key'),
    renderSidebar: () => calls.push(['renderSidebar']),
    requestFrame: overrides.requestFrame || ((callback) => callback()),
    saveAppData: overrides.saveAppData || (async () => calls.push(['saveAppData'])),
    saveConfig: async () => calls.push(['saveConfig']),
    seedCouncilParticipants: (target) => {
      calls.push(['seedCouncilParticipants']);
      if (!target.council.participantModelIds?.length) target.council.participantModelIds = ['model-a'];
    },
    showCustomDialog: async (options) => { dialogs.push(options); return true; },
    ...(overrides.loadPhonePicker ? { loadPhonePicker: overrides.loadPhonePicker } : {}),
    showNotification: overrides.showNotification || ((message, type) => calls.push(['showNotification', message, type]))
  });
  return { calls, cleanup, config, conversation, document, lifecycle };
};

const settle = async () => {
  for (let index = 0; index < 4; index += 1) await Promise.resolve();
};

const singleConversation = (extra = {}) => ({
  archived: false,
  council: { enabled: false, mode: 'consensus', participantModelIds: [], synthesizerModelId: '' },
  isWebSearchEnabled: false,
  model: 'model-a',
  ...extra
});

test('the composer button names the model, or the council, and sits before the send controls', () => {
  const single = createHarness({ conversation: singleConversation() });
  try {
    single.lifecycle.renderCouncilControls();
    const container = single.document.querySelector('#model-council-control');
    assert.equal(container.nextElementSibling.id, 'voice');
    const trigger = container.querySelector('#model-picker-btn');
    assert.equal(trigger.querySelector('.mp-trigger-name').textContent, 'Model A · Gemini');
    assert.equal(trigger.querySelector('.mp-trigger-effort'), null, 'how deeply it thinks has its own button');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    const depth = container.querySelector('#model-depth-btn');
    assert.equal(depth.querySelector('.mp-depth-trigger-value').textContent, 'Medium');
    assert.equal(depth.textContent.trim(), 'Medium', 'the button says only the level, without a label');
    assert.match(depth.title, /Thinking: Medium/, 'the words are its tooltip');
    assert.equal(depth.nextElementSibling.id, 'model-depth-popover', 'with its own small panel');
    assert.equal(trigger.nextElementSibling.id, 'model-picker-popover');
  } finally {
    single.cleanup();
  }
  const council = createHarness();
  try {
    council.lifecycle.renderCouncilControls();
    const trigger = council.document.querySelector('#model-picker-btn');
    assert.equal(trigger.querySelector('.mp-trigger-name').textContent, 'Council · 1');
    assert.equal(trigger.querySelector('.mp-trigger-effort'), null);
    assert.equal(council.document.querySelector('#model-depth-btn'), null, 'a council has no single level to set');
  } finally {
    council.cleanup();
  }
});

test('a single model is chosen from one searchable list grouped by company, the one in use first', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    const panel = document.querySelector('#model-picker-popover');
    const titles = [...panel.querySelectorAll('.mp-group-title')].map((node) => node.textContent);
    assert.deepEqual(titles, ['Recent', 'Google', 'Model B', 'Vendor', 'Beta models'], 'the models used lately first, then by company');
    const rows = [...panel.querySelectorAll('[data-mp-model]')].map((node) => node.dataset.mpModel);
    assert.deepEqual(rows.sort(), ['beta-d', 'model-a', 'model-a', 'model-b', 'vendor/model-c'], 'a recent model is also in its company group');
    assert.equal(panel.querySelector('[data-mp-model="model-a"]').classList.contains('is-selected'), true);
    assert.match(panel.querySelector('[data-mp-model="model-a"]').textContent, /GEMINI · Vision · Search/);
    assert.doesNotMatch(panel.querySelector('[data-mp-model="model-a"]').textContent, /Paid/, 'two lines a row, so more models fit');
    assert.match(panel.querySelector('[data-mp-model="model-a"]').title, /Paid: \$1/, 'the price and notes are its tooltip');
    assert.match(panel.querySelector('[data-mp-model="model-b"]').textContent, /Free/);
    assert.match(panel.querySelector('[data-mp-model="model-b"]').title, /Free tier/);
    assert.equal(panel.querySelector('[data-mp-depth]'), null, 'the thinking control is not in the model list');
    assert.equal(panel.querySelector('[data-mp-search]').placeholder, 'Search models');
  } finally {
    cleanup();
  }
});

test('typing in the search box narrows the list and says so when nothing is left', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    const panel = document.querySelector('#model-picker-popover');
    const search = panel.querySelector('[data-mp-search]');
    search.value = 'model c';
    search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    const shown = [...panel.querySelectorAll('[data-mp-model]')].filter((row) => !row.hidden).map((row) => row.dataset.mpModel);
    assert.deepEqual(shown, ['vendor/model-c']);
    assert.equal(panel.querySelector('[data-mp-empty]').hidden, true);
    search.value = 'zzz';
    search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    assert.equal(panel.querySelector('[data-mp-empty]').hidden, false);
    assert.equal([...panel.querySelectorAll('[data-mp-group]')].every((group) => group.hidden), true);
  } finally {
    cleanup();
  }
});

test('while something is typed the rows stand in one list, best first, each model once, and the groups come back when it is cleared', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    const panel = document.querySelector('#model-picker-popover');
    const search = panel.querySelector('[data-mp-search]');
    const type = (value) => {
      search.value = value;
      search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    };
    type('model b');
    const scroller = panel.querySelector('[data-mp-scroll]');
    assert.equal(scroller.classList.contains('is-searching'), true);
    const visible = (id) => [...panel.querySelectorAll(`[data-mp-model="${id}"]`)].filter((row) => !row.hidden);
    assert.equal(visible('model-b').length, 1);
    assert.equal(visible('model-b')[0].style.order, '1', 'the best fit is the first of the list');
    type('model a');
    assert.equal(visible('model-a').length, 1, 'a model in two groups (recent and its company) shows once');
    type('');
    assert.equal(scroller.classList.contains('is-searching'), false);
    assert.equal(visible('model-a').length, 2, 'cleared, both places show it again');
    assert.equal(visible('model-b')[0].style.order, '');
  } finally {
    cleanup();
  }
});

test('going to another model and coming back leaves the level chosen for the first one where it was', async () => {
  const { cleanup, conversation, document, lifecycle } = createHarness({ conversation: singleConversation({ reasoningEffort: 'high' }) });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-model="model-b"]').click();
    await settle();
    assert.equal(conversation.reasoningEffort, undefined, 'the other model has no levels');
    assert.equal(conversation.reasoningEfforts['model-a'], 'high', 'the level it left is kept');
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-model="model-a"]').click();
    await settle();
    assert.equal(conversation.model, 'model-a');
    assert.equal(conversation.reasoningEffort, 'high', 'back on the first model: the level chosen for it');
  } finally {
    cleanup();
  }
});

test('choosing a model whose provider has no key shuts the box and says so at once, not at the first thing typed', async () => {
  const notices = [];
  const { calls, cleanup, conversation, document, lifecycle } = createHarness({
    conversation: singleConversation({}),
    getApiKeyForProvider: (provider) => (provider === 'gemini' ? 'key' : ''),
    i18n: { en: { modelNeedsKeyNotice: 'No key for "{model}"' } },
    showNotification: (message, type) => notices.push([message, type])
  });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-model="model-b"]').click();
    await settle();
    assert.equal(conversation.model, 'model-b');
    assert.ok(calls.some((call) => call[0] === 'updateInputState'), 'the box of the message is made again');
    assert.ok(calls.some((call) => call[0] === 'updateApiKeyWarningBadge'), 'so is the warning of the header');
    assert.deepEqual(notices, [['No key for "Model B"', 'warning']]);
    // A model whose provider has a key says nothing.
    notices.length = 0;
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-model="model-a"]').click();
    await settle();
    assert.deepEqual(notices, []);
  } finally {
    cleanup();
  }
});

test('choosing a model saves it with its default thinking level and closes the panel', async () => {
  const { calls, cleanup, config, conversation, document, lifecycle } = createHarness({ conversation: singleConversation({ reasoningEffort: 'high' }) });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), true);
    document.querySelector('[data-mp-model="model-b"]').click();
    await settle();
    assert.equal(conversation.model, 'model-b');
    assert.equal(conversation.provider, 'openrouter');
    assert.equal(conversation.reasoningEffort, undefined, 'a model without levels keeps none');
    assert.equal(config.lastUsedModel, 'model-b');
    assert.ok(calls.some(([name]) => name === 'saveAppData'));
    assert.ok(calls.some(([name]) => name === 'saveConfig'));
    assert.ok(calls.some(([name]) => name === 'renderInputIndicators'));
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), false);
  } finally {
    cleanup();
  }
});

test('a model that needs its terms accepted is chosen once they are, and remembered', async () => {
  const { cleanup, conversation, config, document, lifecycle } = createHarness({ conversation: singleConversation() });
  MODELS[1].requiresStealthTermsAcknowledgement = true;
  try {
    lifecycle.renderCouncilControls();
    const trigger = document.querySelector('#model-picker-btn');
    trigger.click();
    document.querySelector('[data-mp-model="model-b"]').click();
    await settle();
    assert.equal(conversation.model, 'model-b', 'the harness dialog accepts');
    assert.deepEqual(config.acknowledgedStealthModelTerms, ['model-b'], 'remembered so it is asked once');
  } finally {
    delete MODELS[1].requiresStealthTermsAcknowledgement;
    cleanup();
  }
});

test('a model of OpenCode Go that reads a PDF as it is is listed as reading files, not as getting them translated', () => {
  const original = { ...MODELS[1] };
  Object.assign(MODELS[1], { id: 'opencode-go/gemini-4-argon', provider: 'opencode-go' });
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    const row = document.querySelector('[data-mp-model="opencode-go/gemini-4-argon"]');
    assert.match(row.textContent, /Files/);
    assert.doesNotMatch(row.textContent, /Translated files/);
  } finally {
    Object.assign(MODELS[1], original);
    cleanup();
  }
});

test('a picture-making model is listed as generating or as editing, not with the words of the text models', () => {
  const originals = [{ ...MODELS[1] }, { ...MODELS[2] }];
  Object.assign(MODELS[1], { id: 'image/make', name: 'Maker', outputModality: 'image' });
  Object.assign(MODELS[2], { id: 'image/edit', name: 'Editor', outputModality: 'image', minImageReferences: 1 });
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    const make = document.querySelector('[data-mp-model="image/make"]');
    const edit = document.querySelector('[data-mp-model="image/edit"]');
    assert.match(make.textContent, /Image generation/);
    assert.doesNotMatch(make.textContent, /Image editing|Needs a picture|Files|Search/);
    assert.match(edit.textContent, /Image editing · Needs a picture/);
    assert.doesNotMatch(edit.textContent, /Image generation|Files|Search/);
  } finally {
    Object.assign(MODELS[1], originals[0]);
    Object.assign(MODELS[2], originals[1]);
    delete MODELS[1].outputModality;
    delete MODELS[2].outputModality;
    delete MODELS[2].minImageReferences;
    cleanup();
  }
});

test('a picture-making model shows how many pictures it makes at a time and how many reference pictures it takes, only what its registry knows', () => {
  const originals = [{ ...MODELS[1] }, { ...MODELS[2] }];
  Object.assign(MODELS[1], { id: 'image/many', name: 'Many', outputModality: 'image', maxImageCount: 6, maxImageReferences: 4 });
  Object.assign(MODELS[2], { id: 'image/one', name: 'One', outputModality: 'image', minImageReferences: 1, maxImageCount: 1, maxImageReferences: 8 });
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    const many = document.querySelector('[data-mp-model="image/many"]').textContent;
    const one = document.querySelector('[data-mp-model="image/one"]').textContent;
    assert.match(many, /Image generation/);
    assert.match(many, /1–6 per request/);
    assert.match(many, /References: 0–4/);
    assert.match(one, /Image editing · Needs a picture/);
    assert.match(one, /1 per request/);
    assert.doesNotMatch(one, /1–1/);
    assert.match(one, /References: 1–8/);
  } finally {
    Object.assign(MODELS[1], originals[0]);
    Object.assign(MODELS[2], originals[1]);
    for (const model of [MODELS[1], MODELS[2]]) for (const key of ['outputModality', 'minImageReferences', 'maxImageCount', 'maxImageReferences']) if (!(key in originals[model === MODELS[1] ? 0 : 1])) delete model[key];
    cleanup();
  }
});

test('a model of OpenCode Go that is not trusted with a PDF (the probe found it unstable) is still listed as getting files translated', () => {
  const original = { ...MODELS[1] };
  Object.assign(MODELS[1], { id: 'opencode-go/deepseek-v4-flash', provider: 'opencode-go' });
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation(), getSingleDocumentTranslatorModel: () => ({ id: 'translator' }) });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    assert.match(document.querySelector('[data-mp-model="opencode-go/deepseek-v4-flash"]').textContent, /Translated files/);
  } finally {
    Object.assign(MODELS[1], original);
    cleanup();
  }
});

test('a hidden test model (OpenCode Go) says what it is the first time, in its own words and with no terms page, and carries a tag in the list', async () => {
  const { cleanup, conversation, config, document, lifecycle } = createHarness({ conversation: singleConversation() });
  MODELS[1].hiddenModel = true;
  MODELS[1].requiresStealthTermsAcknowledgement = true;
  dialogs.length = 0;
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    assert.ok([...document.querySelectorAll('[data-mp-model="model-b"] .mp-tag')].some((tag) => tag.textContent === 'Test'), 'the list says it is a test model');
    document.querySelector('[data-mp-model="model-b"]').click();
    await settle();
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].title, 'Hidden test model');
    assert.match(dialogs[0].message, /hidden test model of OpenCode Go/);
    assert.equal('messageParts' in dialogs[0], false, 'no link to OpenRouter\'s terms');
    assert.equal(conversation.model, 'model-b');
    assert.deepEqual(config.acknowledgedStealthModelTerms, ['model-b']);
    // The second time nothing is asked.
    conversation.model = 'model-a';
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-model="model-b"]').click();
    await settle();
    assert.equal(dialogs.length, 1);
  } finally {
    delete MODELS[1].hiddenModel;
    delete MODELS[1].requiresStealthTermsAcknowledgement;
    cleanup();
  }
});

test('how deeply it thinks is a slider with a dot for each of the model\'s own levels: the thumb jumps from dot to dot, and the level is kept when it is let go', async () => {
  const { calls, cleanup, conversation, document, lifecycle } = createHarness({ conversation: singleConversation({ reasoningEffort: 'medium' }) });
  const buzzes = [];
  try {
    lifecycle.renderCouncilControls();
    Object.defineProperty(document.defaultView.navigator, 'vibrate', { configurable: true, value: (ms) => buzzes.push(ms) });
    const slider = document.querySelector('[data-mp-depth-input]');
    const wrap = document.querySelector('[data-mp-slider]');
    assert.equal(slider.type, 'range');
    assert.equal(slider.max, '2');
    assert.equal(slider.getAttribute('step'), '1', 'the browser puts the thumb on a level, never between');
    assert.equal(slider.value, '1');
    assert.equal(document.querySelectorAll('.mp-dot').length, 3, 'a dot for each level');
    assert.equal(document.querySelectorAll('.mp-dot.is-default').length, 1, 'the model\'s own default is marked');
    assert.equal(document.querySelector('[data-mp-depth-value]').textContent, 'Medium');
    assert.deepEqual([...document.querySelectorAll('.mp-depth-ends span')].map((node) => node.textContent), ['Faster', 'Smarter']);
    assert.equal(wrap.style.getPropertyValue('--mp-p'), '0.5000');

    // Moving: each dot passed is a step, named at once, and ticks where the device can.
    slider.value = '2';
    slider.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    assert.equal(Number(wrap.style.getPropertyValue('--mp-p')), 1);
    assert.equal(document.querySelector('[data-mp-depth-value]').textContent, 'High');
    assert.equal(document.querySelector('.mp-depth-trigger-value').textContent, 'High', 'the button in the composer follows the thumb while it is dragged');
    assert.equal(conversation.reasoningEffort, 'medium', 'nothing saved until it is let go');
    slider.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    assert.equal(buzzes.length, 1, 'one tick for the one step, none for staying on it');

    // Let go: that level is kept, and the panel is not redrawn under the thumb.
    const depthPanel = document.querySelector('#model-depth-popover');
    assert.ok(depthPanel.contains(slider), 'the slider is in the thinking panel');
    slider.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(conversation.reasoningEffort, 'high');
    assert.ok(calls.some(([name]) => name === 'saveAppData'));
    assert.equal(document.querySelector('.mp-depth-trigger-value').textContent, 'High');
    assert.equal(document.querySelector('#model-depth-popover'), depthPanel);

    slider.value = '0';
    slider.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    slider.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(conversation.reasoningEffort, 'low');
    assert.equal(document.querySelector('[data-mp-depth-value]').textContent, 'Low');
  } finally {
    cleanup();
  }
});

test('the arrow keys move the thinking slider one level at a time, and Home and End go to the ends', async () => {
  const { cleanup, conversation, document, lifecycle } = createHarness({ conversation: singleConversation({ reasoningEffort: 'medium' }) });
  try {
    lifecycle.renderCouncilControls();
    const slider = document.querySelector('[data-mp-depth-input]');
    const press = (key) => slider.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    press('ArrowRight');
    await settle();
    assert.equal(conversation.reasoningEffort, 'high');
    press('ArrowRight');
    await settle();
    assert.equal(conversation.reasoningEffort, 'high', 'stops at the last level');
    press('ArrowLeft');
    await settle();
    assert.equal(conversation.reasoningEffort, 'medium');
    press('Home');
    await settle();
    assert.equal(conversation.reasoningEffort, 'low');
    press('End');
    await settle();
    assert.equal(conversation.reasoningEffort, 'high');
    assert.equal(document.querySelector('[data-mp-depth-value]').textContent, 'High');
  } finally {
    cleanup();
  }
  const none = createHarness({ conversation: singleConversation(), noReasoning: true });
  try {
    none.lifecycle.renderCouncilControls();
    assert.equal(none.document.querySelector('[data-mp-depth]'), null, 'no slider for a model that has no levels');
  } finally {
    none.cleanup();
  }
});

test('switching to the council enables it with members chosen for you', async () => {
  const { calls, cleanup, conversation, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('[data-mp-tab="council"]').click();
    await settle();
    assert.equal(conversation.council.enabled, true);
    assert.ok(calls.some(([name]) => name === 'seedCouncilParticipants'));
    assert.ok(calls.some(([name]) => name === 'persistCouncilConfig'));
    assert.ok(calls.some(([name, message]) => name === 'showNotification' && message === 'Search must be enabled manually'));
    conversation.council.enabled = true;
    lifecycle.renderCouncilControls();
    document.querySelector('[data-mp-tab="single"]').click();
    await settle();
    assert.equal(conversation.council.enabled, false);
  } finally {
    cleanup();
  }
});

test('the council page shows members as removable tags, who combines them, and how they work', async () => {
  const { cleanup, conversation, document, lifecycle } = createHarness();
  conversation.council.participantModelIds = ['model-a', 'vendor/model-c'];
  try {
    lifecycle.renderCouncilControls();
    const panel = document.querySelector('#model-picker-popover');
    assert.deepEqual([...panel.querySelectorAll('.mp-chip-name')].map((node) => node.textContent), ['Model A · Gemini', 'Model C · OpenRouter']);
    assert.deepEqual([...panel.querySelectorAll('.mp-count')].map((node) => node.textContent), ['0/5', '2/4'], 'groups, then members');
    assert.match(panel.querySelector('[data-mp-open="combiner"]').textContent, /Model B/);
    assert.equal(panel.querySelector('[data-mp-mode="consensus"]').getAttribute('aria-checked'), 'true');
    assert.match(panel.querySelector('[data-mp-mode="deliberation"]').textContent, /Discussion/);
    assert.ok(panel.querySelector('[data-mp-open="members"]'), 'a way to add a model');
    assert.equal(panel.querySelector('.mp-status').textContent.startsWith('Ready'), true);

    panel.querySelector('[data-mp-remove="vendor/model-c"]').click();
    await settle();
    assert.deepEqual(conversation.council.participantModelIds, ['model-a']);
    document.querySelector('[data-mp-mode="deliberation"]').click();
    await settle();
    assert.equal(conversation.council.mode, 'deliberation');
  } finally {
    cleanup();
  }
});

test('members and the combining model are picked from the same searchable list', async () => {
  const { calls, cleanup, conversation, document, lifecycle } = createHarness();
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-open="members"]').click();
    let panel = document.querySelector('#model-picker-popover');
    assert.equal(panel.querySelector('.mp-view').dataset.mpView, 'members');
    assert.match(panel.querySelector('.mp-pick-title').textContent, /Choose members \(1\/4\)/);
    assert.equal(panel.querySelector('[data-mp-member="model-a"]').checked, true);
    const member = panel.querySelector('[data-mp-member="vendor/model-c"]');
    member.checked = true;
    member.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.deepEqual(conversation.council.participantModelIds, ['model-a', 'vendor/model-c']);
    assert.ok(calls.some(([name]) => name === 'persistCouncilConfig'));

    document.querySelector('[data-mp-back]').click();
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'main');
    document.querySelector('[data-mp-open="combiner"]').click();
    panel = document.querySelector('#model-picker-popover');
    assert.equal(panel.querySelector('[data-mp-combiner="model-b"]').checked, true);
    const combiner = panel.querySelector('[data-mp-combiner="vendor/model-c"]');
    combiner.checked = true;
    combiner.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(conversation.council.synthesizerModelId, 'vendor/model-c');
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'main', 'back on the council page once one is chosen');
  } finally {
    cleanup();
  }
});

test('a full council cannot take another member, and says so', async () => {
  const { calls, cleanup, conversation, document, lifecycle } = createHarness();
  conversation.council.participantModelIds = ['model-a', 'model-b', 'vendor/model-c', 'beta-d'];
  try {
    lifecycle.renderCouncilControls();
    assert.equal(document.querySelector('[data-mp-open="members"]'), null, 'nothing left to add');
    assert.equal([...document.querySelectorAll('.mp-count')].at(-1).textContent, '4/4');
    assert.equal(calls.length, 0);
  } finally {
    cleanup();
  }
});

test('the extra options are switches, and search only appears where the model can use it', async () => {
  const { cleanup, conversation, document, lifecycle } = createHarness();
  try {
    lifecycle.renderCouncilControls();
    const raw = document.querySelector('[data-mp-raw]');
    raw.checked = true;
    raw.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(conversation.council.showRawResponses, true);
    document.querySelector('[data-mp-comparison]').checked = true;
    document.querySelector('[data-mp-comparison]').dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(conversation.council.showComparisonTable, true);
    const search = document.querySelector('[data-mp-search-toggle]');
    search.checked = true;
    search.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(conversation.isWebSearchEnabled, true);
  } finally {
    cleanup();
  }
});

test('while the council runs nothing can be changed, and the panel says why', async () => {
  const { calls, cleanup, conversation, document, lifecycle } = createHarness({ isCouncilRunning: true });
  try {
    lifecycle.renderCouncilControls();
    const panel = document.querySelector('#model-picker-popover');
    assert.equal(panel.querySelector('.mp-status').textContent, 'The council is running. Changes wait until it finishes.');
    assert.equal(panel.querySelector('[data-mp-mode="deliberation"]').disabled, true);
    assert.equal(panel.querySelector('[data-mp-tab="single"]').disabled, true);
    const raw = panel.querySelector('[data-mp-raw]');
    raw.checked = true;
    raw.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(conversation.council.showRawResponses, false);
    assert.ok(calls.some(([name, message]) => name === 'showNotification' && message === 'Council locked'));
  } finally {
    cleanup();
  }
});

test('the council page is left out for image models and while Learning mode is on', () => {
  const image = createHarness({ conversation: singleConversation(), image: true });
  try {
    image.lifecycle.renderCouncilControls();
    assert.equal(image.document.querySelector('.mp-tabs'), null);
  } finally {
    image.cleanup();
  }
  const learning = createHarness({ conversation: singleConversation() });
  try {
    learning.config.isLearningMode = true;
    learning.lifecycle.renderCouncilControls();
    assert.equal(learning.document.querySelector('.mp-tabs'), null);
  } finally {
    learning.cleanup();
  }
});

test('a temporary chat has no council page, and the menu item does not turn one on', async () => {
  const { conversation, cleanup, document, lifecycle } = createHarness({ conversation: singleConversation({ retentionMode: 'ephemeral' }) });
  try {
    lifecycle.renderCouncilControls();
    assert.equal(document.querySelector('.mp-tabs'), null);
    await lifecycle.openModelPicker({ council: true });
    assert.equal(conversation.council.enabled, false);
    assert.equal(document.querySelector('[data-mp-tab="council"]'), null);
  } finally {
    cleanup();
  }
});

test('an archived conversation cannot change its model', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation({ archived: true }) });
  try {
    lifecycle.renderCouncilControls();
    assert.equal(document.querySelector('#model-picker-btn').disabled, true);
    assert.equal(document.querySelector('[data-mp-depth-input]').disabled, true);
  } finally {
    cleanup();
  }
});

test('the menu item opens the panel on the council page', async () => {
  const { conversation, cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    assert.equal(await lifecycle.openModelPicker({ council: true }), true);
    assert.equal(conversation.council.enabled, true);
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), true);
    assert.equal(document.querySelector('#model-picker-btn').getAttribute('aria-expanded'), 'true');
  } finally {
    cleanup();
  }
});

// On a phone (council-controls-phone.js): one button for the model and its level, a large slider behind it, and the list as a sheet. The sheet itself is a stand-in
// here (its styles cannot be loaded outside the build); the real one is in the browser tests of the sheet engine.
const onPhone = async ({ sheetAfter = 0, ...overrides } = {}) => {
  const sheets = [];
  const loadSheet = async () => (sheetAfter && await new Promise((resolve) => setTimeout(resolve, sheetAfter)), { openModelSheet: (options) => {
    const api = { options, open: true, refits: 0, refit() { this.refits += 1; }, close() { if (!this.open) return; this.open = false; options.onClose(); } };
    options.mount.append(options.body);
    sheets.push(api);
    return api;
  } });
  const harness = createHarness({ conversation: singleConversation({ reasoningEffort: 'medium' }), ...overrides,
    loadPhonePicker: async () => ({ createPhonePicker: (deps) => createPhonePicker({ ...deps, loadSheet }) }) });
  Object.defineProperty(harness.document.defaultView, 'innerWidth', { configurable: true, value: 393 });
  const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
  harness.lifecycle.renderCouncilControls();
  await wait();
  const $ = (selector) => harness.document.querySelector(selector);
  return { ...harness, sheets, wait, $, open: (selector) => Boolean($(selector)?.classList.contains('visible')) };
};

test('on a phone the level stands in the button of the model, which raises the slider; the name above the slider opens the list as a sheet', async () => {
  const { cleanup, conversation, sheets, wait, $, open, document } = await onPhone();
  try {
    assert.equal($('#model-picker-btn .mp-trigger-level').textContent, 'Medium');
    assert.equal($('#model-picker-btn .mp-trigger-name').textContent, 'Model A', 'no provider after the name: the list says it');
    assert.match($('#model-picker-btn').title, /Model A · Gemini/);
    $('#model-picker-btn').click();
    assert.deepEqual([open('#model-depth-popover'), open('#model-picker-popover')], [true, false], 'the slider first, not the list');
    assert.equal($('#model-picker-popover'), null, 'which is not drawn before it is asked for');
    assert.equal($('.mp-quick-title').textContent, 'Model AMedium');
    $('.mp-scrim').click();
    assert.equal(open('#model-depth-popover'), false, 'a press on the blurred page closes it');
    $('#model-picker-btn').click();
    $('#model-picker-btn').click();
    assert.equal(open('#model-depth-popover'), false, 'so does the button again');

    $('#model-picker-btn').click();
    $('.mp-quick-title').click();
    await wait();
    assert.equal(sheets.length, 1);
    assert.equal(open('#model-depth-popover'), false);
    assert.equal(sheets[0].options.body.querySelector('#model-picker-popover') !== null, true, 'the list is in the sheet');
    assert.equal(document.querySelectorAll('#model-picker-popover').length, 1);
    assert.equal(sheets[0].options.doneLabel, 'Done');
    sheets[0].options.body.querySelector('[data-mp-model="vendor/model-c"]').click();
    await settle();
    await wait();
    assert.equal(conversation.model, 'vendor/model-c', 'the picker answers from inside the sheet');
    assert.equal(sheets[0].open, false, 'and the sheet goes');
  } finally {
    cleanup();
  }
});

test('on a phone the thumb follows the finger between the dots and lands on the nearest level, without taking the keyboard away', async () => {
  const { cleanup, conversation, $, open, document, wait } = await onPhone();
  try {
    const win = document.defaultView;
    $('#model-picker-btn').click();
    const slider = $('[data-mp-slider]');
    const input = $('[data-mp-depth-input]');
    input.getBoundingClientRect = () => ({ left: 0, right: 220, width: 220, top: 0, bottom: 40, height: 40 });
    Object.defineProperty($('.mp-thumb'), 'offsetWidth', { configurable: true, value: 20 });
    const finger = (type, x) => slider.dispatchEvent(Object.assign(new win.Event(type, { bubbles: true, cancelable: true }), { pointerId: 1, clientX: x, button: 0 }));
    const press = new win.Event('mousedown', { bubbles: true, cancelable: true });
    slider.dispatchEvent(press);
    assert.equal(press.defaultPrevented, true, 'the focus stays in the message box');
    finger('pointerdown', 110);
    finger('pointermove', 180);
    assert.equal(slider.style.getPropertyValue('--mp-p'), '0.85', 'where the finger is, between two dots');
    assert.deepEqual([$('.mp-quick-level').textContent, $('.mp-trigger-level').textContent], ['High', 'High']);
    assert.equal(conversation.reasoningEffort, 'medium', 'nothing is kept while it is held');
    finger('pointerup', 180);
    await wait();
    assert.equal(conversation.reasoningEffort, 'high');
    assert.equal(slider.style.getPropertyValue('--mp-p'), '1.0000'.slice(0, slider.style.getPropertyValue('--mp-p').length));
    assert.equal(open('#model-depth-popover'), true, 'the slider stays until it is closed');
  } finally {
    cleanup();
  }
});

test('on a phone the list comes though something is drawn again while its sheet is still being loaded', async () => {
  const { cleanup, sheets, lifecycle, wait, $, document } = await onPhone({ sheetAfter: 250 });
  try {
    assert.equal(await lifecycle.openModelPicker({ council: true }), true);
    lifecycle.renderCouncilControls();
    await wait();
    assert.equal(sheets.length, 0);
    assert.equal(document.querySelectorAll('#model-picker-popover').length, 1);
    await new Promise((resolve) => setTimeout(resolve, 320));
    assert.equal(sheets.length, 1);
    assert.equal(sheets[0].options.body.hidden, false);
    assert.equal(sheets[0].open, true);
    assert.equal($('#model-picker-btn').getAttribute('aria-expanded'), 'true');
  } finally {
    cleanup();
  }
});

test('on a phone a model with no levels, and the council asked for from the "+" menu, go straight to the list', async () => {
  const { cleanup, sheets, lifecycle, wait, $ } = await onPhone({ noReasoning: true });
  try {
    assert.equal($('.mp-trigger-level'), null);
    $('#model-picker-btn').click();
    await wait();
    assert.equal(sheets.length, 1);
    sheets[0].close();
    await wait();
    assert.equal($('#model-picker-btn').getAttribute('aria-expanded'), 'false', 'closing the sheet closes the picker');
    assert.equal(await lifecycle.openModelPicker({ council: true }), true);
    await wait();
    assert.equal(sheets.length, 2);
    assert.ok(sheets[1].options.body.querySelector('[data-mp-remove], [data-mp-open="members"]'), 'the council page');
  } finally {
    cleanup();
  }
});

test('Escape clears a search, then closes the panel', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    const search = document.querySelector('[data-mp-search]');
    search.value = 'model c';
    search.dispatchEvent(new document.defaultView.Event('input', { bubbles: true }));
    const escape = () => search.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    escape();
    assert.equal(search.value, '');
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), true);
    escape();
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), false);
  } finally {
    cleanup();
  }
});

test('missing conversation clears the picker', () => {
  const missing = createHarness({ noConversation: true });
  try {
    missing.lifecycle.renderCouncilControls();
    assert.equal(missing.document.querySelector('#model-council-control').innerHTML, '<div class="mp-root"></div>');
  } finally {
    missing.cleanup();
  }
});

test('missing input controls remain a safe no-op boundary', () => {
  const lifecycle = createCouncilControlsLifecycle({
    document: {},
    getFileInputContainer: () => ({ parentElement: null })
  });
  assert.doesNotThrow(() => lifecycle.renderCouncilControls());
});

test('the button goes after the attach button where there is no send control to sit before, and the container is read lazily', () => {
  const { document, cleanup } = createDom(`
    <div id="first-controls"><div id="first-input"></div></div>
    <div id="second-controls"><div id="second-input"></div></div>
  `);
  let fileInputContainer = document.querySelector('#first-input');
  const lifecycle = createCouncilControlsLifecycle({
    document,
    getActiveConversation: () => null,
    getFileInputContainer: () => fileInputContainer
  });
  try {
    fileInputContainer = document.querySelector('#second-input');
    lifecycle.renderCouncilControls();
    lifecycle.renderCouncilControls();
    const container = document.querySelector('#model-council-control');
    assert.equal(container.previousElementSibling.id, 'second-input');
    assert.equal(document.querySelector('#first-controls #model-council-control'), null);
  } finally {
    cleanup();
  }
});

test('every word in the picker exists in all five languages', () => {
  assert.deepEqual([...MODEL_PICKER_LANGUAGES], ['zh-TW', 'en', 'fr', 'ru', 'es']);
  for (const language of MODEL_PICKER_LANGUAGES) {
    for (const key of MODEL_PICKER_TEXT_KEYS) {
      const text = modelPickerText(language, key, { n: 2, name: 'X', level: 'Y' });
      assert.notEqual(text, key, `${language} ${key}`);
      assert.doesNotMatch(text, /\{\w+\}/, `${language} ${key} has a placeholder left`);
    }
  }
  assert.notEqual(modelPickerText('zh-TW', 'tabCouncil'), modelPickerText('en', 'tabCouncil'));
});

test('the picker is written for the panel, not the old header menu, and stays clear of storage and providers', () => {
  const source = readSource('src/app/runtime/council/council-controls-lifecycle.js');
  assert.match(source, /\bgetFileInputContainer\b/);
  assert.doesNotMatch(source, /\belements\b/);
  for (const forbidden of ['TextDecoder', 'response.body', 'streamApiCall', 'indexedDB', 'localStorage', 'sessionStorage', 'virtual:legacy-app-runtime', 'vite.config', 'package.json', 'REFACTOR_PLAN']) {
    assert.equal(source.includes(forbidden), false, `source should not include ${forbidden}`);
  }
});

// The panel is redrawn by the submit cleanup after every message. That is skipped when
// nothing would change; these pin that it is skipped, and that it is not when something visible is.
test('an unchanged re-render reuses the existing panel instead of rebuilding it', () => {
  const { cleanup, document, lifecycle } = createHarness();
  try {
    lifecycle.renderCouncilControls();
    const container = document.querySelector('#model-council-control');
    const first = container.querySelector('#model-picker-popover');
    lifecycle.renderCouncilControls();
    lifecycle.renderCouncilControls();
    assert.equal(container.querySelector('#model-picker-popover'), first);
  } finally {
    cleanup();
  }
});

test('a change the user can see still rebuilds the panel', () => {
  const { cleanup, conversation, document, lifecycle } = createHarness();
  try {
    lifecycle.renderCouncilControls();
    const container = document.querySelector('#model-council-control');
    const first = container.querySelector('#model-picker-popover');
    conversation.council.enabled = false;
    lifecycle.renderCouncilControls();
    assert.notEqual(container.querySelector('#model-picker-popover'), first);
    assert.equal(container.querySelector('.mp-trigger').classList.contains('is-council'), false);
  } finally {
    cleanup();
  }
});

test('closing the panel from outside is picked up by the next render', () => {
  const { cleanup, document, lifecycle } = createHarness();
  try {
    lifecycle.renderCouncilControls();
    const container = document.querySelector('#model-council-control');
    container.querySelector('#model-picker-btn').click();
    const panel = container.querySelector('#model-picker-popover');
    assert.ok(panel.classList.contains('visible'));
    assert.equal(container.querySelector('#model-picker-btn').getAttribute('aria-expanded'), 'true');
    // closeAllPopovers strips the class straight off the node, without a render.
    panel.classList.remove('visible');
    lifecycle.renderCouncilControls();
    assert.equal(container.querySelector('#model-picker-btn').getAttribute('aria-expanded'), 'false');
    assert.equal(container.querySelector('#model-picker-popover').classList.contains('visible'), false);
    container.querySelector('#model-picker-btn').click();
    assert.equal(container.querySelector('#model-picker-popover').classList.contains('visible'), true, 'and it opens again');
  } finally {
    cleanup();
  }
});

// The page closes popovers on a click outside them by asking whether the clicked node is inside
// the picker. Opening the panel redraws it, which removes the clicked button first, so that
// question would answer "no" and shut the panel at once. The picker keeps such clicks to itself.
test('a click that redraws the panel does not reach the page\'s click-outside handler', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  const seen = [];
  try {
    lifecycle.renderCouncilControls();
    document.addEventListener('click', (event) => seen.push(event.target.id || event.target.className));
    document.querySelector('#model-picker-btn').click();
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), true);
    document.querySelector('[data-mp-tab="council"]');
    assert.deepEqual(seen, [], 'the page never sees the click');
  } finally {
    cleanup();
  }
});

// In a new chat the composer sits mid-screen, so the panel that opens upward from it has less
// room than its usual height; it must stay inside the window, with the list scrolling instead.
test('the panel is kept inside the window: no taller than the room above its button', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    const win = document.defaultView;
    Object.defineProperty(win, 'innerWidth', { configurable: true, value: 1200 });
    win.HTMLElement.prototype.getBoundingClientRect = function rect() {
      return { top: this.id === 'model-picker-btn' ? 500 : 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
    };
    lifecycle.renderCouncilControls();
    assert.equal(document.querySelector('#model-picker-popover').style.maxHeight, '476px');
    win.HTMLElement.prototype.getBoundingClientRect = function rect() {
      return { top: this.id === 'model-picker-btn' ? 900 : 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
    };
    document.querySelector('#model-picker-btn').click();
    assert.equal(document.querySelector('#model-picker-popover').style.maxHeight, '640px', 'never taller than the panel\'s usual height');
    Object.defineProperty(win, 'innerWidth', { configurable: true, value: 400 });
    win.dispatchEvent(new win.Event('resize'));
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('#model-picker-btn').click();
    assert.equal(document.querySelector('#model-picker-popover').style.maxHeight, '', 'a phone\'s sheet is sized by the stylesheet');
  } finally {
    cleanup();
  }
});

test('how deeply it thinks has its own button and panel, and only one of the two panels is open at a time', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation({ reasoningEffort: 'medium' }) });
  try {
    lifecycle.renderCouncilControls();
    const modelPanel = () => document.querySelector('#model-picker-popover');
    const depthPanel = () => document.querySelector('#model-depth-popover');
    assert.equal(depthPanel().classList.contains('visible'), false);
    document.querySelector('#model-depth-btn').click();
    assert.equal(depthPanel().classList.contains('visible'), true);
    assert.equal(modelPanel().classList.contains('visible'), false);
    assert.equal(document.querySelector('#model-depth-btn').getAttribute('aria-expanded'), 'true');
    assert.ok(depthPanel().querySelector('[data-mp-depth-input]'));
    assert.equal(depthPanel().querySelector('[data-mp-scroll]'), null, 'no model list in the small panel');

    document.querySelector('#model-picker-btn').click();
    assert.equal(modelPanel().classList.contains('visible'), true);
    assert.equal(depthPanel().classList.contains('visible'), false, 'opening one closes the other');
    document.querySelector('#model-depth-btn').click();
    document.querySelector('#model-depth-btn').click();
    assert.equal(depthPanel().classList.contains('visible'), false, 'and the button toggles it');
  } finally {
    cleanup();
  }
});

test('Escape closes the thinking panel and returns to its button', () => {
  const { cleanup, document, lifecycle } = createHarness({ conversation: singleConversation() });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-depth-btn').click();
    const slider = document.querySelector('[data-mp-depth-input]');
    slider.dispatchEvent(new document.defaultView.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    assert.equal(document.querySelector('#model-depth-popover').classList.contains('visible'), false);
    assert.equal(document.querySelector('#model-depth-btn').getAttribute('aria-expanded'), 'false');
  } finally {
    cleanup();
  }
});

test('the thinking button is left out where there is no level to set', () => {
  const none = createHarness({ conversation: singleConversation(), noReasoning: true });
  try {
    none.lifecycle.renderCouncilControls();
    assert.equal(none.document.querySelector('#model-depth-btn'), null);
    assert.equal(none.document.querySelector('#model-depth-popover'), null);
  } finally {
    none.cleanup();
  }
});

test('moving to another page of the panel eases in: forward from the right, back from the left, and single/council fades', async () => {
  const { cleanup, document, lifecycle } = createHarness();
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    assert.equal(document.querySelector('.mp-view').classList.contains('is-enter'), false, 'opening the panel is not a page change');
    document.querySelector('[data-mp-open="members"]').click();
    assert.equal(document.querySelector('.mp-view').classList.contains('is-enter'), true);
    document.querySelector('[data-mp-back]').click();
    assert.equal(document.querySelector('.mp-view').classList.contains('is-back'), true);
    document.querySelector('[data-mp-tab="single"]').click();
    await settle();
    assert.equal(document.querySelector('.mp-view').classList.contains('is-fade'), true);
    lifecycle.renderCouncilControls();
    assert.equal(document.querySelector('.mp-view').classList.contains('is-fade'), true, 'an unchanged redraw leaves it alone');
  } finally {
    cleanup();
  }
});

const groupHarness = (extra = {}) => {
  const harness = createHarness(extra);
  harness.config.councilGroups = extra.groups || [];
  harness.config.recentModelIds = extra.recent || [];
  return harness;
};

test('the current members and combiner can be saved as a group, which then shows as the one in use', async () => {
  const { calls, cleanup, config, conversation, document, lifecycle } = groupHarness();
  conversation.council.participantModelIds = ['model-a', 'vendor/model-c'];
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    assert.equal(document.querySelector('[data-mp-group-apply]'), null, 'no groups yet');
    document.querySelector('[data-mp-group-save]').click();
    await settle();
    assert.deepEqual(config.councilGroups, [{ id: 'group-1', name: 'Group 1', participantModelIds: ['model-a', 'vendor/model-c'], synthesizerModelId: 'model-b' }]);
    assert.ok(calls.some(([name]) => name === 'saveConfig'), 'kept with the settings');
    const chip = document.querySelector('[data-mp-group-apply="group-1"]');
    assert.equal(chip.textContent, 'Group 1');
    assert.equal(chip.classList.contains('is-active'), true, 'it is what the council is now');
    assert.match(chip.title, /Model A · Gemini, Model C · OpenRouter · Combined by Model B · OpenRouter/);
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), true, 'the panel stays open');
  } finally {
    cleanup();
  }
});

test('choosing a group sets the council to its members and combiner', async () => {
  const groups = [
    { id: 'g1', name: 'Fast', participantModelIds: ['model-b', 'vendor/model-c'], synthesizerModelId: 'model-a' },
    { id: 'g2', name: 'Deep', participantModelIds: ['model-a'], synthesizerModelId: null }
  ];
  const { calls, cleanup, conversation, document, lifecycle } = groupHarness({ groups });
  try {
    lifecycle.renderCouncilControls();
    assert.deepEqual([...document.querySelectorAll('[data-mp-group-apply]')].map((node) => node.textContent), ['Fast', 'Deep']);
    document.querySelector('[data-mp-group-apply="g1"]').click();
    await settle();
    assert.deepEqual(conversation.council.participantModelIds, ['model-b', 'vendor/model-c']);
    assert.equal(conversation.council.synthesizerModelId, 'model-a');
    assert.ok(calls.some(([name]) => name === 'persistCouncilConfig'));
    document.querySelector('[data-mp-group-apply="g2"]').click();
    await settle();
    assert.deepEqual(conversation.council.participantModelIds, ['model-a']);
    assert.equal(conversation.council.synthesizerModelId, 'model-a', 'a group with no combiner leaves the combiner as it was');
  } finally {
    cleanup();
  }
});

test('no more than five groups can be saved', async () => {
  const groups = Array.from({ length: 5 }, (_, index) => ({ id: `g${index}`, name: `G${index}`, participantModelIds: ['model-a'], synthesizerModelId: null }));
  const { cleanup, config, document, lifecycle } = groupHarness({ groups });
  try {
    lifecycle.renderCouncilControls();
    assert.equal(document.querySelector('[data-mp-group-save]'), null, 'no way to add a sixth');
    assert.equal(document.querySelector('.mp-count').textContent, '5/5');
    document.querySelector('[data-mp-open="groups"]').click();
    const add = document.querySelector('[data-mp-group-new]');
    assert.equal(add.disabled, true);
    assert.match(add.textContent, /Up to 5 groups/);
    assert.equal(config.councilGroups.length, 5);
  } finally {
    cleanup();
  }
});

test('the groups page renames a group, and an empty name goes back to its number', async () => {
  const groups = [{ id: 'g1', name: 'Fast', participantModelIds: ['model-b'], synthesizerModelId: 'model-a' }];
  const { cleanup, config, document, lifecycle } = groupHarness({ groups });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-open="groups"]').click();
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'groups');
    const name = document.querySelector('[data-mp-group-name="g1"]');
    assert.equal(name.value, 'Fast');
    assert.equal(name.getAttribute('maxlength'), '20');
    name.value = '  Careful review  ';
    name.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(config.councilGroups[0].name, 'Careful review');
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'groups', 'still on the groups page');
    const again = document.querySelector('[data-mp-group-name="g1"]');
    again.value = '   ';
    again.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(config.councilGroups[0].name, 'Group 1');
  } finally {
    cleanup();
  }
});

test('a group\'s members and combiner are picked from the same lists, and change the group, not the council', async () => {
  const groups = [{ id: 'g1', name: 'Fast', participantModelIds: ['model-b'], synthesizerModelId: null }];
  const { cleanup, config, conversation, document, lifecycle } = groupHarness({ groups });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-open="groups"]').click();
    document.querySelector('[data-mp-group-edit="g1"]').click();
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'members');
    assert.equal(document.querySelector('.mp-pick-title').textContent, 'Fast: choose members');
    assert.equal(document.querySelector('[data-mp-member="model-b"]').checked, true, 'the group\'s own members are ticked');
    assert.equal(document.querySelector('[data-mp-member="model-a"]').checked, false, 'not the council\'s');
    const member = document.querySelector('[data-mp-member="vendor/model-c"]');
    member.checked = true;
    member.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.deepEqual(config.councilGroups[0].participantModelIds, ['model-b', 'vendor/model-c']);
    assert.deepEqual(conversation.council.participantModelIds, ['model-a'], 'the council itself is untouched');

    document.querySelector('[data-mp-back]').click();
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'groups', 'back goes to the groups page');
    document.querySelector('[data-mp-group-edit-combiner="g1"]').click();
    assert.equal(document.querySelector('.mp-pick-title').textContent, 'Fast: choose the combiner');
    const combiner = document.querySelector('[data-mp-combiner="model-a"]');
    combiner.checked = true;
    combiner.dispatchEvent(new document.defaultView.Event('change', { bubbles: true }));
    await settle();
    assert.equal(config.councilGroups[0].synthesizerModelId, 'model-a');
    assert.equal(conversation.council.synthesizerModelId, 'model-b');
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'groups', 'back on the groups page once one is chosen');
    assert.match(document.querySelector('.mp-group-summary').textContent, /Model B · OpenRouter, Model C · OpenRouter · Combined by Model A · Gemini/);
  } finally {
    cleanup();
  }
});

test('a new group starts empty and opens on its members, and a group can be deleted', async () => {
  const groups = [{ id: 'group-1', name: 'Fast', participantModelIds: [], synthesizerModelId: null }];
  const { cleanup, config, document, lifecycle } = groupHarness({ groups });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-open="groups"]').click();
    assert.equal(document.querySelector('[data-mp-group-apply="group-1"]').disabled, true, 'nothing to apply while it has no members');
    document.querySelector('[data-mp-group-new]').click();
    await settle();
    assert.equal(config.councilGroups.length, 2);
    assert.equal(config.councilGroups[1].name, 'Group 1', 'the lowest number no group name uses');
    assert.equal(document.querySelector('.mp-view').dataset.mpView, 'members', 'ready to choose its members');
    document.querySelector('[data-mp-back]').click();
    document.querySelector('[data-mp-group-delete="group-1"]').click();
    await settle();
    assert.deepEqual(config.councilGroups.map((group) => group.id), ['group-2']);
  } finally {
    cleanup();
  }
});

test('the models used lately are offered first, three of them, in the single list and in the council lists', () => {
  const recent = ['vendor/model-c', 'model-b', 'model-a', 'beta-d'];
  const single = groupHarness({ conversation: singleConversation({ model: 'model-b' }), recent });
  try {
    single.lifecycle.renderCouncilControls();
    const group = single.document.querySelector('.mp-group');
    assert.equal(group.querySelector('.mp-group-title').textContent, 'Recent');
    assert.deepEqual([...group.querySelectorAll('[data-mp-model]')].map((row) => row.dataset.mpModel), ['model-b', 'vendor/model-c', 'model-a'], 'three, the one in use among them');
  } finally {
    single.cleanup();
  }
  const council = groupHarness({ recent });
  try {
    council.lifecycle.renderCouncilControls();
    council.document.querySelector('#model-picker-btn').click();
    council.document.querySelector('[data-mp-open="members"]').click();
    const first = council.document.querySelector('.mp-group');
    assert.equal(first.querySelector('.mp-group-title').textContent, 'Recent');
    assert.deepEqual([...first.querySelectorAll('[data-mp-member]')].map((row) => row.dataset.mpMember), ['vendor/model-c', 'model-b', 'model-a'], 'beta-d is not offered to a council');
  } finally {
    council.cleanup();
  }
});

test('choosing a model, and sending to models, keep them as the ones used lately', async () => {
  const { cleanup, config, conversation, document, lifecycle } = groupHarness({ conversation: singleConversation(), recent: ['model-a'] });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-model="vendor/model-c"]').click();
    await settle();
    assert.deepEqual(config.recentModelIds, ['vendor/model-c', 'model-a']);

    await lifecycle.noteConversationModels({ model: 'model-b', council: { enabled: false } });
    assert.deepEqual(config.recentModelIds, ['model-b', 'vendor/model-c', 'model-a']);
    await lifecycle.noteConversationModels({ model: 'x', council: { enabled: true, participantModelIds: ['model-a', 'vendor/model-c'], synthesizerModelId: 'model-b' } });
    assert.deepEqual(config.recentModelIds, ['model-a', 'vendor/model-c', 'model-b'], 'a council counts each member and the combiner');
    await lifecycle.noteConversationModels({ model: 'unknown-model', council: { enabled: false } });
    assert.deepEqual(config.recentModelIds, ['model-a', 'vendor/model-c', 'model-b'], 'a model that is not on offer is ignored');
    assert.equal(conversation.model, 'vendor/model-c');
  } finally {
    cleanup();
  }
});

// Saving writes every conversation and can take a while. Switching between a single model and the
// council must not wait for it: the page changes at once and the save starts after the painting.
test('switching between a single model and the council is drawn at once, while the save is still to come', async () => {
  const frames = [];
  const started = [];
  const { calls, cleanup, conversation, document, lifecycle } = createHarness({
    conversation: singleConversation(),
    requestFrame: (callback) => frames.push(callback),
    persistCouncilConfig: () => {
      started.push('save');
      return new Promise(() => {});
    }
  });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-tab="council"]').click();
    assert.equal(conversation.council.enabled, true);
    assert.ok(document.querySelector('[data-mp-open="combiner"]'), 'the council page is already there');
    assert.ok(calls.some(([name]) => name === 'renderInputIndicators'), 'and its tag');
    assert.deepEqual(started, [], 'the save has not started while the page is being drawn');
    while (frames.length) frames.shift()();
    assert.deepEqual(started, ['save'], 'it starts once the drawing is painted');

    document.querySelector('[data-mp-tab="single"]').click();
    assert.equal(conversation.council.enabled, false);
    assert.ok(document.querySelector('[data-mp-search]'), 'back on the single-model page, with the save of the first switch still not finished');
    await settle();
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), true, 'the panel stays open throughout');
  } finally {
    cleanup();
  }
});

test('a save that fails is reported, not thrown into the page', async () => {
  const errors = [];
  const original = console.error;
  console.error = (...args) => errors.push(args);
  const { cleanup, document, lifecycle } = createHarness({
    conversation: singleConversation(),
    persistCouncilConfig: async () => { throw new Error('disk full'); }
  });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-tab="council"]').click();
    await settle();
    assert.ok(document.querySelector('[data-mp-open="combiner"]'), 'the page still shows the change');
    assert.equal(errors.length, 1);
  } finally {
    console.error = original;
    cleanup();
  }
});

test('choosing a model closes the panel at once, and its save is not waited for', async () => {
  const frames = [];
  const saved = [];
  const { cleanup, conversation, document, lifecycle } = createHarness({
    conversation: singleConversation(),
    requestFrame: (callback) => frames.push(callback),
    saveAppData: () => {
      saved.push('data');
      return new Promise(() => {});
    }
  });
  try {
    lifecycle.renderCouncilControls();
    document.querySelector('#model-picker-btn').click();
    document.querySelector('[data-mp-model="model-b"]').click();
    await settle();
    assert.equal(conversation.model, 'model-b');
    assert.equal(document.querySelector('#model-picker-popover').classList.contains('visible'), false, 'closed before anything is saved');
    assert.deepEqual(saved, []);
    while (frames.length) frames.shift()();
    assert.deepEqual(saved, ['data'], 'saved after the painting');
  } finally {
    cleanup();
  }
});
