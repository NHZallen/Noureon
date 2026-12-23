import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createImportExportLifecycle } from '../src/app/runtime/features/import-export-lifecycle.js';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);
const readSource = (path) => readFileSync(projectFile(path), 'utf8');

function createClassList() {
  const classes = new Set();
  return {
    add: (...names) => names.forEach((name) => classes.add(name)),
    remove: (...names) => names.forEach((name) => classes.delete(name)),
    contains: (name) => classes.has(name)
  };
}

function createElement(id = '') {
  return {
    id,
    checked: false,
    classList: createClassList(),
    disabled: false,
    files: [],
    href: '',
    style: {},
    textContent: '',
    value: '',
    appendChild(child) {
      this.child = child;
    },
    click() {
      this.clicked = true;
    },
    removeChild(child) {
      if (this.child === child) this.child = null;
    },
    listeners: {},
    addEventListener(name, handler) {
      (this.listeners[name] ||= []).push(handler);
    }
  };
}

function createHarness({
  currentUser = { username: 'alice', passwordKdf: 'PBKDF2-SHA-256' },
  config = {
    uiLanguage: 'en',
    apiKeys: { keep: 'yes' },
    defaultModel: 'model-a',
    theme: 'dark',
    modelSettings: [],
    autoNaming: true,
    enableAutoWebSearch: false,
    uiTheme: {},
    aiDefaultLanguage: 'en',
    isLearningMode: false
  },
  conversations = [],
  folders = [],
  astras = [],
  personalMemories = [],
  sensitiveApiKeys = { ...(config.apiKeys || {}) },
  vaultRecord = { version: 1, salt: 'vault-salt' },
  vaultUnlocked = true,
  promptResponses = ['sync-password'],
  importFile,
  confirmAnswer = null,
  failOnce = '',
  savePicker = null
} = {}) {
  const calls = [];
  const saver = (name) => async () => {
    calls.push([name]);
    if (failOnce !== name) return;
    failOnce = '';
    throw new Error('disk full');
  };
  const confirmOptions = [];
  const elements = {
    exportHistoryCheck: createElement('exportHistoryCheck'),
    exportAstrasCheck: createElement('exportAstrasCheck'),
    exportSettingsCheck: createElement('exportSettingsCheck'),
    exportMemoryCheck: createElement('exportMemoryCheck'),
    exportDataBtn: createElement('exportDataBtn'),
    confirmExportBtn: createElement('confirmExportBtn'),
    exportDataModal: createElement('exportDataModal'),
    importFileInput: createElement('importFileInput'),
    importProgressContainer: createElement('importProgressContainer'),
    importProgressBar: createElement('importProgressBar'),
    importStatusText: createElement('importStatusText'),
    importPercentage: createElement('importPercentage'),
    importWarningText: createElement('importWarningText'),
    confirmImportBtn: createElement('confirmImportBtn'),
    importDataModal: createElement('importDataModal')
  };
  elements.confirmExportBtn.textContent = 'Export';
  elements.confirmImportBtn.textContent = 'Import';
  if (importFile) elements.importFileInput.files = [importFile];

  const documentBody = createElement('body');
  const document = {
    body: documentBody,
    createElement: (tagName) => createElement(tagName),
    getElementById: (id) => {
      if (id === 'export-api-check') return elements.exportApiCheck;
      return elements[id] ?? createElement(id);
    }
  };
  elements.exportApiCheck = createElement('export-api-check');

  class FakeFile {
    constructor(parts, name, options) {
      this.parts = parts;
      this.name = name;
      this.options = options;
      calls.push(['File', name, options.type]);
    }
  }

  class FakeJSZip {
    constructor() {
      this.files = {};
      FakeJSZip.instances.push(this);
    }

    folder(name) {
      calls.push(['zipFolder', name]);
      return {
        file: (fileName, content, options) => {
          calls.push(['zipFolderFile', name, fileName, options?.base64 === true]);
          this.files[`${name}/${fileName}`] = content;
        }
      };
    }

    file(name, content) {
      if (content === undefined) return this.files[name] ?? null;
      calls.push(['zipFile', name]);
      this.files[name] = {
        async async(format) {
          if (format === 'string') return content;
          if (format === 'base64') return content;
          return content;
        }
      };
      return this;
    }

    async generateAsync(options) {
      calls.push(['zipGenerate', options.type, options.compression]);
      return { kind: 'blob', files: this.files };
    }

    static async loadAsync(file) {
      calls.push(['zipLoad', file.name]);
      const zip = new FakeJSZip();
      zip.files['data.json'] = {
        async async() {
          return file.content;
        }
      };
      return zip;
    }
  }
  FakeJSZip.instances = [];

  const lifecycle = createImportExportLifecycle({
    document,
    window: savePicker ? { showSaveFilePicker: savePicker } : {},
    navigator: { userAgent: 'Desktop' },
    URL: {
      createObjectURL: (blob) => {
        calls.push(['createObjectURL', blob.kind]);
        return 'blob:url';
      },
      revokeObjectURL: (url) => calls.push(['revokeObjectURL', url])
    },
    File: FakeFile,
    JSZip: FakeJSZip,
    elements,
    getCurrentUser: () => currentUser,
    getConfig: () => config,
    getSensitiveApiKeys: () => sensitiveApiKeys,
    mutateConfig: (mutator) => {
      calls.push(['mutateConfig']);
      if (typeof mutator === 'function') return mutator(config);
      Object.assign(config, mutator);
      return config;
    },
    mergeSensitiveApiKeys: (apiKeys) => {
      calls.push(['mergeSensitiveApiKeys']);
      Object.assign(sensitiveApiKeys, apiKeys);
      return sensitiveApiKeys;
    },
    getConversations: () => conversations,
    getFolders: () => folders,
    getAstras: () => astras,
    getPersonalMemories: () => personalMemories,
    replaceAllAppData: (next) => {
      calls.push(['replaceAllAppData']);
      conversations = next.conversations;
      folders = next.folders;
      astras = next.astras;
      personalMemories = next.personalMemories;
      return { conversations, folders, astras, personalMemories };
    },
    replaceFolders: (next) => {
      calls.push(['replaceFolders']);
      folders = next;
      return folders;
    },
    replacePersonalMemories: (next) => {
      calls.push(['replacePersonalMemories']);
      personalMemories = next;
      return personalMemories;
    },
    saveAppData: saver('saveAppData'),
    saveConfig: saver('saveConfig'),
    saveSensitiveConfig: saver('saveSensitiveConfig'),
    processInChunks: async (items, processFn, chunkSize, onProgress) => {
      for (let index = 0; index < items.length; index += 1) {
        await processFn(items[index]);
        onProgress?.(index + 1, items.length);
      }
    },
    getBackupUsername: (rawData) => rawData?.backup_identity?.username || '',
    compressImage: async (data, mimeType) => ({ data, mimeType, ext: 'png' }),
    applyUiTheme: () => calls.push(['applyUiTheme']),
    applyLanguage: (language) => calls.push(['applyLanguage', language]),
    loadChat: (id) => calls.push(['loadChat', id]),
    startNewChat: () => calls.push(['startNewChat']),
    showCustomConfirm: async (message, title, options) => {
      calls.push(['confirm', message, title]);
      confirmOptions.push(options || {});
      return confirmAnswer ? confirmAnswer(message, title, options) : true;
    },
    showCustomPrompt: async (message, title, inputType) => {
      calls.push(['prompt', message, title, inputType]);
      return promptResponses.shift() ?? null;
    },
    showNotification: (message, type) => calls.push(['notification', type, message]),
    toggleModal: (element, open) => calls.push(['toggleModal', element.id, open]),
    getOutputMode: () => 'normal',
    resolveSearchSetupSettingsModal: () => calls.push(['resolveSearchSetupSettingsModal']),
    randomUUID: () => '12345678-1234-1234-1234-123456789abc',
    storage: {},
    syncVault: {
      readRecord: async () => vaultRecord,
      getUnlockedKey: () => vaultUnlocked ? { id: 'unlocked-key' } : null,
      unlockRecord: async (password) => {
        if (password !== 'sync-password') throw new Error('Incorrect sync vault password.');
        return { id: 'password-key' };
      },
      encryptPayload: async () => ({ version: 1, algorithm: 'AES-GCM', ciphertext: 'encrypted-api-keys' }),
      decryptPayload: async () => ({ apiKeys: { restored: 'restored-secret' } })
    },
    i18n: {
      en: {
        confirmAndImport: 'Confirm and import',
        exportFailed: 'Export failed',
        exportSuccess: 'Export success',
        exportApiKeysWarning: 'Localized encrypted export warning',
        exportApiKeysWarningTitle: 'Localized export title',
        importConfirmation: 'Confirm',
        importFailed: 'Import failed',
        importSuccess: 'Import success',
        importUserMismatch: 'Mismatch {backupUser} {currentUser}',
        importUserMismatchTitle: 'Mismatch',
        importOverwriteWarning: 'Overwrite',
        selectDataToExportNotice: 'Select data',
        selectFileError: 'Select file'
      }
    },
    delay: async (ms) => calls.push(['delay', ms])
  });

  return {
    calls,
    confirmOptions,
    config,
    get sensitiveApiKeys() {
      return sensitiveApiKeys;
    },
    document,
    elements,
    FakeJSZip,
    get astras() {
      return astras;
    },
    get conversations() {
      return conversations;
    },
    lifecycle
  };
}

