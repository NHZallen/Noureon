// Starts the spaces for the page (docs/superpowers/specs/2026-12-27-spaces-design.md): the list of the side bar, the cards in a chat, the open space, what can be done with one, and the addresses that open them.
// The screens (ui/spaces/) are loaded when there is a space to show; a reply never waits for any of it.

import { MEMORY_UPDATED_EVENT, MESSAGE_DRAWN_EVENT } from '../../ui/memory-notes/memory-events.js';
import { createMenuNeighbour } from '../../ui/pages/page-and-menu.js';
import { PENDING_SPACE_KEY, SPACE_EVENT, setOpenSpace, spacesBeingMade, takeServerMaking } from '../../ui/spaces/space-events.js';
import { spaceText } from '../../ui/spaces/space-texts.js';
import { whenCalm } from '../../ui/motion/calm.js';
import { USER_READY_EVENT, getAnnouncedUser, hasCloudAccount } from '../features/user-ready.js';
import { SERVICES, getService } from '../services.js';
import { createSpaceClient } from './space-client.js';

const WARM_MS = 2500;
const KEYS_MS = 20_000;
const LIST_MS = 5 * 60_000;
const MAKING_MS = 3000;
const PENDING_MAX_MS = 60 * 60 * 1000;
const PERSONAL = ['files', 'storage', 'account', 'usage', 'chats', 'projects', 'memory', 'tasks', 'connectors', 'camera', 'microphone', 'location', 'model', 'search'];

const isMarked = (message) => Boolean(message?.metadata?.spaceUpdates?.length);

/**
 * deps: document, configAccess (getUiLanguage), dataStore, showNotification, loadChat(id), startNewChat(), getCurrentConversationId(), getMessageInput(), storage. `sidebar(deps)` makes the part of the side bar
 * (ui/spaces/sidebar-spaces.js). Returns { client, open(id, from), act(name, space, anchor), create(), page() }.
 */
