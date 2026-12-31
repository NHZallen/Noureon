import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';

import { createRuntimeAppDataPersistence } from '../src/app/runtime/kernel/app-data-persistence.js';
import { initializeConversationShadowSync } from '../src/app/sync/cloud-sync-v2.js';
import { createWorkspaceStoreV2, fingerprintText, getWorkspaceV2Keys } from '../src/app/runtime/kernel/workspace-store-v2.js';
import {
  acknowledgeCloudSyncJournal,
  getCloudSyncJournalKey,
  markCloudSyncJournalDirty
} from '../src/app/sync/cloud-sync-journal.js';

const userId = '11111111-1111-4111-8111-111111111111';
const username = `supabase:${userId}`;
const appDataKey = `chatAppData_v8.6_${username}`;
const journalKey = getCloudSyncJournalKey(username);
const folderId = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';
const astraId = '44444444-4444-4444-8444-444444444444';

function createWorkspace() {
  return {
    folders: [{ id: folderId, name: 'Local folder', color: 'blue', conversationIds: [conversationId] }],
    conversations: [{
      id: conversationId,
      title: 'Local conversation',
      model: 'model-1',
      provider: 'provider-1',
      folderId,
      createdAt: '2026-07-15T00:00:00.000Z',
      genConfig: { temperature: 0.7 },
      messages: [{ role: 'user', parts: [{ text: 'Local message' }] }]
    }],
    astras: [{ id: astraId, name: 'Local Noura', description: '', instructions: 'Local instructions' }],
    personalMemories: [],
    memoryState: { version: 2, legacyInbox: [{ id: 'device-only-memory' }] },
    deviceOnlyWorkspaceState: { preserved: true }
  };
}

function createCleanJournal(revision = 'clean-revision') {
  const dirty = markCloudSyncJournalDirty(null, {
    username,
    revision,
    now: () => '2026-07-15T00:01:00.000Z'
  });
  return acknowledgeCloudSyncJournal(dirty, revision, {
    username,
    acknowledgedAt: () => '2026-07-15T00:02:00.000Z',
    fullResyncCompleted: true
  }).journal;
}

// Every journey below runs twice: with the workspace in the old single item, and with it in the split store (one record per conversation).
const BACKENDS = ['single item', 'split store'];
function eachBackend(name, run) {
  for (const backend of BACKENDS) test(`${name} [${backend}]`, t => run(backend, t));
}

function createStorage(workspace, journalRaw, backend = 'single item') {
  if (backend === 'split store') return createSplitStorage(workspace, journalRaw);
  const values = new Map([[appDataKey, JSON.stringify(workspace)]]);
  if (journalRaw !== undefined) values.set(journalKey, journalRaw);
  const atomicBatches = [];
  return {
    values,
    atomicBatches,
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async setItemsAtomic(entries) {
      atomicBatches.push(entries.map(entry => ({ ...entry })));
      for (const { key, value } of entries) values.set(key, value);
    },
    persistenceOptions() {
      return { setItem: this.setItem, readItem: this.getItem, setItemsAtomic: this.setItemsAtomic };
    },
    workspace: () => JSON.parse(values.get(appDataKey)),
    journal: () => JSON.parse(values.get(journalKey))
  };
}

// The same fake storage, with the workspace seeded as records and read back by putting the records together again.
function createSplitStorage(workspace, journalRaw) {
  const values = new Map();
  const keys = getWorkspaceV2Keys(username);
  const { conversations = [], memoryState, ...shared } = workspace;
  const entries = {};
  for (const conversation of conversations) {
    const json = JSON.stringify(conversation);
    values.set(keys.conversation(conversation.id), json);
    entries[conversation.id] = { fp: fingerprintText(json), size: json.length, updatedAt: conversation.lastUpdatedAt || conversation.createdAt || null };
  }
  const sharedJson = JSON.stringify(shared);
  values.set(keys.shared, sharedJson);
  let memory = null;
  if (memoryState !== undefined) {
    const memoryJson = JSON.stringify(memoryState);
    values.set(keys.memory, memoryJson);
    memory = { fp: fingerprintText(memoryJson), size: memoryJson.length };
  }
  values.set(keys.meta, JSON.stringify({
    version: 2,
    createdAt: '2026-07-15T00:00:00.000Z',
    savedAt: '2026-07-15T00:00:00.000Z',
    order: conversations.map(conversation => conversation.id),
    conversations: entries,
    shared: { fp: fingerprintText(sharedJson), size: sharedJson.length },
    memory,
    migratedFrom: null
  }));
  if (journalRaw !== undefined) values.set(journalKey, journalRaw);

  const assemble = () => {
    const meta = JSON.parse(values.get(keys.meta));
    const result = { conversations: meta.order.map(id => JSON.parse(values.get(keys.conversation(id)))), ...JSON.parse(values.get(keys.shared)) };
    if (meta.memory !== null) result.memoryState = JSON.parse(values.get(keys.memory));
    return result;
  };
  const atomicBatches = [];
  const storage = {
    values,
    atomicBatches,
    async getItem(key) { return values.get(key) ?? null; },
    async readItems(names) { return names.map(name => values.get(name) ?? null); },
    async setItem(key, value) { values.set(key, value); },
    async setItemsAtomic(entries) { for (const { key, value } of entries) values.set(key, value); },
    async getKeys() { return [...values.keys()]; },
    async applyAtomic({ puts = [], removes = [] }) {
      for (const { key, value } of puts) values.set(key, value);
      for (const key of removes) values.delete(key);
      // Seen from the old format: a batch that wrote the workspace and the journal together.
      if (puts.some(entry => entry.key === journalKey) && puts.some(entry => entry.key.startsWith(keys.prefix))) {
        atomicBatches.push([
          { key: appDataKey, value: JSON.stringify(assemble()) },
          puts.find(entry => entry.key === journalKey)
        ]);
      }
    },
    workspace: assemble,
    journal: () => JSON.parse(values.get(journalKey))
  };
  const store = createWorkspaceStoreV2({ storage, username, logger: { warn() {}, info() {} } });
  storage.getWorkspaceStore = () => store;
  storage.persistenceOptions = () => ({ setItem: storage.setItem, readItem: storage.getItem, readItems: storage.readItems, setItemsAtomic: storage.setItemsAtomic, getWorkspaceStore: () => store });
  return storage;
}