test('factory exports the normal import/export lifecycle API', () => {
  const { lifecycle } = createHarness();

  assert.equal(typeof lifecycle.handleExport, 'function');
  assert.equal(typeof lifecycle.performImport, 'function');
  assert.equal(typeof lifecycle.handleImport, 'function');
});

test('performImport accepts legacy backups that store Nouras under the astras field', async () => {
  const harness = createHarness();
  const { calls, config, lifecycle } = harness;

  await lifecycle.performImport({
    conversations: [{ id: 'conv-1' }],
    folders: [{ id: 'folder-1' }],
    astras: [{ id: 'astra-1' }],
    personalMemories: [{ id: 'memory-1' }],
    settings: { theme: 'light' },
    apiKeys: { imported: 'key' }
  });

  assert.deepEqual(calls.map((call) => call[0]), [
    'replaceAllAppData',
    'saveAppData',
    'mutateConfig',
    'mergeSensitiveApiKeys',
    'saveSensitiveConfig',
    'saveConfig'
  ]);
  assert.equal('theme' in config, false);
  assert.deepEqual(harness.astras, [{ id: 'astra-1' }]);
  assert.deepEqual(config.apiKeys, { keep: 'yes' });
  assert.deepEqual(harness.sensitiveApiKeys, { keep: 'yes', imported: 'key' });
});

