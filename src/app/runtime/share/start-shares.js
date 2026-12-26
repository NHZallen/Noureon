// Starts sharing for the page (docs/superpowers/specs/2026-10-31-conversation-share-design.md): keeps the list of the person's shares, opens the dialog when a menu asks (the event
// `astra:share-conversation`), draws the card "Shared items" in the Data tab and warns before a shared conversation is deleted. It is loaded after the page; a reply never waits for it.

import { ensureConversationsLoaded } from '../kernel/on-demand-loading.js';
import { getAnnouncedUser, USER_READY_EVENT } from '../features/user-ready.js';
import { getSupabaseClient } from '../../auth/supabase-client.js';
import { SERVICES, getService } from '../services.js';
import { createShareClient } from './share-client.js';
import { createShareState } from './share-state.js';
import { setShares } from './share-ref.js';
import { MODELS } from '../shell/model-registry.js';
import { getDefaultGenConfig } from '../shell/conversation-actions.js';
import { createDisabledCouncilConfig } from '../shell/conversation-council-state.js';
import { getStorageUsage } from '../cli/storage-client.js';
import { PENDING_SHARE_KEY } from '../../share-page/share-route.js';
import { getSupabaseUrl } from '../../auth/supabase-client.js';
import { openShareDialog } from '../../ui/share/share-dialog.js';
import { ensureSharedItemsCard } from '../../ui/share/shared-items-card.js';

export const SHARE_EVENT = 'astra:share-conversation';
const PENDING_MAX_MS = 60 * 60 * 1000;
const LIST_WAIT_MS = 8000;

/** `promise`, or { ok: false, code: 'timeout' } when it has not answered in `ms`. */
const waitAtMost = (promise, ms) => new Promise((resolve) => {
  const timer = setTimeout(() => resolve({ ok: false, code: 'timeout' }), ms);
  Promise.resolve(promise).then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve({ ok: false, code: 'failed' }); });
});

const nameOf = (user) => {
  const candidate = String(user?.displayName || user?.username || '').trim();
  return candidate && !candidate.includes('@') ? candidate : '';
};