function createSupabase({
  profile = { user_id: userId, schema_version: 2, migration_state: 'ready', legacy_backup_created_at: '2026-07-14T00:00:00.000Z' },
  tables = {},
  onFetch = async () => {},
  onConversationUpload = async () => {}
} = {}) {
  const data = {
    workspace_tombstones: [],
    workspace_folders: [],
    workspace_conversations: [],
    workspace_messages: [],
    workspace_astras: [],
    ...structuredClone(tables)
  };
  const calls = { fetches: [], uploads: [], verifies: 0, states: [] };
  let currentProfile = { ...profile };
  let conversationUploadCount = 0;

  const upsertRows = (table, rows) => {
    const byId = new Map((data[table] || []).map(row => [row.id, row]));
    for (const row of rows || []) byId.set(row.id, structuredClone(row));
    data[table] = [...byId.values()];
  };
  const queryFor = table => ({
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    async range(from, to) {
      await onFetch(table);
      calls.fetches.push(table);
      return {
        data: structuredClone((data[table] || []).slice(from, to + 1)),
        error: null
      };
    },
    async maybeSingle() { return { data: { ...currentProfile }, error: null }; },
    async in(column, ids) {
      calls.verifies += 1;
      return {
        data: (data[table] || [])
          .filter(row => ids.includes(row[column]))
          .map(({ updated_at: _updatedAt, sync_seq: _syncSequence, ...row }) => row),
        error: null
      };
    },
    async upsert(rows) {
      if (table === 'sync_profiles') {
        currentProfile = { ...currentProfile, ...rows };
        calls.states.push(rows.migration_state);
      } else {
        upsertRows(table, rows);
        calls.uploads.push(table);
      }
      return { error: null };
    },
    then(resolve, reject) {
      return Promise.resolve()
        .then(() => onFetch(table))
        .then(() => {
          calls.fetches.push(table);
          return { data: structuredClone(data[table] || []), error: null };
        })
        .then(resolve, reject);
    }
  });
  const rpcTables = {
    upsert_workspace_folders: 'workspace_folders',
    upsert_workspace_conversations: 'workspace_conversations',
    upsert_workspace_messages: 'workspace_messages'
  };
  return {
    data,
    calls,
    supabase: {
      from: table => queryFor(table),
      async rpc(name, { p_rows: rows } = {}) {
        if (name === 'workspace_trash_sync_capability') return { data: 1, error: null };
        if (name === 'fetch_workspace_delta') {
          return {
            data: null,
            error: {
              code: 'PGRST202',
              message: 'Could not find the function public.fetch_workspace_delta'
            }
          };
        }
        // (A database without the functions of 20261231100000; the real ones are in tests/database/sync-receipts.test.js and sync-two-devices.test.js.)
        if (name === 'save_workspace_rows') return { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.save_workspace_rows' } };
        const table = rpcTables[name];
        if (!table) return { error: new Error(`Unexpected RPC: ${name}`) };
        if (name === 'upsert_workspace_conversations') {
          conversationUploadCount += 1;
          await onConversationUpload(rows, conversationUploadCount);
        }
        upsertRows(table, rows);
        calls.uploads.push(table);
        return { error: null };
      }
    }
  };
}

function initialize({ storage, remote, schedule, cancel, now, onWorkspaceCommitted } = {}) {
  return initializeConversationShadowSync({
    window: {},
    supabase: remote.supabase,
    storage,
    user: { id: userId },
    username,
    getWorkspaceStore: storage.getWorkspaceStore,
    cryptoProvider: webcrypto,
    schedule,
    cancel,
    now,
    onWorkspaceCommitted,
    logger: { warn() {}, info() {} }
  });
}

eachBackend('a proven-clean journal still pulls and commits remote state but skips the full upload', async backend => {
  const storage = createStorage(createWorkspace(), JSON.stringify(createCleanJournal()), backend);
  const remote = createSupabase();
  const sync = initialize({ storage, remote });

  const status = await sync.ready;

  assert.equal(status.state, 'ready');
  assert.equal(status.uploadSkipped, true);
  assert.equal(remote.calls.uploads.length, 0);
  assert.equal(remote.calls.verifies, 0);
  assert.ok(remote.calls.fetches.includes('workspace_tombstones'));
  assert.ok(remote.calls.fetches.includes('workspace_conversations'));
  assert.equal(storage.journal().dirty, false);
  assert.equal(storage.journal().fullResyncRequired, false);
  assert.deepEqual(storage.workspace().memoryState, createWorkspace().memoryState);
  assert.deepEqual(storage.workspace().deviceOnlyWorkspaceState, { preserved: true });
});

eachBackend('missing, corrupt, and unknown journals each recover with one verified upload then skip on reload', async (backend, t) => {
  const cases = [
    ['missing', undefined],
    ['corrupt', '{broken-json'],
    ['unknown version', JSON.stringify({ version: 99, username, dirty: false, fullResyncRequired: false })]
  ];
  for (const [name, journalRaw] of cases) {
    await t.test(name, async () => {
      const storage = createStorage(createWorkspace(), journalRaw, backend);
      const remote = createSupabase();
      const first = initialize({ storage, remote });
      assert.equal((await first.ready).state, 'ready');
      const uploadCount = remote.calls.uploads.filter(table => table === 'workspace_conversations').length;
      assert.equal(uploadCount, 1);
      assert.ok(remote.calls.verifies > 0);
      assert.equal(storage.journal().dirty, false);
      assert.equal(storage.journal().fullResyncRequired, false);

      const second = initialize({ storage, remote });
      assert.equal((await second.ready).uploadSkipped, true);
      assert.equal(
        remote.calls.uploads.filter(table => table === 'workspace_conversations').length,
        uploadCount
      );
    });
  }
});

eachBackend('a newer persisted revision during upload survives the old ACK and is captured next', async backend => {
  let releaseFirstUpload;
  let markFirstUploadStarted;
  const firstUploadStarted = new Promise(resolve => { markFirstUploadStarted = resolve; });
  const firstUploadGate = new Promise(resolve => { releaseFirstUpload = resolve; });
  const remote = createSupabase({
    onConversationUpload: async (_rows, count) => {
      if (count !== 1) return;
      markFirstUploadStarted();
      await firstUploadGate;
    }
  });
  const storage = createStorage(createWorkspace(), undefined, backend);
  let scheduled;
  const sync = initialize({
    storage,
    remote,
    schedule: callback => { scheduled = callback; return 1; },
    cancel: () => {},
    now: () => '2026-07-15T00:03:00.000Z'
  });
  await firstUploadStarted;

  const laterWorkspace = createWorkspace();
  laterWorkspace.conversations.push({
    id: '55555555-5555-4555-8555-555555555555',
    title: 'Saved during upload',
    model: 'model-1',
    provider: 'provider-1',
    createdAt: '2026-07-15T00:04:00.000Z',
    messages: [{ role: 'user', parts: [{ text: 'New revision' }] }]
  });
  const persistence = createRuntimeAppDataPersistence({
    getCurrentUser: () => ({ username, authProvider: 'supabase' }),
    getAppData: () => laterWorkspace,
    getAppDataKey: () => appDataKey,
    ...storage.persistenceOptions(),
    createSyncRevision: () => 'newer-revision',
    now: () => '2026-07-15T00:04:00.000Z',
    onSaved: (snapshot, metadata) => sync.captureWorkspace(snapshot, {
      ...metadata,
      revision: 'forged-metadata-revision'
    })
  });
  await persistence.saveAppData();
  releaseFirstUpload();

  const firstStatus = await sync.ready;
  assert.equal(firstStatus.state, 'ready');
  assert.equal(firstStatus.pending, true);
  assert.equal(storage.journal().workspaceRevision, 'newer-revision');
  assert.equal(storage.journal().dirty, true);
  assert.equal(typeof scheduled, 'function');

  await scheduled();
  assert.equal(storage.journal().dirty, false);
  assert.equal(storage.journal().lastAcknowledgedRevision, 'newer-revision');
  assert.equal(remote.data.workspace_conversations.length, 2);
});

eachBackend('a failed dirty upload remains durable and retry resumes it without a reload', async backend => {
  let failNextUpload = true;
  const remote = createSupabase({
    onConversationUpload: async () => {
      if (!failNextUpload) return;
      failNextUpload = false;
      throw new Error('temporary upload failure');
    }
  });
  const storage = createStorage(createWorkspace(), undefined, backend);
  const first = initialize({ storage, remote });

  assert.equal((await first.ready).state, 'retry');
  const pendingRevision = storage.journal().workspaceRevision;
  assert.equal(storage.journal().dirty, true);
  assert.equal(storage.journal().fullResyncRequired, true);

  assert.equal((await first.retry()).state, 'ready');
  assert.equal(storage.journal().dirty, false);
  assert.equal(storage.journal().fullResyncRequired, false);
  assert.equal(storage.journal().lastAcknowledgedRevision, pendingRevision);
});

eachBackend('ID repair atomically marks a previously clean workspace dirty before upload', async backend => {
  let releaseUpload;
  let markUploadStarted;
  const uploadStarted = new Promise(resolve => { markUploadStarted = resolve; });
  const uploadGate = new Promise(resolve => { releaseUpload = resolve; });
  const remote = createSupabase({
    onConversationUpload: async (_rows, count) => {
      if (count !== 1) return;
      markUploadStarted();
      await uploadGate;
    }
  });
  const legacyWorkspace = createWorkspace();
  legacyWorkspace.folders[0].id = 'legacy-folder';
  legacyWorkspace.folders[0].conversationIds = ['legacy-conversation'];
  legacyWorkspace.conversations[0].id = 'legacy-conversation';
  legacyWorkspace.conversations[0].folderId = 'legacy-folder';
  legacyWorkspace.astras[0].id = 'legacy-astra';
  const storage = createStorage(legacyWorkspace, JSON.stringify(createCleanJournal()), backend);
  const sync = initialize({ storage, remote });
  await uploadStarted;

  const repairedWorkspace = storage.workspace();
  assert.match(repairedWorkspace.conversations[0].id, /^[0-9a-f-]{36}$/i);
  assert.match(repairedWorkspace.folders[0].id, /^[0-9a-f-]{36}$/i);
  assert.match(repairedWorkspace.astras[0].id, /^[0-9a-f-]{36}$/i);
  assert.equal(storage.journal().dirty, true);
  assert.equal(storage.journal().fullResyncRequired, true);
  assert.ok(storage.atomicBatches.some(entries => {
    const workspaceEntry = entries.find(entry => entry.key === appDataKey);
    const journalEntry = entries.find(entry => entry.key === journalKey);
    if (!workspaceEntry || !journalEntry) return false;
    const persistedWorkspace = JSON.parse(workspaceEntry.value);
    const persistedJournal = JSON.parse(journalEntry.value);
    return persistedWorkspace.conversations[0].id === repairedWorkspace.conversations[0].id
      && persistedJournal.dirty
      && persistedJournal.fullResyncRequired;
  }));

  releaseUpload();
  assert.equal((await sync.ready).state, 'ready');
  assert.equal(storage.journal().dirty, false);
  assert.equal(storage.journal().fullResyncRequired, false);
});

eachBackend('save during remote fetch preserves dirty same-ID folder, Noura, and conversation metadata', async backend => {
  let releaseFetch;
  let markFetchStarted;
  const fetchStarted = new Promise(resolve => { markFetchStarted = resolve; });
  const fetchGate = new Promise(resolve => { releaseFetch = resolve; });
  const remote = createSupabase({
    tables: {
      workspace_folders: [{ id: folderId, user_id: userId, name: 'Remote folder', color: 'red', icon: 'default', text_color: 'gray', deleted_at: null }],
      workspace_conversations: [{
        id: conversationId,
        user_id: userId,
        folder_id: folderId,
        title: 'Remote conversation',
        summary: '',
        model: 'model-1',
        provider: 'provider-1',
        metadata: { genConfig: { temperature: 0.1 } },
        archived: false,
        pinned: false,
        created_at: '2026-07-15T00:00:00.000Z',
        updated_at: '2026-07-15T00:01:00.000Z',
        deleted_at: null
      }],
      workspace_astras: [{
        id: astraId,
        user_id: userId,
        name: 'Remote Noura',
        description: '',
        instructions: 'Remote instructions',
        metadata: {},
        updated_at: '2026-07-15T00:01:00.000Z',
        deleted_at: null
      }],
      workspace_messages: [{
        id: '66666666-6666-4666-8666-666666666666',
        user_id: userId,
        conversation_id: conversationId,
        role: 'user',
        parts: [{ text: 'Local message' }],
        status: 'complete',
        sequence: 0,
        created_at: '2026-07-15T00:00:01.000Z',
        updated_at: '2026-07-15T00:01:00.000Z',
        deleted_at: null
      }, {
        id: '77777777-7777-4777-8777-777777777777',
        user_id: userId,
        conversation_id: conversationId,
        role: 'model',
        parts: [{ text: 'Remote answer received during fetch' }],
        status: 'complete',
        sequence: 1,
        created_at: '2026-07-15T00:01:01.000Z',
        updated_at: '2026-07-15T00:01:01.000Z',
        deleted_at: null
      }]
    },
    onFetch: async table => {
      if (table !== 'workspace_conversations') return;
      markFetchStarted();
      await fetchGate;
    }
  });
  const storage = createStorage(createWorkspace(), JSON.stringify(createCleanJournal()), backend);
  const sync = initialize({ storage, remote });
  await fetchStarted;

  const latest = createWorkspace();
  latest.folders[0].name = 'Saved folder';
  latest.astras[0].name = 'Saved Noura';
  latest.astras[0].instructions = 'Saved instructions';
  latest.conversations[0].title = 'Saved conversation';
  latest.conversations[0].genConfig = { temperature: 0.95 };
  const persistence = createRuntimeAppDataPersistence({
    getCurrentUser: () => ({ username, authProvider: 'supabase' }),
    getAppData: () => latest,
    getAppDataKey: () => appDataKey,
    ...storage.persistenceOptions(),
    createSyncRevision: () => 'fetch-save-revision',
    now: () => '2026-07-15T00:05:00.000Z'
  });
  await persistence.saveAppData();
  releaseFetch();
  assert.equal((await sync.ready).state, 'ready');

  const committed = storage.workspace();
  assert.equal(committed.folders[0].name, 'Saved folder');
  assert.equal(committed.astras[0].name, 'Saved Noura');
  assert.equal(committed.astras[0].instructions, 'Saved instructions');
  assert.equal(committed.conversations[0].title, 'Saved conversation');
  assert.deepEqual(committed.conversations[0].genConfig, { temperature: 0.95 });
  assert.equal(committed.conversations[0].messages.length, 2);
  assert.equal(committed.conversations[0].messages[1].parts[0].text, 'Remote answer received during fetch');
  assert.deepEqual(committed.memoryState, latest.memoryState);
  assert.deepEqual(committed.deviceOnlyWorkspaceState, { preserved: true });
});

eachBackend('a local folder edit does not hide another device new conversation message', async backend => {
  let releaseFetch;
  let markFetchStarted;
  const fetchStarted = new Promise(resolve => { markFetchStarted = resolve; });
  const fetchGate = new Promise(resolve => { releaseFetch = resolve; });
  const remote = createSupabase({
    tables: {
      workspace_folders: [{ id: folderId, user_id: userId, name: 'Remote folder', color: 'red', icon: 'default', text_color: 'gray', deleted_at: null }],
      workspace_conversations: [{
        id: conversationId,
        user_id: userId,
        folder_id: folderId,
        title: 'Remote conversation',
        summary: '',
        model: 'model-1',
        provider: 'provider-1',
        metadata: { genConfig: { temperature: 0.1 } },
        archived: false,
        pinned: false,
        created_at: '2026-07-15T00:00:00.000Z',
        updated_at: '2026-07-15T00:01:00.000Z',
        deleted_at: null
      }],
      workspace_messages: [{
        id: '66666666-6666-4666-8666-666666666666',
        user_id: userId,
        conversation_id: conversationId,
        role: 'user',
        parts: [{ text: 'Local message' }],
        status: 'complete',
        sequence: 0,
        created_at: '2026-07-15T00:00:01.000Z',
        updated_at: '2026-07-15T00:01:00.000Z',
        deleted_at: null
      }, {
        id: '77777777-7777-4777-8777-777777777777',
        user_id: userId,
        conversation_id: conversationId,
        role: 'model',
        parts: [{ text: 'Message added on device B' }],
        status: 'complete',
        sequence: 1,
        created_at: '2026-07-15T00:01:01.000Z',
        updated_at: '2026-07-15T00:01:01.000Z',
        deleted_at: null
      }]
    },
    onFetch: async table => {
      if (table !== 'workspace_conversations') return;
      markFetchStarted();
      await fetchGate;
    }
  });
  const storage = createStorage(createWorkspace(), JSON.stringify(createCleanJournal()), backend);
  const sync = initialize({ storage, remote });
  await fetchStarted;

  const localEdit = createWorkspace();
  localEdit.folders[0].name = 'Folder renamed on device A';
  const persistence = createRuntimeAppDataPersistence({
    getCurrentUser: () => ({ username, authProvider: 'supabase' }),
    getAppData: () => localEdit,
    getAppDataKey: () => appDataKey,
    ...storage.persistenceOptions(),
    createSyncRevision: () => 'folder-only-revision'
  });
  await persistence.saveAppData();
  assert.deepEqual(storage.journal().dirtyEntities, {
    unknown: false,
    conversations: [],
    folders: [folderId],
    astras: []
  });
  releaseFetch();
  assert.equal((await sync.ready).state, 'ready');

  const committed = storage.workspace();
  assert.equal(committed.folders[0].name, 'Folder renamed on device A');
  assert.equal(committed.conversations[0].title, 'Remote conversation');
  assert.equal(committed.conversations[0].messages.length, 2);
  assert.equal(committed.conversations[0].messages[1].parts[0].text, 'Message added on device B');
});

eachBackend('editing Astra X locally preserves a concurrent remote edit to Astra Y', async backend => {
  const astraYId = '55555555-5555-4555-8555-555555555555';
  let releaseFetch;
  let markFetchStarted;
  const fetchStarted = new Promise(resolve => { markFetchStarted = resolve; });
  const fetchGate = new Promise(resolve => { releaseFetch = resolve; });
  const initial = createWorkspace();
  initial.astras.push({ id: astraYId, name: 'Astra Y before', description: '', instructions: 'Y before' });
  const remote = createSupabase({
    tables: {
      workspace_astras: [{
        id: astraId,
        user_id: userId,
        name: 'Local Noura',
        description: '',
        instructions: 'Local instructions',
        metadata: {},
        updated_at: '2026-07-15T00:01:00.000Z',
        deleted_at: null
      }, {
        id: astraYId,
        user_id: userId,
        name: 'Astra Y edited on device B',
        description: '',
        instructions: 'Y remote edit',
        metadata: {},
        updated_at: '2026-07-15T00:02:00.000Z',
        deleted_at: null
      }]
    },
    onFetch: async table => {
      if (table !== 'workspace_astras') return;
      markFetchStarted();
      await fetchGate;
    }
  });
  const storage = createStorage(initial, JSON.stringify(createCleanJournal()), backend);
  const sync = initialize({ storage, remote });
  await fetchStarted;

  const localEdit = structuredClone(initial);
  localEdit.astras[0].name = 'Astra X edited on device A';
  localEdit.astras[0].instructions = 'X local edit';
  const persistence = createRuntimeAppDataPersistence({
    getCurrentUser: () => ({ username, authProvider: 'supabase' }),
    getAppData: () => localEdit,
    getAppDataKey: () => appDataKey,
    ...storage.persistenceOptions(),
    createSyncRevision: () => 'astra-x-revision'
  });
  await persistence.saveAppData();
  assert.deepEqual(storage.journal().dirtyEntities.astras, [astraId]);
  releaseFetch();
  assert.equal((await sync.ready).state, 'ready');

  const committedById = new Map(storage.workspace().astras.map(astra => [astra.id, astra]));
  assert.equal(committedById.get(astraId).name, 'Astra X edited on device A');
  assert.equal(committedById.get(astraId).instructions, 'X local edit');
  assert.equal(committedById.get(astraYId).name, 'Astra Y edited on device B');
  assert.equal(committedById.get(astraYId).instructions, 'Y remote edit');
});

eachBackend('a remote tombstone wins over a same-entity local edit during fetch', async backend => {
  let releaseFetch;
  let markFetchStarted;
  const fetchStarted = new Promise(resolve => { markFetchStarted = resolve; });
  const fetchGate = new Promise(resolve => { releaseFetch = resolve; });
  const remote = createSupabase({
    tables: {
      workspace_tombstones: [{
        entity_type: 'conversation',
        entity_id: conversationId,
        deleted_at: '2026-07-15T00:03:00.000Z'
      }],
      workspace_conversations: [{
        id: conversationId,
        user_id: userId,
        folder_id: folderId,
        title: 'Stale remote row',
        summary: '',
        model: 'model-1',
        provider: 'provider-1',
        metadata: {},
        archived: false,
        pinned: false,
        created_at: '2026-07-15T00:00:00.000Z',
        updated_at: '2026-07-15T00:01:00.000Z',
        deleted_at: null
      }]
    },
    onFetch: async table => {
      if (table !== 'workspace_conversations') return;
      markFetchStarted();
      await fetchGate;
    }
  });
  const storage = createStorage(createWorkspace(), JSON.stringify(createCleanJournal()), backend);
  const sync = initialize({ storage, remote });
  await fetchStarted;

  const localEdit = createWorkspace();
  localEdit.conversations[0].title = 'Edited locally after remote deletion';
  const persistence = createRuntimeAppDataPersistence({
    getCurrentUser: () => ({ username, authProvider: 'supabase' }),
    getAppData: () => localEdit,
    getAppDataKey: () => appDataKey,
    ...storage.persistenceOptions(),
    createSyncRevision: () => 'tombstoned-conversation-revision'
  });
  await persistence.saveAppData();
  assert.deepEqual(storage.journal().dirtyEntities.conversations, [conversationId]);
  releaseFetch();
  assert.equal((await sync.ready).state, 'ready');

  assert.equal(storage.workspace().conversations.some(item => item.id === conversationId), false);
  assert.deepEqual(storage.workspace().folders[0].conversationIds, []);
});

// ---- With on-demand loading (docs/superpowers/specs/2026-11-12-on-demand-loading-design.md): the sync reads only what it needs and never sends a stub. ----

const secondId = '55555555-5555-4555-8555-555555555555';
const thirdId = '66666666-6666-4666-8666-666666666666';
const bigText = 'x'.repeat(2000);
const manyConversations = () => {
  const base = createWorkspace();
  const extra = id => ({ id, title: `Chat ${id.slice(0, 4)}`, model: 'model-1', provider: 'provider-1', folderId: null, createdAt: '2026-07-15T00:00:00.000Z', genConfig: {}, messages: [{ role: 'user', parts: [{ text: bigText }] }, { role: 'model', parts: [{ text: 'ok' }] }] });
  base.folders = [];
  base.conversations = [{ ...base.conversations[0], folderId: null }, extra(secondId), extra(thirdId)];
  return base;
};

// The fake cloud answering the delta RPC like the real one: every row written gets the next sequence, and a read gives the rows after a watermark.
function installDelta(remote) {
  const tables = { workspace_folders: 'folders', workspace_conversations: 'conversations', workspace_messages: 'messages', workspace_astras: 'astras', workspace_tombstones: 'tombstones' };
  let sequence = 0;
  const original = remote.supabase.rpc.bind(remote.supabase);
  const stamp = () => {
    for (const table of Object.keys(tables)) {
      for (const row of remote.data[table] || []) {
        if (row.sync_seq == null) row.sync_seq = String(++sequence);
      }
    }
  };
  remote.supabase.rpc = async (name, args = {}) => {
    if (name === 'fetch_workspace_delta') {
      stamp();
      const after = BigInt(args.p_after_seq ?? 0);
      const changes = [];
      for (const [table, collection] of Object.entries(tables)) {
        for (const row of remote.data[table] || []) if (BigInt(row.sync_seq) > after) changes.push({ collection, sync_seq: row.sync_seq, row: structuredClone(row) });
      }
      changes.sort((left, right) => (BigInt(left.sync_seq) < BigInt(right.sync_seq) ? -1 : 1));
      const next = changes.length ? changes[changes.length - 1].sync_seq : String(after);
      return { data: { changes, has_more: false, next_seq: next }, error: null };
    }
    const result = await original(name, args);
    stamp();
    return result;
  };
  return remote;
}

// A first session without stubs puts everything in the cloud and acknowledges it; the next session starts with every conversation as a stub.
async function withOnDemand(run, { beforeSecond } = {}) {
  const { startOnDemandLoading, stopOnDemandLoading } = await import('../src/app/runtime/kernel/on-demand-loading.js');
  const { isStub } = await import('../src/app/runtime/kernel/conversation-stub.js');
  const storage = createStorage(manyConversations(), undefined, 'split store');
  const remote = installDelta(createSupabase());
  assert.equal((await initialize({ storage, remote }).ready).state, 'ready');
  assert.equal(remote.data.workspace_conversations.length, 3, 'the first session put every conversation in the cloud');
  // (A session reads its own uploads back as the cloud's changes once; the second one settles that.)
  assert.equal((await initialize({ storage, remote }).ready).state, 'ready');
  const uploadsBefore = remote.calls.uploads.length;
  const store = createWorkspaceStoreV2({ storage, username, stubs: true, logger: { warn() {}, info() {} } });
  storage.getWorkspaceStore = () => store;
  await store.backfillStubs({ limit: 100 });
  const calls = { load: 0, read: [] };
  const originalLoad = store.load;
  const originalRead = store.readConversations;
  store.load = async (...args) => { calls.load += 1; return originalLoad(...args); };
  store.readConversations = async ids => { calls.read.push([...ids]); return originalRead(ids); };
  const loaded = await store.loadStubs();
  assert.equal(loaded.state, 'ready');
  assert.equal(loaded.workspace.conversations.every(isStub), true, 'the test starts with every conversation as a stub');
  startOnDemandLoading({ store, appDataStore: { getConversations: () => loaded.workspace.conversations }, normalizeRecord: conversation => conversation, trimEveryMs: 0 });
  try {
    if (beforeSecond) await beforeSecond({ storage, store, remote, loaded });
    await run({ storage, store, remote, calls, loaded, uploadsBefore });
  } finally {
    stopOnDemandLoading();
  }
}

test('on-demand: a session that finds nothing to send or bring in reads no conversation in full', async () => {
  await withOnDemand(async ({ storage, remote, calls, uploadsBefore }) => {
    const status = await initialize({ storage, remote }).ready;
    assert.equal(status.state, 'ready');
    assert.equal(remote.calls.uploads.length, uploadsBefore, 'nothing was uploaded');
    assert.equal(calls.load, 0, 'the whole workspace was not read');
    assert.deepEqual(calls.read, [], 'no conversation was read in full');
    assert.deepEqual(storage.workspace().conversations.map(conversation => conversation.messages.length), [1, 2, 2], 'nothing was lost from the stored workspace');
  });
});

test('on-demand: only the conversation with a change is read and uploaded; the stubs are neither deleted nor sent', async () => {
  await withOnDemand(async ({ storage, remote, calls }) => {
    remote.calls.uploads.length = 0;
    const status = await initialize({ storage, remote }).ready;
    assert.equal(status.state, 'ready');
    assert.equal(calls.load, 0, 'the whole workspace was not read');
    assert.deepEqual([...new Set(calls.read.flat())], [secondId], 'only the changed conversation was read in full');
    assert.equal(remote.data.workspace_messages.filter(row => row.conversation_id === thirdId && !row.deleted_at).length, 2, 'a stub kept its messages in the cloud');
    assert.equal(remote.data.workspace_messages.filter(row => row.conversation_id === conversationId && !row.deleted_at).length, 1);
    assert.deepEqual(storage.workspace().conversations.map(conversation => conversation.messages.length), [1, 3, 2], 'the change is stored and the others kept their messages');
  }, {
    beforeSecond: async ({ storage, store, loaded }) => {
      // The second conversation gets a message while the others stay stubs: it is read, changed and saved, the journal says which.
      const { hydrateInPlace } = await import('../src/app/runtime/kernel/conversation-stub.js');
      const { found } = await store.readConversations([secondId]);
      const target = loaded.workspace.conversations.find(conversation => conversation.id === secondId);
      hydrateInPlace(target, found.get(secondId));
      target.messages = [...target.messages, { role: 'user', parts: [{ text: 'a new message' }] }];
      const dirty = markCloudSyncJournalDirty(storage.journal(), { username, revision: 'dirty-revision', now: () => '2026-07-15T00:03:00.000Z', dirtyEntities: { conversations: [secondId] } });
      await store.save(loaded.workspace, { beforeWrite: () => ({ extraPuts: [{ key: journalKey, value: JSON.stringify(dirty) }] }) });
      assert.equal(await store.isUnchanged(target), true);
    }
  });
});

test('on-demand: when the record of the cloud is lost, everything is read in full and nothing is lost', async () => {
  await withOnDemand(async ({ storage, remote, calls }) => {
    const status = await initialize({ storage, remote }).ready;
    assert.equal(status.state, 'ready');
    assert.equal(calls.load >= 1, true, 'the whole workspace was read, as the cloud cannot say what changed');
    assert.deepEqual(storage.workspace().conversations.map(conversation => conversation.messages.length), [1, 2, 2], 'every conversation kept its messages');
    assert.equal(remote.data.workspace_messages.filter(row => !row.deleted_at).length, 5, 'and none was cut in the cloud');
  }, {
    beforeSecond: async ({ storage }) => {
      storage.values.delete(`chatCloudCopy_v2_${username}:head`);
    }
  });
});

// ---- what the cloud did not change stays a stub, and what was read but not written is not forgotten (NOU-283) ----
const unappliedKey = `chatCloudSyncRemoteUnapplied_v1_${username}`;
/** A session, with what it told the page. */
async function session({ storage, remote }) {
  const told = [];
  const sync = initialize({ storage, remote, onWorkspaceCommitted: detail => told.push(detail.workspace) });
  assert.equal((await sync.ready).state, 'ready');
  return { sync, told };
}
const stubsOf = async workspace => {
  const { isStub } = await import('../src/app/runtime/kernel/conversation-stub.js');
  return workspace.conversations.map(conversation => isStub(conversation));
};
/** A message of the cloud says something else now (another device), at the same place: the number of messages is what it was. */
const changeInCloud = (remote, id, text) => {
  const row = remote.data.workspace_messages.find(entry => entry.conversation_id === id && entry.role === 'model');
  row.parts = [{ text }];
  delete row.sync_seq;
};
const answerOf = (storage, id) => storage.workspace().conversations.find(conversation => conversation.id === id).messages[1].parts[0].text;

test('on-demand: a start at which nothing changed gives the page the conversations as stubs, writes nothing, and says so once', async () => {
  await withOnDemand(async ({ storage, remote, calls }) => {
    const before = storage.workspace();
    const { told } = await session({ storage, remote });
    assert.equal(told.length, 1);
    assert.deepEqual(await stubsOf(told[0]), [true, true, true]);
    assert.deepEqual(calls.read, []);
    assert.deepEqual(storage.workspace(), before);
  });
});

test('on-demand: a conversation the cloud changed is brought in, also when it has as many messages as before; the others stay stubs', async () => {
  await withOnDemand(async ({ storage, remote }) => {
    changeInCloud(remote, secondId, 'said on another device');
    const { told } = await session({ storage, remote });
    assert.deepEqual(await stubsOf(told[0]), [true, false, true]);
    assert.equal(answerOf(storage, secondId), 'said on another device');
    assert.equal(answerOf(storage, thirdId), 'ok');
    assert.deepEqual(JSON.parse(storage.values.get(unappliedKey)).ids, [], 'and nothing is left to bring in');
  });
});

test('on-demand: a conversation that is lost here, though the cloud did not change it, is asked for and comes back; the others stay stubs', async () => {
  await withOnDemand(async ({ storage, store, remote }) => {
    const { told } = await session({ storage, remote });
    const without = (await store.load()).workspace;
    without.conversations = without.conversations.filter(conversation => conversation.id !== secondId);
    await store.save(without);
    assert.equal(storage.workspace().conversations.length, 2);
    const again = await session({ storage, remote });
    assert.equal(told.length + again.told.length, 2);
    assert.deepEqual(storage.workspace().conversations.map(conversation => [conversation.id, conversation.messages.length]).sort(), [[conversationId, 1], [secondId, 2], [thirdId, 2]].sort());
    assert.deepEqual(await stubsOf(again.told[0]), [true, true, false], 'it comes last, in full');
  });
});

test('a device that is new to the account takes it as it is: nothing is sent, nothing is read again, and the page gets the conversations as stubs', async () => {
  await withOnDemand(async ({ remote }) => {
    const storage = createStorage(manyConversations(), undefined, 'split store');
    storage.values.clear();
    const store = createWorkspaceStoreV2({ storage, username, stubs: true, logger: { warn() {}, info() {} } });
    storage.getWorkspaceStore = () => store;
    store.pageLoaded();
    const uploads = remote.calls.uploads.length;
    const readBack = [];
    const { readConversations, load } = store;
    store.readConversations = async ids => { readBack.push(...ids); return readConversations(ids); };
    store.load = async () => { const given = await load(); if (given.state !== 'absent') readBack.push('all'); return given; };
    const { told } = await session({ storage, remote });
    assert.equal(remote.calls.uploads.length, uploads);
    assert.deepEqual(readBack, []);
    assert.deepEqual(await stubsOf(told[0]), [true, true, true]);
    assert.deepEqual(storage.workspace().conversations.map(conversation => conversation.messages.length), [1, 2, 2]);
    assert.deepEqual([storage.journal().dirty, storage.journal().fullResyncRequired], [false, false]);
  });
});

test('on-demand: a refresh that finds nothing new reads and writes nothing of the workspace, and tells the page nothing', async () => {
  await withOnDemand(async ({ storage, store, remote }) => {
    const { sync, told } = await session({ storage, remote });
    let stubs = 0;
    const { loadStubs } = store;
    store.loadStubs = async () => { stubs += 1; return loadStubs(); };
    const before = sync.getStatus();
    const status = await sync.refresh();
    assert.deepEqual([status.state, status.conversations, stubs, told.length], ['ready', before.conversations, 0, 1]);
    assert.equal((await sync.retry()).state, 'ready');
    assert.equal(stubs, 0);
    changeInCloud(remote, thirdId, 'from another device');
    await sync.refresh();
    assert.equal(answerOf(storage, thirdId), 'from another device');
    assert.equal(told.length, 2);
  });
});

test('on-demand: another tab that read further meanwhile does not let an old answer go up over the cloud\'s', async () => {
  await withOnDemand(async ({ storage, store, remote }) => {
    const { sync } = await session({ storage, remote });
    // The other tab has read a change of this chat and has not put it in the workspace yet; this one renames the chat.
    changeInCloud(remote, secondId, 'from another device');
    const { createPersistentWorkspaceRemoteReader } = await import('../src/app/sync/cloud-sync-v2-remote-state.js');
    const { createConversationShadowRepository } = await import('../src/app/sync/cloud-sync-v2-repository.js');
    await createPersistentWorkspaceRemoteReader({ repository: createConversationShadowRepository({ supabase: remote.supabase, userId }), storage, userId, username }).read();
    const loaded = await store.loadStubs();
    const target = loaded.workspace.conversations.find(conversation => conversation.id === secondId);
    const { hydrateInPlace } = await import('../src/app/runtime/kernel/conversation-stub.js');
    hydrateInPlace(target, (await store.readConversations([secondId])).found.get(secondId));
    target.title = 'Renamed here';
    const dirty = markCloudSyncJournalDirty(storage.journal(), { username, revision: 'renamed', now: () => '2026-07-15T00:03:00.000Z', dirtyEntities: { conversations: [secondId] } });
    await store.save(loaded.workspace, { beforeWrite: () => ({ extraPuts: [{ key: journalKey, value: JSON.stringify(dirty) }] }) });
    sync.captureWorkspace(loaded.workspace, { revision: 'renamed' });
    await sync.flush();
    assert.equal(sync.getStatus().state, 'ready');
    assert.equal(remote.data.workspace_messages.find(row => row.conversation_id === secondId && row.role === 'model').parts[0].text, 'from another device');
    assert.equal(remote.data.workspace_conversations.find(row => row.id === secondId).title, 'Renamed here');
    assert.equal(answerOf(storage, secondId), 'from another device');
  });
});

test('on-demand: a page that was closed after it had read the cloud and before it wrote brings the change in at the next start, though the cloud calls nothing changed then', async () => {
  await withOnDemand(async ({ storage, store, remote }) => {
    changeInCloud(remote, secondId, 'said on another device');
    const { save } = store;
    store.save = async () => { throw new Error('the page was closed'); };
    await initialize({ storage, remote }).ready;
    store.save = save;
    assert.equal(answerOf(storage, secondId), 'ok', 'it is not written');
    assert.deepEqual(JSON.parse(storage.values.get(unappliedKey)).ids, [secondId], 'but remembered');
    // (Another change is read meanwhile by a session that fails too: both are remembered.)
    changeInCloud(remote, thirdId, 'and this');
    store.save = async () => { throw new Error('closed again'); };
    await initialize({ storage, remote }).ready;
    store.save = save;
    assert.deepEqual(JSON.parse(storage.values.get(unappliedKey)).ids.sort(), [secondId, thirdId].sort());
    await session({ storage, remote });
    assert.deepEqual([answerOf(storage, secondId), answerOf(storage, thirdId)], ['said on another device', 'and this']);
    assert.deepEqual(JSON.parse(storage.values.get(unappliedKey)).ids, []);
  });
});

for (const [name, spoil] of [
  ['is missing (an older version of the page kept none)', values => values.delete(unappliedKey)],
  ['belongs to another reading of the cloud', values => values.set(unappliedKey, JSON.stringify({ watermark: '1', ids: [] }))],
  ['cannot be read', values => values.set(unappliedKey, '{"watermark"')]
]) {
  test(`on-demand: when the record of what is not brought in yet ${name}, every conversation is put together with the cloud's once`, async () => {
    await withOnDemand(async ({ storage, remote }) => {
      // This device has an old answer, and the cloud's copy it keeps has the new one.
      const copyKey = `chatCloudCopy_v2_${username}:chat:${secondId}`;
      const copy = JSON.parse(storage.values.get(copyKey));
      const text = 'long said, never written here';
      copy.messages.find(row => row.role === 'model').parts = [{ text }];
      storage.values.set(copyKey, JSON.stringify(copy));
      remote.data.workspace_messages.find(row => row.conversation_id === secondId && row.role === 'model').parts = [{ text }];
      spoil(storage.values);
      await session({ storage, remote });
      assert.equal(answerOf(storage, secondId), text);
      assert.deepEqual(JSON.parse(storage.values.get(unappliedKey)).ids, []);
      const { told } = await session({ storage, remote });
      assert.deepEqual(await stubsOf(told[0]), [true, true, true], 'and from then on they stay stubs');
    });
  });
}