test('handleImport validates, confirms, replaces and saves the lists, then the settings and the keys, before UI handoffs', async () => {
  const rawData = {
    backup_identity: { username: 'alice' },
    conversations: [
      { id: 'conv-1', messages: [] },
      { id: 'temporary', retentionMode: 'ephemeral', messages: [{ role: 'user', parts: [{ text: 'private' }] }] }
    ],
    folders: [{ id: 'folder-1' }],
    astras: [{ id: 'astra-1' }],
    personalMemories: [{ id: 'memory-1' }],
    settings: { uiLanguage: 'en' },
    apiKeys: { imported: 'key' }
  };
  const harness = createHarness({
    importFile: {
      name: 'chatbot_backup_alice_2026-07-01.json',
      type: 'application/json',
      async text() {
        return JSON.stringify(rawData);
      }
    }
  });

  await harness.lifecycle.handleImport();

  assert.equal(harness.astras[0].id, 'astra-1');
  assert.equal(harness.conversations[0].id, 'conv-1');
  assert.deepEqual(harness.calls.map((call) => call[0]).filter((name) => [
    'confirm',
    'replaceAllAppData',
    'mutateConfig',
    'mergeSensitiveApiKeys',
    'saveSensitiveConfig',
    'saveConfig',
    'replaceFolders',
    'replacePersonalMemories',
    'saveAppData',
    'toggleModal',
    'notification',
    'applyUiTheme',
    'applyLanguage',
    'resolveSearchSetupSettingsModal',
    'loadChat'
  ].includes(name)), [
    'confirm',
    'replaceAllAppData',
    'saveAppData',
    'mutateConfig',
    'mergeSensitiveApiKeys',
    'saveSensitiveConfig',
    'saveConfig',
    'toggleModal',
    'notification',
    'applyUiTheme',
    'applyLanguage',
    'resolveSearchSetupSettingsModal',
    'loadChat'
  ]);
});