export function startSpaces({ document, configAccess, dataStore, showNotification = () => {}, loadChat = async () => {}, startNewChat = async () => {}, getCurrentConversationId = () => null, getMessageInput = () => document.getElementById('message-input'), client = null, load = null, storage = undefined, onReady = () => {} }) {
  const win = document.defaultView || globalThis;
  const language = () => configAccess.getUiLanguage();
  const t = (key, values) => spaceText(language(), key, values);
  const kept = storage === undefined ? (() => { try { return win.localStorage; } catch { return null; } })() : storage;
  const replyParts = () => getService(SERVICES.replyParts);
  const getKey = (provider) => replyParts()?.getApiKeyForProvider?.(provider) || '';
  const userId = () => String(getAnnouncedUser()?.supabaseUserId || '');
  const spaces = client || createSpaceClient({ getKey, getConfig: () => replyParts()?.getConfig?.() || {}, userId, storage: kept });
  const menuOfPage = createMenuNeighbour({ document, name: 'spaces' });
  const say = (key, tone = 'success', values = {}) => showNotification(t(key, values), tone);
  const chatOf = (space) => { const chat = space?.conversationId && dataStore.getConversations().find((one) => one.id === space.conversationId); return chat && !chat.deletedAt ? chat : null; };

  // The screens and their styles are a part of their own, loaded the first time.
  const importParts = load || (async () => {
    const styles = [import('../../../styles/projects.css'), import('../../../styles/projects-wide.css'), import('../../../styles/project-motion.css'), import('../../../styles/projects-composer.css'), import('../../../styles/schedule.css'), import('../../../styles/browser-focus.css'), import('../../../styles/browser-panel-composer.css'), import('../../../styles/spaces.css')];
    const [card, page, menu, share] = await Promise.all([import('../../ui/spaces/space-card.js'), import('../../ui/spaces/space-page.js'), import('../../ui/spaces/space-menu.js'), import('../../ui/spaces/space-share.js'), ...styles.map((style) => style.catch((error) => console.warn('A style of the spaces did not load.', error)))]);
    return { ...card, ...page, ...menu, ...share };
  });
  let loading = null;
  let parts = null;
  const loadParts = () => (loading ||= importParts().then((got) => { parts = got; return got; }).catch((error) => { loading = null; throw error; }));

  // ----- what a space asks for: its button that writes into the chat is answered here, everything else by the server
  const serve = async (space, name, args) => {
    if (name === 'tell') return tell(space, args);
    if (name === 'transcribe') {
      // (It may hear only where it may listen: a space of somebody else that did not say so gets no words either.)
      if (!space.granted || (space.added && !space.uses.includes('microphone'))) throw new Error('This space may not use the microphone.');
      return (await import('./space-transcribe.js')).transcribeForSpace({ window: win, language: language(), bytes: args.bytes, wanted: args.language, ask: (question) => parts.askSpaceQuestion({ document, language: language(), ...question }) });
    }
    return spaces.serve(space.id, name, args, { provider: space.provider });
  };
  let telling = false;
  const tell = async (space, { text, data }) => {
    const words = String(text || '').trim().slice(0, 4000);
    if (!words || telling) return false;
    telling = true;
    try {
      if (data !== null && data !== undefined) await spaces.tell(space.id, data);
      await toChat(space);
      // (On a computer the chat comes beside the space; where there is no room for both, the space goes.)
      if (!page?.showChat()) page?.close();
      const { askInChat } = await import('../../ui/apps/ask-in-chat.js');
      askInChat(words);
      return true;
    } finally { telling = false; }
  };

  // ----- its chat. A space whose chat is gone, or that never had one (it was shared), gets the new one.
  let newChatOf = null;
  const toChat = async (space) => {
    const chat = chatOf(space);
    if (chat) { if (getCurrentConversationId() !== chat.id) await loadChat(chat.id); return; }
    if (newChatOf?.space === space.id && newChatOf.chat === getCurrentConversationId()) return;
    await startNewChat({ keepSidebarOpen: false });
    newChatOf = { space: space.id, chat: getCurrentConversationId() };
  };
  setOpenSpace(() => {
    const here = getCurrentConversationId();
    if (newChatOf && newChatOf.chat === here) return { id: newChatOf.space, here: true };
    const open = page?.current;
    return open ? { id: open.id, here: !chatOf(open) } : null;
  });

  // ----- the open space
  let page = null;
  let cards = null;
  // (The left menu of a phone lies over the chat: what runs in the cards rests, so that the menu scrolls freely.)
  const restUnderMenu = () => {
    const panel = document.getElementById('sidebar');
    if (!panel || !win.MutationObserver) return;
    const tell = () => cards?.cover(panel.classList.contains('open') && !win.matchMedia?.('(min-width: 1024px)').matches, 'menu');
    new win.MutationObserver(tell).observe(panel, { attributes: true, attributeFilter: ['class'] });
    tell();
  };
  const stage = async () => {
    const { createSpacePage, createSpaceCards } = await loadParts();
    if (!cards) {
      cards = createSpaceCards({ document, language, client: spaces, serve, open: (space, rect) => { void open(space.id, rect); }, menu: (space, anchor) => { void showMenu(space, 'card', { anchor }); } });
      restUnderMenu();
    }
    page ||= createSpacePage({
      document, language, client: spaces, serve, storage: kept, toChat: (space) => { void toChat(space); }, menu: (space, anchor) => { void showMenu(space, 'open', { anchor }); }, backOut: () => menuOfPage.bring(),
      allow: async (space) => {
        const personal = PERSONAL.filter((name) => space.uses.includes(name));
        if (!personal.length) return true;
        const { askSpaceAllowance } = parts;
        return await askSpaceAllowance({ document, language: language(), space, personal }) && (await spaces.grant(space.id)).ok;
      },
      onOpen: (shown) => { menuOfPage.watch(shown); cards?.cover(!shown.isBeside); told(); },
      onClose: (id) => { cards?.cover(false); cards?.stale(id); told(); }
    });
    return { page, cards };
  };
  /** Opens a space: at once with what is known of it. `from`: the box of the card it grows out of. */
  const open = async (id, from = null) => {
    const space = (spaces.known || []).find((one) => one.id === id) || (await spaces.open(id)).opened?.space;
    if (!space) { say('gone', 'info'); return; }
    menuOfPage.opens();
    if (!from) menuOfPage.shut();
    await stage();
    page.open(space, { from });
    syncPage();
    // (Beside it stands its own chat: that is where it is changed.)
    if (page.isBeside && chatOf(space) && getCurrentConversationId() !== space.conversationId) await loadChat(space.conversationId);
  };

  // ----- a space that a reply is making or changing now (space-events.js): its row in the menu, and the page that shows it
  const entryFor = (view) => view && spacesBeingMade().find((one) => (view.runId ? one.runId === view.runId : one.spaceId === view.id));
  const syncPage = () => page?.progress(entryFor(page.view) || null);
  const openMaking = async (runId) => {
    const entry = spacesBeingMade().find((one) => one.runId === runId);
    if (!entry) return;
    menuOfPage.opens();
    menuOfPage.shut();
    await stage();
    page.openMaking(entry);
    if (page.isBeside && entry.conversationId && getCurrentConversationId() !== entry.conversationId) await loadChat(entry.conversationId);
  };
  const followMaking = async (detail) => {
    if (detail.event === 'over') {
      const { was } = detail;
      told();
      if (page?.view?.runId === detail.runId) {
        // (A reply that was only asked about may have ended between two questions: the list says whether its chat got a space.)
        if (!was.live) await fresh();
        const made = was.checkedAt && was.spaceId ? was.spaceId : was.live ? '' : (spaces.known || []).find((one) => one.conversationId === was.conversationId && Date.parse(one.updatedAt) >= was.since)?.id;
        if (made) await open(made); else page.notMade();
      } else if (!was.live) {
        await fresh();
        // (A reply this page did not follow changed the space that is open: it is loaded anew before it is shown.)
        if (was.spaceId && page?.view?.id === was.spaceId) await page.reload(was.spaceId);
      }
      syncPage();
      return;
    }
    // (It is there from now on: the list has it, and the page that was watching it grow shows the space itself.)
    if (detail.event === 'stage' && detail.stage === 'checking') {
      await fresh();
      if (page?.view?.runId === detail.runId) await open(detail.id);
    }
    syncPage();
    if (detail.changed) told();
  };

  // ----- the replies this page does not follow (it was loaded anew, and follows only the reply of the chat it shows): the server says what they are making
  let asking = null;
  const askMaking = async () => {
    win.clearTimeout(asking);
    asking = null;
    if (!hasCloudAccount() || document.visibilityState === 'hidden') return;
    const list = await spaces.making();
    if (list) takeServerMaking(list, document);
    if (spacesBeingMade().some((one) => !one.live)) asking = win.setTimeout(() => { void askMaking(); }, MAKING_MS);
  };

  // ----- what can be done with one
  let menu = null;
  const showMenu = async (space, place, { anchor = null, point = null } = {}) => {
    if (menu?.anchor && menu.anchor === anchor) { menu.close(); return; }
    menu?.close();
    const { openSpaceMenu } = await loadParts();
    const latest = (spaces.known || []).find((one) => one.id === space.id) || space;
    menu = openSpaceMenu({ document, language: language(), space: latest, place, anchor, point, act: (name, one) => { void act(name, one, anchor); }, onClose: () => { menu = null; } });
  };
  const act = async (name, space, anchor = null) => {
    const { askSpaceIcon, askSpaceName, askSpaceRemoval, openSpaceShare } = await loadParts();
    if (name === 'share') { openSpaceShare({ document, language: language(), space, client: spaces, name: getAnnouncedUser()?.displayName || '', notify: showNotification }); return; }
    let result = null;
    if (name === 'pin') result = await spaces.set(space.id, { pinned: !space.pinned });
    else if (name === 'rename') { const given = await askSpaceName({ document, language: language(), space }); if (given) result = await spaces.set(space.id, { name: given }); } else if (name === 'icon') { const icon = await askSpaceIcon({ document, language: language(), space, anchor }); if (icon) result = await spaces.set(space.id, { icon }); } else if (name === 'remove') {
      if (!await askSpaceRemoval({ document, language: language(), space })) return;
      page?.forget(space.id);
      result = await spaces.remove(space.id);
    }
    if (result && !result.ok) say(result.reason, 'error');
    if (result?.space) page?.changed(result.space);
  };
  /** "Create a space": the chat, with the beginning of the sentence in the box and the caret after it. */
  const create = async () => {
    if (!hasCloudAccount()) { say('needAccount', 'error'); return; }
    page?.close();
    menuOfPage.shut();
    // (In the press itself: an iPhone raises its keyboard only then.)
    const input = getMessageInput();
    input?.focus?.();
    await startNewChat({ keepSidebarOpen: false });
    if (!input) return;
    input.value = t('prefill');
    input.dispatchEvent(new win.Event('input', { bubbles: true }));
    // (Not once more when it is typed in already: an iPhone would look anew where it stands and move the page.)
    if (document.activeElement !== input) input.focus();
    const range = document.createRange();
    range.selectNodeContents(input);
    range.collapse(false);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  // ----- the cards of a chat, and what a reply says while it makes one
  const mark = async (element, message) => { if (!isMarked(message)) return; await stage(); cards.mark(element, message); };
  const markOpenChat = () => {
    const chat = dataStore.getConversations().find((one) => one.id === getCurrentConversationId());
    if (!chat?.messages?.some(isMarked)) return;
    for (const element of document.querySelectorAll('[data-message-index]')) void mark(element, chat.messages[Number(element.dataset.messageIndex)]).catch(() => {});
  };
  document.addEventListener(MESSAGE_DRAWN_EVENT, (event) => { void mark(event.detail?.element, event.detail?.message).catch((error) => console.warn('The card of a space could not be drawn.', error)); });
  document.addEventListener(SPACE_EVENT, (event) => {
    const detail = event.detail || {};
    if (detail.event === 'over') { if (!detail.was) return; cards?.over(detail.runId); }
    void followMaking(detail).catch((error) => console.warn('The space being made could not be followed.', error));
    // (The cards of a space that is being changed, also those of earlier replies, show the bar.)
    if (detail.changed) cards?.refresh();
    // (What the server only told of has no message on this page to draw a card in.)
    if (detail.polled || (detail.event !== 'check' && !(detail.event === 'stage' && detail.stage === 'writing'))) return;
    void stage().then(() => cards.live(detail)).catch((error) => { console.warn('A space that is being made could not be shown.', error); if (detail.event === 'check') void spaces.report(detail.runId, detail.id, { errors: [], picture: null }); });
    if (detail.event === 'check') void page?.reload(detail.space.id);
  });
  document.addEventListener(MEMORY_UPDATED_EVENT, () => {
    markOpenChat();
    const chat = dataStore.getConversations().find((one) => one.id === getCurrentConversationId());
    if (isMarked(chat?.messages?.at(-1))) void fresh();
  });

  // ----- the list: as it was at the last visit at once, then as the server has it
  const listeners = new Set();
  const told = () => { for (const listener of listeners) listener(); };
  spaces.onChange(() => { cards?.refresh(); told(); });
  let asked = 0;
  const fresh = async () => { if (!hasCloudAccount()) return; asked = Date.now(); await spaces.list(); if (spaces.known?.length) void loadParts().catch(() => {}); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    void askMaking();
    if (Date.now() - asked > LIST_MS) void fresh();
  });

  let keys = null;
  const checkKeys = async () => {
    if (!hasCloudAccount() || !(spaces.known || []).some((space) => space.job)) return;
    try {
      keys ||= (await import('./space-keys.js')).createSpaceKeys({ client: spaces, getKey, userId, isLocked: () => Boolean(getService(SERVICES.localKeys)?.isLocked()), storage: kept, crypto: win.crypto });
      await keys.check();
    } catch (error) { console.warn('The keys of the spaces were not brought up to date.', error); }
  };
  win.setTimeout(() => { void checkKeys(); }, KEYS_MS)?.unref?.();
  const settings = document.getElementById('settings-modal');
  if (settings && win.MutationObserver) {
    let wasOpen = false;
    new win.MutationObserver(() => { const isOpen = settings.classList.contains('visible'); if (wasOpen && !isOpen) win.setTimeout(() => { void checkKeys(); }, 1500); wasOpen = isOpen; }).observe(settings, { attributes: true, attributeFilter: ['class'] });
  }

  // ----- a shared space that was looked at on its own page (share-page/space-share-page.js) waits in the storage until the app is up with a signed-in account
  const takePending = () => {
    try {
      const pending = JSON.parse(kept?.getItem(PENDING_SPACE_KEY) || 'null');
      if (pending) kept.removeItem(PENDING_SPACE_KEY);
      return pending && Date.now() - Number(pending.at) < PENDING_MAX_MS ? pending : null;
    } catch { return null; }
  };
  const add = async (code) => {
    const { spaceModel } = await import('./space-model.js');
    const result = await spaces.add(code, await spaceModel({ service: replyParts(), active: dataStore.getConversations().find((one) => one.id === getCurrentConversationId())?.model || '', language: language() }));
    if (!result.ok) { say(result.reason, result.reason === 'owned' ? 'info' : 'error'); return; }
    void checkKeys();
    await open(result.space.id);
  };
  let started = '';
  const start = async () => {
    const id = userId();
    if (started === (id || 'nobody')) return;
    if (started) spaces.forget();
    started = id || 'nobody';
    spaces.recall();
    if (spaces.known) markOpenChat();
    const pending = takePending();
    if (pending && !id) { say('needAccount', 'error'); return; }
    win.setTimeout(() => whenCalm(() => { void fresh(); }), pending ? 0 : WARM_MS)?.unref?.();
    void askMaking();
    if (pending?.spaceId) await open(pending.spaceId); else if (pending?.code) await add(pending.code);
  };
  if (getAnnouncedUser()) void start();
  document.addEventListener(USER_READY_EVENT, () => { void start(); });

  let sidebar = null;
  const api = { client: spaces, open, openMaking, act, create, showMenu, refresh: fresh, onChange: (listener) => { listeners.add(listener); return () => listeners.delete(listener); }, get current() { return page?.current || null; }, page: () => page };
  // The section of the left menu (its first paint is in the page: templates/fragments/).
  void import('../../ui/spaces/sidebar-spaces.js').then(({ createSidebarSpaces }) => { sidebar = createSidebarSpaces({ document, language, spaces: api, hasAccount: hasCloudAccount }); document.addEventListener(USER_READY_EVENT, () => sidebar.render()); }).catch((error) => console.warn('The spaces of the left menu could not be shown.', error));
  onReady(api);
  return api;
}