export function startShares({ document, window = globalThis.window, configAccess, dataStore, i18n, saveAppData, showNotification, showCustomConfirm, renderSidebar, openConversation = () => {}, client = null, storage = null, supabase = null, quota = getStorageUsage }) {
  const state = createShareState();
  const shareClientSupabase = () => { if (supabase) return supabase; try { return getSupabaseClient(); } catch { return null; } };
  const shareClient = client || createShareClient({ getSupabase: shareClientSupabase });
  const text = (key, values = {}) => {
    const table = i18n[configAccess.getUiLanguage()] || i18n['zh-TW'] || {};
    return String(table[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => (values[name] ?? ''));
  };
  const cloudOn = () => getService(SERVICES.cloudSync)?.getStatus?.()?.enabled === true;
  const conversationOf = (id) => (dataStore.getConversations() || []).find((entry) => entry.id === id);
  let loading = null;

  async function reload() {
    if (!cloudOn()) { state.clear(); return; }
    // A list that never answers must not stay "being read" for good: after a while it is given up, and the next call asks again.
    loading = loading || waitAtMost(shareClient.list(), LIST_WAIT_MS).then((result) => { if (result.ok) state.replace(result.items); return result; }).finally(() => { loading = null; });
    return loading;
  }
  // The conversation has to be in the cloud before the server can read it.
  const flush = async () => {
    try { await saveAppData({ immediateCloudSync: true }); } catch { /* the server says if the conversation is not there */ }
    try { await getService(SERVICES.cloudSync)?.flush?.(); } catch { /* same */ }
  };
  const copy = async (value) => {
    try { await (window?.navigator || globalThis.navigator).clipboard.writeText(value); return true; } catch { return false; }
  };

  async function open(conversationId) {
    const conversation = conversationOf(conversationId);
    if (!conversation) return;
    // (Signed in with the sync still on its way is not the same as having no cloud account.)
    if (!cloudOn()) { showNotification(text(getAnnouncedUser()?.supabaseUserId ? 'csSyncStarting' : 'csNeedCloud'), 'error'); return; }
    if (conversation.isTemporary) { showNotification(text('csTemporary'), 'error'); return; }
    try { await ensureConversationsLoaded([conversationId]); } catch { showNotification(text('conversationReadFailed'), 'error'); return; }
    if (!(conversation.messages || []).some((message) => !message.deletedAt)) { showNotification(text('csEmpty'), 'error'); return; }
    if (!state.isLoaded()) await reload();
    await openShareDialog({
      document, text, client: shareClient, state, conversation, ownerName: nameOf(getAnnouncedUser()),
      existing: state.activeFor(conversationId)[0] || null, flush, copy, notify: showNotification,
      confirm: (message, title) => showCustomConfirm(message, title)
    });
  }

  // The warning is a help, never a gate: it uses only what is already known (the list is read when the account is ready), and deleting never waits for the network. A list that is not
  // there yet is asked for in the background, and the conversation is deleted as it always was.
  async function confirmDelete(ids) {
    try {
      if (!cloudOn()) return true;
      if (!state.isLoaded()) { void reload(); return true; }
      const count = [...ids].reduce((sum, id) => sum + state.activeFor(id).length, 0);
      if (count === 0) return true;
      return await showCustomConfirm(text('csDeleteBody', { n: count }), text('csDeleteTitle'));
    } catch {
      return true;
    }
  }

  // ----- A shared conversation to be read in the app (shared-view.js): its address opened by someone signed in, or "continue" on the public page before signing in. The code waits in the storage of the site.
  const pendingStorage = () => storage || (() => { try { return globalThis.localStorage || null; } catch { return null; } })();
  const dropPending = () => { try { pendingStorage()?.removeItem(PENDING_SHARE_KEY); } catch { /* nothing */ } };
  const readPending = () => {
    try {
      const pending = JSON.parse(pendingStorage()?.getItem(PENDING_SHARE_KEY) || 'null');
      if (pending && /^[A-Za-z0-9]{24,64}$/.test(String(pending.code)) && Date.now() - Number(pending.at) < PENDING_MAX_MS) return pending;
    } catch { /* not ours */ }
    dropPending();
    return null;
  };
  let views = null;
  const sharedViews = () => (views ||= import('./shared-view.js').then(({ createSharedViews }) => createSharedViews({
    document, window, dataStore, saveAppData, showNotification, renderSidebar, openConversation,
    getLanguage: () => configAccess.getUiLanguage(), getTexts: text, database: shareClientSupabase(), quota, fetchImpl: window.fetch.bind(window), baseUrl: getSupabaseUrl(),
    // (Asked of the database itself: it needs the account, not the sync.)
    listMine: async () => { const result = state.isLoaded() ? { ok: true, items: state.all() } : await waitAtMost(shareClient.list(), LIST_WAIT_MS); return result.ok ? result.items : []; },
    // A conversation of a share starts with the reader's own model and settings.
    defaults: () => {
      const config = configAccess.getConfig();
      const model = MODELS.find((entry) => entry.id === config.lastUsedModel) || MODELS.find((entry) => entry.id === config.defaultModel) || MODELS[0];
      return { model: model.id, provider: model.provider, genConfig: getDefaultGenConfig(), council: createDisabledCouncilConfig(config.lastCouncilConfig) };
    }
  })));
  let opening = false;
  let again = null;
  async function takePending() {
    const pending = readPending();
    if (!pending || opening) return;
    const user = getAnnouncedUser();
    if (!user) return; // not signed in yet: the key stays for after the login
    if (!user.supabaseUserId) { dropPending(); showNotification(text('csImportNeedSignIn'), 'error'); return; }
    // (Reading needs the account, not the sync. The first chat of the page has to be there, which the loading screen still up says it is not: that new chat would take the place of the shared one.)
    if (!document.getElementById('app-container')?.classList.contains('visible') || document.querySelector('[data-startup-skeleton]')) { again ||= setTimeout(() => { again = null; void takePending(); }, 250); return; }
    opening = true;
    dropPending();
    try {
      await (await sharedViews()).open(pending.code);
    } catch (error) {
      console.warn('The shared conversation could not be opened.', error);
      showNotification(text('csImportFailed'), 'error');
    } finally { opening = false; }
  }
  // Looked for now, and again when the page tells who is signed in (after the login).
  setTimeout(() => { void takePending(); }, 0);

  // Branch Chat starts here because it needs the same hands (the conversations, the save, the sidebar, opening a conversation) and the shell has no room for another line (check:sizes).
  import('../branch/start-branch.js').then(({ startBranch }) => startBranch({ document, window, configAccess, dataStore, i18n, saveAppData, showNotification, renderSidebar, openConversation })).catch((error) => console.warn('Branching did not start.', error));
  import('../project-sharing/start-project-sharing.js').then(({ startProjectSharing }) => startProjectSharing({ document, window, configAccess, dataStore, i18n, saveAppData, showNotification, renderSidebar, openConversation, supabase: shareClientSupabase() })).catch((error) => console.warn('Project sharing did not start.', error));
  window.addEventListener(SHARE_EVENT, (event) => { void open(String(event.detail?.id || '')); });
  document.addEventListener(USER_READY_EVENT, () => { state.clear(); void reload(); void takePending(); });
  // The card of the Data tab is drawn each time the settings are opened (settings-vision-check-section.js asks for it through share-ref.js).
  const ensureCard = (args) => ensureSharedItemsCard({ ...args, state, client: shareClient, text, reload, cloudOn, copy, notify: showNotification, confirm: (message, title) => showCustomConfirm(message, title) });
  // (The views are there once a shared conversation is on the screen.)
  const promote = async (conversation) => (await sharedViews()).promote(conversation);
  return setShares({ state, open, reload, ensureCard, promote, confirmDelete: (ids) => confirmDelete(typeof ids === 'string' ? [ids] : ids) });
}