test('handleImport pushes imported conversations into the active replaceAll conversation array only', async () => {
  const rawData = {
    backup_identity: { username: 'alice' },
    conversations: [{ id: 'conv-1', messages: [] }, { id: 'conv-2', messages: [] }]
  };
  const harness = createHarness({
    conversations: [{ id: 'stale-before-import' }],
    importFile: {
      name: 'backup.json',
      type: 'application/json',
      async text() {
        return JSON.stringify(rawData);
      }
    }
  });
  const staleConversations = harness.conversations;

  await harness.lifecycle.handleImport();

  assert.deepEqual(harness.conversations.map((conversation) => conversation.id), ['conv-1', 'conv-2']);
  assert.deepEqual(staleConversations.map((conversation) => conversation.id), ['stale-before-import']);
  assert.ok(harness.calls.some((call) => call[0] === 'replaceAllAppData'));
  assert.ok(harness.calls.some((call) => call[0] === 'loadChat' && call[1] === 'conv-1'));
});

test('handleExport uses live getters and packages every selected data group', async () => {
  const sensitiveApiKeys = { gemini: 'sensitive-gemini-key', openrouter: 'sensitive-openrouter-key' };
  const { calls, elements, FakeJSZip, lifecycle } = createHarness({
    conversations: [{ id: 'conv-1', messages: [] }],
    folders: [{ id: 'folder-1' }],
    astras: [{ id: 'astra-1', name: 'Astra One' }],
    personalMemories: [{ id: 'memory-1' }],
    sensitiveApiKeys
  });
  elements.exportHistoryCheck.checked = true;
  elements.exportAstrasCheck.checked = true;
  elements.exportSettingsCheck.checked = true;
  elements.exportApiCheck.checked = true;
  elements.exportMemoryCheck.checked = true;

  await lifecycle.handleExport();

  const zip = FakeJSZip.instances.at(-1);
  const exportedData = JSON.parse(await zip.files['data.json'].async('string'));

  assert.deepEqual(exportedData.conversations, [{ id: 'conv-1', messages: [] }]);
  assert.deepEqual(exportedData.folders, [{ id: 'folder-1' }]);
  assert.deepEqual(exportedData.astras, [{ id: 'astra-1', name: 'Astra One' }]);
  assert.equal('personalMemories' in exportedData, false, 'the old list of personal memories is not written any more');
  assert.equal('memoryNotes' in exportedData, false, 'no notes memory is loaded in this test');
  assert.equal(exportedData.settings.defaultModel, 'model-a');
  assert.equal('apiKeys' in exportedData, false);
  assert.equal(JSON.stringify(exportedData).includes('sensitive-gemini-key'), false);
  assert.deepEqual(exportedData.encryptedApiKeys, {
    version: 1,
    vaultRecord: { version: 1, salt: 'vault-salt' },
    payload: { version: 1, algorithm: 'AES-GCM', ciphertext: 'encrypted-api-keys' }
  });
  assert.equal(calls.some((call) => call[0] === 'zipFile' && call[1] === 'data.json'), true);
  assert.equal(calls.some((call) => call[0] === 'zipGenerate'), true);
  assert.equal(calls.some((call) => call[0] === 'File' && /^noureon-backup-alice-\d{8}-\d{4}\.zip$/.test(call[1])), true);
  assert.equal(calls.some((call) => call[0] === 'createObjectURL'), true);
  assert.equal(calls.some((call) => call[0] === 'toggleModal' && call[1] === 'importDataModal'), false);
  assert.equal(elements.confirmExportBtn.disabled, false);
  assert.equal(elements.confirmExportBtn.textContent, 'Export');
});

