import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createSettingsApiKeyControls } from '../src/app/runtime/settings/settings-api-key-controls.js';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);
const readSource = (path) => readFileSync(projectFile(path), 'utf8');

function createElement(id = '') {
  const listeners = {};
  const wrapper = {
    children: [],
    inserted: [],
    classList: {
      values: new Set(),
      add(name) { this.values.add(name); },
      contains(name) { return this.values.has(name); }
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    insertAdjacentElement(position, child) {
      this.inserted.push([position, child]);
      return child;
    }
  };
  return {
    id,
    value: '',
    dataset: {},
    listeners,
    wrapper,
    type: '',
    className: '',
    innerHTML: '',
    textContent: '',
    title: '',
    attributes: {},
    classList: {
      add() {},
      contains() { return false; }
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    getAttribute(name) {
      return this.attributes[name];
    },
    addEventListener(type, handler) {
      listeners[type] = handler;
    },
    closest(selector) {
      return selector === 'div' ? wrapper : null;
    }
  };
}

function createHarness(overrides = {}) {
  const calls = [];
  const elements = {
    geminiApiKeyInput: createElement('gemini-api-key-input'),
    openrouterApiKeyInputAll: createElement('openrouter-api-key-input-all'),
    nvidiaApiKeyInput: createElement('nvidia-api-key-input'),
    tavilyApiKeyInput: createElement('tavily-api-key-input')
  };
  const document = {
    created: [],
    byId: new Map(),
    createElement(tagName) {
      const element = createElement();
      element.tagName = tagName;
      this.created.push(element);
      return element;
    },
    getElementById(id) {
      return this.byId.get(id) || null;
    }
  };
  const controls = createSettingsApiKeyControls({
    document,
    elements,
    getApiKeyForProvider: (provider) => `${provider}-secret-value-abcd`,
    setApiKeyForProvider: (provider, value) => calls.push(['setApiKeyForProvider', provider, value]),
    mergeSensitiveApiKeys: (apiKeys) => calls.push(['mergeSensitiveApiKeys', apiKeys]),
    clearSensitiveApiKeys: async () => calls.push('clearSensitiveApiKeys'),
    saveSensitiveConfig: async () => calls.push('saveSensitiveConfig'),
    ...overrides.dependencies
  });
  return { controls, calls, elements, document };
}

test('module exports createSettingsApiKeyControls and imports inertly', () => {
  assert.equal(typeof createSettingsApiKeyControls, 'function');
  const source = readSource('src/app/runtime/settings/settings-api-key-controls.js');

  assert.doesNotMatch(source, /legacy-runtime\/fragments|virtual:legacy-app-runtime|runtime-entry|legacy-core\.js/);
});

test('factory validates required dependencies', () => {
  assert.throws(
    () => createSettingsApiKeyControls(),
    /missing dependencies/
  );
});

test('prepareApiKeyInputsForSettings displays masked values without raw stored keys', () => {
  const { controls, elements } = createHarness();

  controls.prepareApiKeyInputsForSettings();

  assert.notEqual(elements.geminiApiKeyInput.value, 'gemini-secret-value-abcd');
  assert.match(elements.geminiApiKeyInput.value, /\*+/);
  assert.equal(JSON.stringify(elements.geminiApiKeyInput.dataset).includes('gemini-secret-value-abcd'), false);
});

test('unchanged masked placeholder produces no sensitive write', async () => {
  const { controls, calls } = createHarness();

  controls.prepareApiKeyInputsForSettings();
  await controls.persistApiKeyInputIntents();

  assert.deepEqual(calls, []);
});

test('typed new key writes the sensitive store through the provider callback', async () => {
  const { controls, calls, elements } = createHarness();

  controls.prepareApiKeyInputsForSettings();
  elements.geminiApiKeyInput.value = 'new-gemini-key';
  elements.geminiApiKeyInput.listeners.input();
  await controls.persistApiKeyInputIntents();

  assert.deepEqual(calls, [
    ['setApiKeyForProvider', 'gemini', 'new-gemini-key'],
    'saveSensitiveConfig'
  ]);
});

test('cleared input writes an empty key for that provider', async () => {
  const { controls, calls, elements } = createHarness();

  controls.prepareApiKeyInputsForSettings();
  elements.tavilyApiKeyInput.value = '';
  elements.tavilyApiKeyInput.listeners.input();
  await controls.persistApiKeyInputIntents();

  assert.deepEqual(calls, [
    ['setApiKeyForProvider', 'tavily', ''],
    'saveSensitiveConfig'
  ]);
});

test('clear single provider button clears the matching provider and saves', async () => {
  const { controls, calls, elements } = createHarness();

  controls.ensureApiKeyInputSecurityControls();
  const clearButton = elements.geminiApiKeyInput.wrapper.children.find(child => child.className === 'api-key-clear-btn');
  await clearButton.listeners.click({ preventDefault() {} });

  assert.deepEqual(calls, [
    ['setApiKeyForProvider', 'gemini', ''],
    'saveSensitiveConfig'
  ]);
  assert.equal(elements.geminiApiKeyInput.value, '');
  assert.equal(JSON.stringify(elements.geminiApiKeyInput.dataset).includes('secret-value'), false);
});

test('visibility button reveals stored API key without placing raw key in dataset', () => {
  const { controls, elements } = createHarness();

  controls.prepareApiKeyInputsForSettings();
  const visibilityButton = elements.geminiApiKeyInput.wrapper.children.find(child => child.className === 'api-key-visibility-btn');
  visibilityButton.listeners.click({ preventDefault() {} });

  assert.equal(elements.geminiApiKeyInput.type, 'text');
  assert.equal(elements.geminiApiKeyInput.value, 'gemini-secret-value-abcd');
  assert.equal(visibilityButton.getAttribute('aria-pressed'), 'true');
  assert.equal(JSON.stringify(elements.geminiApiKeyInput.dataset).includes('gemini-secret-value-abcd'), false);

  visibilityButton.listeners.click({ preventDefault() {} });

  assert.equal(elements.geminiApiKeyInput.type, 'password');
  assert.notEqual(elements.geminiApiKeyInput.value, 'gemini-secret-value-abcd');
  assert.match(elements.geminiApiKeyInput.value, /\*+/);
});

test('visibility button keeps a newly typed API key editable and persistable', async () => {
  const { controls, calls, elements } = createHarness();

  controls.prepareApiKeyInputsForSettings();
  elements.geminiApiKeyInput.value = 'new-gemini-key';
  elements.geminiApiKeyInput.listeners.input();
  const visibilityButton = elements.geminiApiKeyInput.wrapper.children.find(child => child.className === 'api-key-visibility-btn');
  visibilityButton.listeners.click({ preventDefault() {} });
  visibilityButton.listeners.click({ preventDefault() {} });
  await controls.persistApiKeyInputIntents();

  assert.equal(elements.geminiApiKeyInput.type, 'password');
  assert.equal(elements.geminiApiKeyInput.value, 'new-gemini-key');
  assert.deepEqual(calls, [
    ['setApiKeyForProvider', 'gemini', 'new-gemini-key'],
    'saveSensitiveConfig'
  ]);
});

test('clear all button clears all providers and saves', async () => {
  const { controls, calls, elements } = createHarness();

  controls.prepareApiKeyInputsForSettings();
  const clearAllButton = elements.tavilyApiKeyInput.wrapper.inserted[0][1];
  await clearAllButton.listeners.click({ preventDefault() {} });

  assert.deepEqual(calls, [
    'clearSensitiveApiKeys',
    'saveSensitiveConfig'
  ]);
  assert.equal(elements.geminiApiKeyInput.value, '');
  assert.equal(elements.openrouterApiKeyInputAll.value, '');
  assert.equal(elements.nvidiaApiKeyInput.value, '');
  assert.equal(elements.tavilyApiKeyInput.value, '');
});

test('preparing the page again keeps a key that was typed and is not stored yet, and a key that was cleared and is not stored yet', async () => {
  const { controls, calls, elements } = createHarness();

  controls.prepareApiKeyInputsForSettings();
  elements.geminiApiKeyInput.value = 'typed-before-the-second-prepare';
  elements.geminiApiKeyInput.listeners.input();
  elements.tavilyApiKeyInput.value = '';
  elements.tavilyApiKeyInput.listeners.input();
  controls.prepareApiKeyInputsForSettings();

  assert.equal(elements.geminiApiKeyInput.value, 'typed-before-the-second-prepare');
  assert.equal(elements.tavilyApiKeyInput.value, '');
  await controls.persistApiKeyInputIntents();
  assert.deepEqual(calls, [
    ['setApiKeyForProvider', 'gemini', 'typed-before-the-second-prepare'],
    ['setApiKeyForProvider', 'tavily', ''],
    'saveSensitiveConfig'
  ]);
});

test('once a typed key is stored, preparing the page again masks it', async () => {
  const stored = {};
  const { controls, elements } = createHarness({ dependencies: { getApiKeyForProvider: (provider) => stored[provider] ?? `${provider}-secret-value-abcd`, setApiKeyForProvider: (provider, value) => { stored[provider] = value; } } });

  controls.prepareApiKeyInputsForSettings();
  elements.geminiApiKeyInput.value = 'typed-and-saved-key-1234';
  elements.geminiApiKeyInput.listeners.input();
  await controls.persistApiKeyInputIntents();
  controls.prepareApiKeyInputsForSettings();

  assert.notEqual(elements.geminiApiKeyInput.value, 'typed-and-saved-key-1234');
  assert.match(elements.geminiApiKeyInput.value, /\*+/);
});

// A store that keeps what is given, and the event the cloud sync and the unlock of the sync vault raise when keys arrive.
function createArrivingHarness() {
  const stored = {};
  const heard = [];
  const harness = createHarness({
    dependencies: {
      getApiKeyForProvider: (provider) => stored[provider] || '',
      setApiKeyForProvider: (provider, value) => { stored[provider] = value; }
    }
  });
  harness.document.defaultView = { addEventListener: (name, handler) => { if (name === 'astra:cloud-sensitive-config') heard.push(handler); } };
  const controls = createSettingsApiKeyControls({
    document: harness.document,
    elements: harness.elements,
    getApiKeyForProvider: (provider) => stored[provider] || '',
    setApiKeyForProvider: (provider, value) => { stored[provider] = value; },
    mergeSensitiveApiKeys: () => {},
    clearSensitiveApiKeys: async () => { for (const provider of Object.keys(stored)) stored[provider] = ''; },
    saveSensitiveConfig: async () => {}
  });
  const arrive = async (keys) => { Object.assign(stored, keys); heard.forEach((handler) => handler()); await null; };
  return { controls, elements: harness.elements, stored, arrive };
}

test('keys that arrive after the fields were filled are shown in them', async () => {
  const { controls, elements, arrive } = createArrivingHarness();
  controls.prepareApiKeyInputsForSettings();
  assert.equal(elements.geminiApiKeyInput.value, '');

  await arrive({ gemini: 'from-the-cloud-abcd' });

  assert.match(elements.geminiApiKeyInput.value, /\*+/);
  assert.equal(elements.geminiApiKeyInput.dataset.apiKeyDirty, 'false');
});

test('a field that is being typed in is not replaced by keys that arrive', async () => {
  const { controls, elements, arrive } = createArrivingHarness();
  controls.prepareApiKeyInputsForSettings();
  elements.geminiApiKeyInput.value = 'half-typed';
  elements.geminiApiKeyInput.listeners.input();

  await arrive({ gemini: 'from-the-cloud-abcd' });

  assert.equal(elements.geminiApiKeyInput.value, 'half-typed');
});

test('a key typed and saved here follows a newer one, and is not written back over it', async () => {
  const { controls, elements, stored, arrive } = createArrivingHarness();
  controls.prepareApiKeyInputsForSettings();
  elements.geminiApiKeyInput.value = 'typed-on-this-device';
  elements.geminiApiKeyInput.listeners.input();
  await controls.persistApiKeyInputIntents();

  await arrive({ gemini: 'changed-on-another-device' });
  await controls.persistApiKeyInputIntents();

  assert.equal(stored.gemini, 'changed-on-another-device');
  assert.notEqual(elements.geminiApiKeyInput.value, 'typed-on-this-device');
});

test('a key cleared here does not clear the one that is given again later', async () => {
  const { controls, elements, stored, arrive } = createArrivingHarness();
  stored.gemini = 'first-key-abcdefgh';
  controls.prepareApiKeyInputsForSettings();
  const clearButton = elements.geminiApiKeyInput.wrapper.children.find((child) => child.className === 'api-key-clear-btn');
  await clearButton.listeners.click({ preventDefault() {} });

  await arrive({ gemini: 'given-again-elsewhere' });
  await controls.persistApiKeyInputIntents();

  assert.equal(stored.gemini, 'given-again-elsewhere');
  assert.match(elements.geminiApiKeyInput.value, /\*+/);
});
