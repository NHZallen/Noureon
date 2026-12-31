// Several devices of one account on the real database functions (PGlite with every migration), each with the real storage format, the real save, the real sync and the real code that takes a sync into the page.
// Only the storage, the network and the screen are stood in for, and each can fail: a request that never arrives, an answer that is lost, a page that is closed in the middle of anything.

import { webcrypto } from 'node:crypto';

import { createCloudWorkspaceLiveLifecycle } from '../../src/app/runtime/features/cloud-workspace-live-lifecycle.js';
import { createRuntimeAppDataPersistence } from '../../src/app/runtime/kernel/app-data-persistence.js';
import { normalizeConversationRecord, normalizeLoadedLegacyAppData } from '../../src/app/runtime/kernel/app-data-normalization.js';
import { createRuntimeAppDataStore } from '../../src/app/runtime/kernel/app-data-store.js';
import { hydrateInPlace, isStub, refreezeStubs } from '../../src/app/runtime/kernel/conversation-stub.js';
import { createWorkspaceStoreV2 } from '../../src/app/runtime/kernel/workspace-store-v2.js';
import { SERVICES, getService } from '../../src/app/runtime/services.js';
import { initializeConversationShadowSync } from '../../src/app/sync/cloud-sync-v2.js';
import { mergeConversationVersions } from '../../src/app/sync/cloud-sync-versioning.js';

const quiet = { warn() {}, error() {}, info() {} };
const literal = (value) => (value === null ? 'null' : `'${String(value).replaceAll("'", "''")}'`);

/** The page's client of the database: what the sync uses of supabase-js. `fails(when)` ('before' or 'after' the database has done it) says whether this request goes wrong there. */
export function clientOf(database, userId, fails, told = () => {}) {
  const as = database.asUser(userId);
  const refused = (error) => ({ data: null, error: { message: error.message, code: error.code || '' } });
  const ask = async (work) => {
    if (fails('before')) return refused(new Error('Failed to fetch'));
    let given;
    try { given = { data: await work(), error: null }; } catch (error) { given = refused(error); }
    return fails('after') ? refused(new Error('Failed to fetch')) : given;
  };
  const from = (table) => {
    const where = [];
    let columns = '*';
    let order = [];
    let limit = '';
    const rows = async () => (await as.query(`select coalesce(json_agg(r), '[]') as v from (select ${columns} from public.${table}${where.length ? ` where ${where.join(' and ')}` : ''}${order.length ? ` order by ${order.join(', ')}` : ''}${limit}) r`))[0].v;
    const query = {
      select(names) { columns = names; return query; },
      eq(column, value) { where.push(`${column}::text = ${literal(value)}`); return query; },
      in(column, values) { where.push(values.length ? `${column}::text in (${values.map(literal).join(',')})` : 'false'); return query; },
      order(column) { order = [...order, column]; return query; },
      limit(count) { limit = ` limit ${count}`; return query; },
      range(start, end) { limit = ` limit ${end - start + 1} offset ${start}`; return ask(rows); },
      maybeSingle: () => ask(async () => (await rows())[0] || null),
      upsert: (given) => ask(async () => {
        const list = Array.isArray(given) ? given : [given];
        const names = Object.keys(list[0]);
        await as.query(`insert into public.${table} (${names.join(', ')}) select ${names.join(', ')} from json_populate_recordset(null::public.${table}, $1::json) on conflict (${table === 'sync_profiles' ? 'user_id' : 'id'}) do update set ${names.map((name) => `${name} = excluded.${name}`).join(', ')}`, [JSON.stringify(list)]);
        return null;
      }),
      then: (resolve, reject) => ask(rows).then(resolve, reject)
    };
    return query;
  };
  const rpc = (name, args = {}) => ask(async () => {
    told(name);
    const names = Object.keys(args);
    const values = names.map((key) => (typeof args[key] === 'object' && !Array.isArray(args[key]) || key === 'p_rows' ? JSON.stringify(args[key]) : args[key]));
    const call = `public.${name}(${names.map((key, index) => `${key} => $${index + 1}${key === 'p_rows' ? '::jsonb' : ''}`).join(', ')})`;
    // (The functions that give nothing cannot be put in to_json.)
    const gives = /^(upsert_|permanently_)/.test(name) ? `select ${call}::text as v` : `select to_json(${call}) as v`;
    return (await as.query(gives, values))[0]?.v ?? null;
  });
  return { from, rpc };
}

/** What the page gives a chat that lacks it, as the app does: the settings of a new chat, the council's; and a model it knows for one it does not (`models`). */
export const pageHabits = (models = null) => {
  let council = 0;
  return {
    defaultGenConfig: { temperature: 0.7, maxTokens: null },
    normalizeCouncilConfig: (value) => ({ enabled: false, mode: 'consensus', participantModelIds: [], ...(value || { note: `council ${council += 1}` }) }),
    normalizeConversationModel: (conversation) => { if (models && !models.includes(conversation.model)) Object.assign(conversation, { model: models[0], provider: 'fallback' }); }
  };
};