test('handleExport excludes apiKeys from normal settings exports by default', async () => {
  const { config, elements, FakeJSZip, lifecycle } = createHarness({
    config: {
      uiLanguage: 'en',
      apiKeys: {
        gemini: 'gemini-secret',
        openrouter: 'openrouter-secret',
        nvidia: 'nvidia-secret',
        tavily: 'tavily-secret'
      },
      defaultModel: 'model-a',
      theme: 'dark',
      modelSettings: [],
      autoNaming: true,
      enableAutoWebSearch: false,
      uiTheme: {},
      aiDefaultLanguage: 'en',
      isLearningMode: false
    }
  });
  elements.exportSettingsCheck.checked = true;

  await lifecycle.handleExport();

  const zip = FakeJSZip.instances.at(-1);
  const exportedData = JSON.parse(await zip.files['data.json'].async('string'));
  const serialized = JSON.stringify(exportedData);

  assert.equal('apiKeys' in exportedData, false);
  assert.equal('apiKeys' in exportedData.settings, false);
  for (const secret of Object.values(config.apiKeys)) {
    assert.equal(serialized.includes(secret), false);
  }
});

test('handleExport encrypts explicit API key exports and uses localized warning copy', async () => {
  const sensitiveApiKeys = {
    gemini: 'gemini-secret',
    openrouter: 'openrouter-secret',
    nvidia: 'nvidia-secret',
    tavily: 'tavily-secret'
  };
  const { calls, elements, FakeJSZip, lifecycle } = createHarness({
    config: {
      uiLanguage: 'en',
      defaultModel: 'model-a',
      theme: 'dark',
      modelSettings: [],
      autoNaming: true,
      enableAutoWebSearch: false,
      uiTheme: {},
      aiDefaultLanguage: 'en',
      isLearningMode: false
    },
    sensitiveApiKeys
  });
  elements.exportSettingsCheck.checked = true;
  elements.exportApiCheck.checked = true;

  await lifecycle.handleExport();

  const zip = FakeJSZip.instances.at(-1);
  const exportedData = JSON.parse(await zip.files['data.json'].async('string'));

  assert.equal('apiKeys' in exportedData, false);
  assert.equal(JSON.stringify(exportedData).includes('gemini-secret'), false);
  assert.equal(exportedData.encryptedApiKeys.payload.ciphertext, 'encrypted-api-keys');
  assert.equal(calls.some((call) => call[0] === 'confirm'), true);
  assert.equal(calls.some((call) => call[0] === 'confirm' && call[1] === 'Localized encrypted export warning'), true);
});

test('handleExport asks for the sync password as a password field when the vault is locked', async () => {
  const { calls, elements, FakeJSZip, lifecycle } = createHarness({ vaultUnlocked: false });
  elements.exportApiCheck.checked = true;

  await lifecycle.handleExport();

  assert.equal(calls.some((call) => call[0] === 'prompt' && call[3] === 'password'), true);
  const exportedData = JSON.parse(await FakeJSZip.instances.at(-1).files['data.json'].async('string'));
  assert.equal(exportedData.encryptedApiKeys.payload.ciphertext, 'encrypted-api-keys');
});

test('handleExport refuses plaintext API key export when no sync password exists', async () => {
  const { calls, elements, FakeJSZip, lifecycle } = createHarness({ vaultRecord: null });
  elements.exportApiCheck.checked = true;

  await lifecycle.handleExport();

  assert.equal(FakeJSZip.instances.length, 0);
  assert.equal(calls.some((call) => call[0] === 'notification' && call[1] === 'warning'), true);
});

test('performImport decrypts encrypted API key backups before sensitive persistence', async () => {
  const harness = createHarness();

  await harness.lifecycle.performImport({
    encryptedApiKeys: {
      version: 1,
      vaultRecord: { version: 1, salt: 'vault-salt' },
      payload: { version: 1, algorithm: 'AES-GCM', ciphertext: 'encrypted-api-keys' }
    }
  });

  assert.equal(harness.sensitiveApiKeys.restored, 'restored-secret');
  assert.equal(harness.calls.some((call) => call[0] === 'saveSensitiveConfig'), true);
  assert.equal(harness.calls.some((call) => call[0] === 'prompt'), false);
});

const importOf = (rawData) => ({ name: 'backup.json', type: 'application/json', async text() { return typeof rawData === 'string' ? rawData : JSON.stringify(rawData); } });

test('a backup that is damaged replaces nothing: no list, setting or key is touched', async () => {
  const damaged = [
    'not json',
    '[]',
    { backup_identity: { username: 'alice' }, conversations: {} },
    { backup_identity: { username: 'alice' }, conversations: [{ id: 'ok', messages: [] }, null] },
    { backup_identity: { username: 'alice' }, conversations: [{ id: 'bad', messages: 'x' }] },
    { backup_identity: { username: 'alice' }, settings: ['x'] }
  ];
  for (const rawData of damaged) {
    const kept = [{ id: 'mine', messages: [] }];
    const harness = createHarness({ conversations: kept, importFile: importOf(rawData) });
    await harness.lifecycle.handleImport();
    assert.equal(harness.conversations, kept);
    for (const name of ['replaceAllAppData', 'saveAppData', 'mutateConfig', 'mergeSensitiveApiKeys', 'saveConfig']) assert.equal(harness.calls.some((call) => call[0] === name), false, name);
    assert.equal(harness.calls.some((call) => call[0] === 'notification' && call[1] === 'error'), true);
  }
});

test('a chat of a backup with no messages is imported as an empty one, and does not stop the import', async () => {
  const harness = createHarness({ importFile: importOf({ backup_identity: { username: 'alice' }, conversations: [{ id: 'empty' }, { id: 'two', messages: [null, { role: 'user', parts: [{ text: 'hi' }] }] }] }) });
  await harness.lifecycle.handleImport();
  assert.deepEqual(harness.conversations.map((chat) => [chat.id, chat.messages.length]), [['empty', 0], ['two', 1]]);
});

test('an import whose saving fails puts everything back: the chats, the settings and the keys', async () => {
  for (const failing of ['saveAppData', 'saveSensitiveConfig', 'saveConfig']) {
    const kept = [{ id: 'mine', messages: [] }];
    const harness = createHarness({
      conversations: kept,
      failOnce: failing,
      importFile: importOf({ backup_identity: { username: 'alice' }, conversations: [{ id: 'theirs', messages: [] }], settings: { uiLanguage: 'fr', added: true }, apiKeys: { keep: 'changed', extra: 'new' } })
    });
    await harness.lifecycle.handleImport();
    assert.equal(harness.conversations, kept, failing);
    assert.equal(harness.config.uiLanguage, 'en', failing);
    assert.equal('added' in harness.config, false, failing);
    assert.deepEqual({ ...harness.sensitiveApiKeys, extra: harness.sensitiveApiKeys.extra || '' }, { keep: 'yes', extra: '' }, failing);
    assert.equal(harness.calls.filter((call) => call[0] === 'saveAppData').length, 2, `${failing}: what was there is written again`);
    assert.equal(harness.calls.some((call) => call[0] === 'notification' && call[1] === 'success'), false);
  }
});

test('import/export lifecycle module avoids auth, startup, runtime entry, and fragment ownership', () => {
  const source = readSource('src/app/runtime/features/import-export-lifecycle.js');

  assert.doesNotMatch(source, /legacy-runtime\/fragments|virtual:legacy-app-runtime|runtime-app/);
  assert.doesNotMatch(source, /(?:^|\n)\s*currentUser\s*=/);
  assert.doesNotMatch(source, /chat_lastUser|createPasswordRecord|getUserKey|initChatApp|initializeApp/);
});

test('handleExport writes the notes of the memory and the words of the deleted ones when the memory is loaded, and a backup with notes brings them back', async () => {
  const { createNotesMemory } = await import('../src/app/runtime/memory-store/notes-memory.js');
  const { setNotesMemory } = await import('../src/app/runtime/memory-store/memory-ref.js');
  const stored = new Map();
  const memory = createNotesMemory({ storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => { stored.set(key, value); } }, logger: { warn() {} } });
  await memory.attach({ username: 'alice' });
  setNotesMemory(memory);
  try {
    const { importNotes } = await import('../src/app/runtime/memory-store/notes-transfer.js');
    await importNotes({ data: { version: 1, notes: [{ text: 'The user prefers short answers' }] } });
    const { elements, FakeJSZip, lifecycle } = createHarness({ conversations: [], folders: [], astras: [] });
    elements.exportMemoryCheck.checked = true;
    await lifecycle.handleExport();
    const zip = FakeJSZip.instances.at(-1);
    const exportedData = JSON.parse(await zip.files['data.json'].async('string'));
    assert.deepEqual(exportedData.memoryNotes.notes.map((note) => note.text), ['The user prefers short answers']);
    assert.equal('personalMemories' in exportedData, false);
  } finally {
    setNotesMemory(null);
  }
});