/** One device. Its storage outlives the page: `open()` is a page load, `close()` the end of the page at once. `luck` = { network, close }: how often a request fails, and a storage step is the last one. */
export function createDevice({ name, database, userId, random, luck, now, onDemand = false, models = null }) {
  const values = new Map();
  const count = { writes: 0, requests: [] };
  const habits = pageHabits(models);
  const username = `supabase:${userId}`;
  let page = null;

  function open() {
    const life = { over: false };
    const step = () => {
      if (life.over) throw new Error('the page is closed');
      if (random() < luck.close) { life.over = true; throw new Error('the page is closed'); }
    };
    const write = (puts, removes = []) => { count.writes += puts.length + removes.length; for (const { key, value } of puts) values.set(key, value); for (const key of removes) values.delete(key); };
    const storage = {
      getItem: async (key) => { step(); return values.get(key) ?? null; },
      readItems: async (keys) => { step(); return keys.map((key) => values.get(key) ?? null); },
      setItem: async (key, value) => { step(); write([{ key, value }]); },
      removeItem: async (key) => { step(); values.delete(key); },
      setItemsAtomic: async (entries) => { step(); write(entries); },
      applyAtomic: async ({ puts = [], removes = [] }) => { step(); write(puts, removes); },
      getKeys: async () => [...values.keys()]
    };
    const store = createWorkspaceStoreV2({ storage, username, now, logger: quiet, stubs: onDemand, mergeVersions: mergeConversationVersions });
    const data = createRuntimeAppDataStore();
    const listeners = new Map();
    const window = { addEventListener: (event, listener) => listeners.set(event, listener) };
    const options = { defaultFolder: { id: 'root', name: 'root' }, ...habits };
    createCloudWorkspaceLiveLifecycle({
      window, appDataStore: data, configAccess: { getConfig: () => ({}) }, getDefaultFolder: () => options.defaultFolder, getDefaultGenConfig: () => habits.defaultGenConfig, normalizeCouncilConfig: habits.normalizeCouncilConfig, normalizeConversationModel: habits.normalizeConversationModel,
      models: [], maxCouncilModels: 4, getCouncilTranslatorCandidates: () => [], getSingleTranslatorCandidates: () => [], applyUiTheme: () => {}, renderAll: () => {}, renderSidebar: () => {}, renderChat: () => {}, logger: quiet, hydrateConversation: null
    });
    getService(SERVICES.cloudRuntimeReady)();
    const online = { value: true };
    const supabase = clientOf(database, userId, () => life.over || !online.value || random() < luck.network, (name) => count.requests.push(name));
    let sync = null;
    const { saveAppData } = createRuntimeAppDataPersistence({
      getCurrentUser: () => ({ username, authProvider: 'supabase' }), getAppData: () => data.getSnapshot(), getAppDataKey: () => `chatAppData_v8.6_${username}`, getWorkspaceStore: () => store,
      setItem: storage.setItem, readItem: storage.getItem, readItems: storage.readItems, setItemsAtomic: storage.setItemsAtomic, createSyncRevision: () => webcrypto.randomUUID(), now, logger: quiet,
      onSaved: (snapshot, metadata) => { sync?.captureWorkspace(snapshot, metadata); }
    });
    const start = async () => {
      const loaded = onDemand ? await store.loadStubs() : await store.load();
            data.replaceAll(normalizeLoadedLegacyAppData({ rawData: loaded.workspace || { conversations: [], folders: [], astras: [], personalMemories: [] }, ...options }));
      refreezeStubs(data.getConversations());
      if (loaded.state === 'absent') store.pageLoaded(); else store.pageLoaded(loaded, data.getConversations());
      if (loaded.state === 'absent') await store.save(data.getSnapshot(), { ofPage: true });
      sync = initializeConversationShadowSync({
        window: {}, supabase, storage, user: { id: userId }, username, getWorkspaceStore: () => store, cryptoProvider: webcrypto, schedule: () => 1, cancel: () => {}, logger: quiet,
        onWorkspaceCommitted: (detail) => {
          if (life.over) return;
          listeners.get('astra:cloud-workspace-committed')({ detail });
        }
      });
      await sync.ready;
    };
    const find = (id) => data.getConversations().find((entry) => entry.id === id);
    page = {
      life, online, store, data, find,
      started: start(),
      whole: async (id) => { const entry = find(id); if (entry && isStub(entry)) { const { found, versions } = await store.readConversations([id]); if (found.get(id)) { const full = normalizeConversationRecord(found.get(id), options); store.pageFilled(full, versions.get(id), entry); hydrateInPlace(entry, full); } } return entry; },
      save: () => saveAppData(),
      flush: () => sync.flush(),
      refresh: (how) => sync.refresh(how),
      retry: () => sync.retry(),
      status: () => sync.getStatus()
    };
    return page;
  }

  return {
    name, values, username, count,
    get page() { return page; },
    async open() { const opened = open(); await opened.started; return opened; },
    close() { if (page) page.life.over = true; }
  };
}