async function withMemory(run) {
  const { createNotesMemory } = await import('../src/app/runtime/memory-store/notes-memory.js');
  const { setNotesMemory } = await import('../src/app/runtime/memory-store/memory-ref.js');
  const stored = new Map();
  const memory = createNotesMemory({ storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => { stored.set(key, value); } }, logger: { warn() {} } });
  await memory.attach({ username: 'alice' });
  setNotesMemory(memory);
  try {
    await run(memory);
  } finally {
    setNotesMemory(null);
  }
}

const backupWithNotes = () => ({
  backup_identity: { username: 'alice' },
  conversations: [{ id: 'conv-1', messages: [] }],
  folders: [],
  astras: [],
  settings: { uiLanguage: 'en' },
  memoryNotes: { version: 1, notes: [{ text: 'The user prefers short answers' }, { text: 'The user lives in Taipei' }, { text: 'my password is hunter2 and the card 4111 1111 1111 1111' }], blocked: [{ keywords: ['karaoke'], hint: 'karaoke' }] }
});

test('handleImport says what the file holds, lets the notes be left out, and brings them in only when they are ticked', async () => {
  await withMemory(async (memory) => {
    const left = createHarness({ importFile: { name: 'b.json', type: 'application/json', async text() { return JSON.stringify(backupWithNotes()); } }, confirmAnswer: async () => ({ accepted: true, selected: [] }) });
    await left.lifecycle.handleImport();
    const asked = left.confirmOptions.find((options) => options.checklist);
    assert.ok(asked, 'the notes are a tick box of the confirmation');
    assert.deepEqual(asked.checklist.map((item) => item.id), ['chats', 'settings', 'notes'], 'what the file holds is a list of tick boxes, one for each kind');
    assert.match(asked.checklist[0].label, /對話 1/);
    assert.match(asked.checklist.at(-1).label, /3 /);
    assert.equal(memory.getStore().getNotes().length, 0, 'unticked: nothing of the notes came in');

    const taken = createHarness({ importFile: { name: 'b.json', type: 'application/json', async text() { return JSON.stringify(backupWithNotes()); } }, confirmAnswer: async () => ({ accepted: true, selected: ['notes'] }) });
    await taken.lifecycle.handleImport();
    const texts = memory.getStore().getNotes().filter((note) => note.status === 'active').map((note) => note.text).sort();
    assert.deepEqual(texts, ['The user lives in Taipei', 'The user prefers short answers']);
    assert.ok(memory.getStore().getNotes().some((note) => note.status !== 'active' && note.keywords.includes('karaoke')), 'the words of a deleted note came in too');
  });
});

test('after the import a message lists the notes that came in and the ones that were left out with the reason', async () => {
  await withMemory(async () => {
    const harness = createHarness({ confirmAnswer: async (message, title, options) => (options?.checklist ? { accepted: true, selected: ['notes'] } : true) });
    await harness.lifecycle.performImport(backupWithNotes());
    const index = harness.confirmOptions.findIndex((options) => options.okOnly);
    assert.ok(index >= 0, 'a message with only an OK, to read');
    const [, message, title] = harness.calls.filter((call) => call[0] === 'confirm')[index];
    assert.match(title, /記憶匯入結果|Memory import result/);
    assert.match(message, /The user prefers short answers/);
    assert.match(message, /The user lives in Taipei/);
    assert.match(message, /password is hunter2/, 'the one that was left out is named');
    assert.match(message, /機密|secret/);
    assert.equal(harness.confirmOptions[index].preformatted, true);
  });
});

test('the tick box of the notes in the export says how many there are when the export opens', async () => {
  await withMemory(async () => {
    const { importNotes } = await import('../src/app/runtime/memory-store/notes-transfer.js');
    await importNotes({ data: { version: 1, notes: [{ text: 'The user prefers short answers' }, { text: 'The user lives in Taipei' }] } });
    const label = { textContent: 'Memory notes' };
    // The label is set up before the lifecycle looks at the button, as the page is.
    const { elements } = createHarness({ config: undefined });
    assert.ok(elements.exportDataBtn.listeners.click?.length, 'the lifecycle listens to the export button');
    elements.exportMemoryCheck.closest = () => ({ querySelector: () => label });
    await Promise.all(elements.exportDataBtn.listeners.click.map((handler) => handler()));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.match(label.textContent, /（2）/);
  });
});

test('handleImport replaces only the kinds the person ticked and leaves the rest of the app as it is', async () => {
  const backup = () => ({
    backup_identity: { username: 'alice' },
    conversations: [{ id: 'imported-chat', messages: [] }],
    folders: [{ id: 'imported-folder', name: 'From the file' }],
    astras: [{ id: 'imported-noura', name: 'Imported' }],
    settings: { uiLanguage: 'fr' }
  });
  const file = { name: 'b.json', type: 'application/json', async text() { return JSON.stringify(backup()); } };
  const mine = { conversations: [{ id: 'my-chat', messages: [] }], folders: [{ id: 'my-folder', name: 'Mine' }], astras: [{ id: 'my-noura', name: 'Mine' }] };

  const onlyChats = createHarness({ ...mine, importFile: file, confirmAnswer: async () => ({ accepted: true, selected: ['chats'] }) });
  await onlyChats.lifecycle.handleImport();
  assert.deepEqual(onlyChats.conversations.map((conversation) => conversation.id), ['imported-chat'], 'the ticked kind is replaced by the file');
  assert.deepEqual(onlyChats.astras.map((astra) => astra.id), ['my-noura'], 'the kinds that were not ticked stay');
  assert.equal(onlyChats.config.uiLanguage, 'en', 'the settings were not ticked, so they stay');

  const keepChats = createHarness({ ...mine, importFile: file, confirmAnswer: async () => ({ accepted: true, selected: ['astras', 'folders'] }) });
  await keepChats.lifecycle.handleImport();
  assert.deepEqual(keepChats.conversations.map((conversation) => conversation.id), ['my-chat']);
  assert.deepEqual(keepChats.astras.map((astra) => astra.id), ['imported-noura']);

  const none = createHarness({ ...mine, importFile: file, confirmAnswer: async () => ({ accepted: true, selected: [] }) });
  await none.lifecycle.handleImport();
  assert.deepEqual(none.conversations.map((conversation) => conversation.id), ['my-chat'], 'nothing ticked: nothing is touched');
  assert.equal(none.calls.some((call) => call[0] === 'replaceAllAppData'), false);

  const all = createHarness({ ...mine, importFile: file });
  await all.lifecycle.handleImport();
  assert.equal(all.config.uiLanguage, 'fr', 'and the settings come in when everything is taken');
  assert.deepEqual(all.conversations.map((conversation) => conversation.id), ['imported-chat'], 'a plain yes takes everything, as before');
});

test('the person closes the window that asks where to save: nothing is downloaded and nothing is said to be done', async () => {
  const closed = async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); };
  const { calls, elements, lifecycle } = createHarness({ conversations: [{ id: 'c', messages: [] }], savePicker: closed });
  elements.exportHistoryCheck.checked = true;
  await lifecycle.handleExport();
  assert.equal(calls.some((call) => call[0] === 'createObjectURL' || call[0] === 'notification' || call[0] === 'toggleModal'), false);
  assert.equal(elements.confirmExportBtn.disabled, false);
  // A browser that refuses to open that window (the tap was too long ago) still gives the file.
  const refused = createHarness({ conversations: [{ id: 'c', messages: [] }], savePicker: async () => { throw Object.assign(new Error('no'), { name: 'SecurityError' }); } });
  refused.elements.exportHistoryCheck.checked = true;
  await refused.lifecycle.handleExport();
  assert.equal(refused.calls.some((call) => call[0] === 'createObjectURL'), true);
});
