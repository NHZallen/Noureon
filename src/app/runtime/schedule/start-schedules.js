// Starts the scheduled tasks for the page (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): the entry "Scheduled" of the left menu, the page and the editor (loaded when they are first opened:
// ui/schedule/), the addresses that open them, the marks in a chat, and the keys of the tasks that are active, which follow the ones the person has. A reply never waits for any of it.

import { MEMORY_UPDATED_EVENT, MESSAGE_DRAWN_EVENT } from '../../ui/memory-notes/memory-events.js';
import { createMenuNeighbour } from '../../ui/pages/page-and-menu.js';
import { scheduleRouteFromPath } from '../../ui/schedule/schedule-path.js';
import { USER_READY_EVENT, getAnnouncedUser, hasCloudAccount } from '../features/user-ready.js';
import { SERVICES, getService } from '../services.js';
import { MODELS } from '../shell/model-registry.js';
import { createScheduleClient } from './schedule-client.js';

const ENTRY_ID = 'open-schedules-btn';
const KEYS_FIRST_MS = 20_000;
const CHAT_TRIES = 6;

/** Whether a message has something of the scheduled tasks to show. */
const isMarked = (message) => Boolean(message?.metadata?.scheduledTask || message?.metadata?.scheduleUpdates?.length);

export function startSchedules({ document, configAccess, dataStore, showNotification = () => {}, loadChat = () => {}, getCurrentConversationId = () => null, client = createScheduleClient(), load = null, storage = undefined }) {
  const win = document.defaultView || globalThis;
  const language = () => configAccess.getUiLanguage();
  const kept = storage === undefined ? (() => { try { return win.localStorage; } catch { return null; } })() : storage;
  const menu = createMenuNeighbour({ document, name: 'schedules' });
  // The screens and their styles are a separate part, loaded the first time.
  const loadParts = load || (async () => {
    const styles = [import('../../../styles/projects.css'), import('../../../styles/projects-wide.css'), import('../../../styles/project-motion.css'), import('../../../styles/projects-composer.css'), import('../../../styles/schedule.css')];
    const [page, editor, share, texts, parts] = await Promise.all([import('../../ui/schedule/schedule-page.js'), import('../../ui/schedule/schedule-editor.js'), import('../../ui/schedule/schedule-share.js'), import('../../ui/schedule/schedule-texts.js'), import('../../ui/schedule/schedule-ideas.js'), ...styles.map((style) => style.catch((error) => console.warn('A style of the scheduled tasks did not load.', error)))]);
    return { ...page, ...editor, ...share, ...texts, ...parts };
  });
  let page = null;
  const refreshPage = () => { if (page?.element?.isConnected) page.show(); };
  const say = async (key, tone = 'success') => { const { scheduleText } = await loadParts(); showNotification(scheduleText(language(), key), tone); };
  const activeModel = () => { const chat = dataStore.getConversations().find((entry) => entry.id === getCurrentConversationId()); return MODELS.find((model) => model.id === chat?.model) || null; };

  // ----- the chat of a task: the server may have made it while this page did not look
  const openChat = async (id) => {
    if (!id) { await say('noChat', 'info'); return; }
    const isThere = () => dataStore.getConversations().some((chat) => chat.id === id && !chat.deletedAt);
    for (let tries = 0; !isThere() && tries < CHAT_TRIES; tries += 1) {
      const sync = getService(SERVICES.cloudSync);
      if (sync?.getStatus?.()?.enabled) await sync.refresh?.().catch?.(() => {});
      if (!isThere()) await new Promise((resolve) => win.setTimeout(resolve, 700));
    }
    if (!isThere()) { await say('noChat', 'info'); return; }
    page?.close?.();
    await loadChat(id);
    menu.shut();
  };

  // ----- what the "⋯" of a task does
  const done = (result, words) => { refreshPage(); return result.ok ? (words ? say(words) : null) : say(result.reason, 'error'); };
  const act = async (name, task, { onGone = () => {} } = {}) => {
    if (name === 'chat') { onGone(); await openChat(task.conversationId); return; }
    if (name === 'share') { const { openScheduleShare } = await loadParts(); openScheduleShare({ document, language: language(), task, makeCode: () => client.share(task), notify: showNotification }); return; }
    if (name === 'remove') {
      const { askRemove } = await loadParts();
      if (!await askRemove({ document, language: language() })) return;
      const result = await client.remove(task);
      if (result.ok) onGone();
      await done(result, 'removed');
      return;
    }
    if (name === 'run') { const result = await client.runNow(task); if (result.ok) onGone(); await done(result, 'started'); return; }
    if (name === 'notify') { await done(await client.update(task, { notify: !task.notify }), 'saved'); return; }
    const result = await (name === 'pause' ? client.pause(task) : client.resume(task));
    if (result.ok) onGone();
    await done(result, name === 'pause' ? 'pausedNow' : 'resumedNow');
  };

  // ----- the editor: a task as it is, or a new one (which may begin with a draft)
  const edit = async (task, draft = null, note = '') => {
    const { openScheduleEditor, taskMenuItems } = await loadParts();
    return openScheduleEditor({
      document, root: document.body, language: language(), task, draft, note,
      notify: showNotification,
      menuItems: (shown, panel) => taskMenuItems(shown, language(), (name) => act(name, shown, { onGone: panel.close })),
      openChat: (shown) => { void openChat(shown.conversationId); },
      save: async (input) => {
        const result = task ? await client.update(task, input) : await client.create(input, { active: activeModel()?.id || '' });
        if (result.ok) { refreshPage(); if (!task) rememberKeys(); void say(task ? 'saved' : 'created'); }
        return result;
      }
    });
  };
  /** The task of a mark in a chat, as it is now. */
  const openTask = async (id) => {
    const [result] = await Promise.all([client.get(id), loadParts()]);
    if (!result.ok) { await say(result.reason, result.reason === 'gone' ? 'info' : 'error'); return; }
    await edit(result.task);
  };

  // ----- the page
  let ideas = null;
  const suggestions = async () => {
    const parts = await loadParts();
    if (!ideas) {
      const { createScheduleSuggestions } = await import('./schedule-suggestions.js');
      ideas = createScheduleSuggestions({ getConversations: () => dataStore.getConversations(), parts: () => getService(SERVICES.replyParts), models: MODELS, getActiveModel: activeModel, general: parts.generalIdeas, userId: () => String(getAnnouncedUser()?.supabaseUserId || ''), storage: kept });
    }
    return ideas(language(), parts.localTimeZone());
  };
  let opening = null;
  const open = async () => {
    opening ||= loadParts().finally(() => { opening = null; });
    const { openSchedulePage } = await opening;
    menu.opens();
    page = openSchedulePage({ document, language: language(), client, act, edit, ideas: suggestions, hasAccount: hasCloudAccount, backOut: () => menu.bring(), onClose: () => { page = null; } });
    menu.watch(page);
    return page;
  };

  // ----- the entry of the left menu (it is in the page from its first paint: templates/fragments/00-shell.fragment.js)
  document.getElementById(ENTRY_ID)?.addEventListener('click', () => { menu.shut(); void open(); });

  // ----- the marks in a chat: their part is loaded with the first message that has one
  let marks = null;
  const mark = async (element, message) => {
    if (!isMarked(message)) return;
    marks ||= Promise.all([import('../../ui/schedule/schedule-marks.js'), import('../../../styles/schedule.css').catch(() => {})]).then(([module]) => module);
    try { (await marks).markMessage({ document, element, message, language: language(), openTask: (id) => { void openTask(id); } }); } catch (error) { marks = null; console.warn('The marks of a scheduled task could not be drawn.', error); }
  };
  const markOpenChat = () => {
    const chat = dataStore.getConversations().find((entry) => entry.id === getCurrentConversationId());
    if (!chat?.messages?.some(isMarked)) return;
    for (const element of document.querySelectorAll('[data-message-index]')) void mark(element, chat.messages[Number(element.dataset.messageIndex)]);
  };
  document.addEventListener(MESSAGE_DRAWN_EVENT, (event) => { void mark(event.detail?.element, event.detail?.message); });
  document.addEventListener(MEMORY_UPDATED_EVENT, () => { markOpenChat(); if (page) void page.refresh(); });
  markOpenChat();

  // ----- the keys: a task runs with the ones it was given, so when the person changes them the active tasks get the new ones (and stop when there is none left)
  let hadKeys = false;
  const fingerprint = async () => {
    const keyOf = getService(SERVICES.replyParts)?.getApiKeyForProvider;
    const user = getAnnouncedUser()?.supabaseUserId;
    if (!keyOf || !user || !win.crypto?.subtle) return null;
    const keys = [...new Set([...MODELS.map((model) => model.provider), 'tavily', 'tinyfish'])].sort().map((provider) => `${provider}:${keyOf(provider) || ''}`);
    const some = keys.some((entry) => !entry.endsWith(':'));
    const hash = await win.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${user}\n${keys.join('\n')}`));
    return { user, some, sign: [...new Uint8Array(hash)].slice(0, 6).map((byte) => byte.toString(16).padStart(2, '0')).join('') };
  };
  const signKey = (user) => `noureon-schedule-keys:${user}`;
  const keepSign = (now) => { try { kept?.setItem(signKey(now.user), now.sign); } catch { /* asked again the next time */ } };
  async function rememberKeys() { const now = await fingerprint(); if (now) keepSign(now); }
  const checkKeys = async () => {
    try {
      const now = await fingerprint();
      if (!now) return;
      // (No key at all is also what a device shows whose keys are not in yet: it means something only when there were some a moment ago.)
      if (!now.some && !hadKeys) return;
      hadKeys = now.some;
      let before = null;
      try { before = kept?.getItem(signKey(now.user)); } catch { /* no storage: asked each time */ }
      if (before === now.sign) return;
      if (await client.renewKeys()) refreshPage();
      keepSign(now);
    } catch (error) {
      console.warn('The keys of the scheduled tasks were not brought up to date.', error);
    }
  };
  const first = win.setTimeout(() => { void checkKeys(); }, KEYS_FIRST_MS);
  first?.unref?.();
  const settings = document.getElementById('settings-modal');
  if (settings && win.MutationObserver) {
    let wasOpen = false;
    new win.MutationObserver(() => {
      const isOpen = settings.classList.contains('visible');
      if (wasOpen && !isOpen) win.setTimeout(() => { void checkKeys(); }, 1500);
      wasOpen = isOpen;
    }).observe(settings, { attributes: true, attributeFilter: ['class'] });
  }

  // ----- the address: the page, the chat of a task (from the mail that says it ran) or a task someone shared
  const route = scheduleRouteFromPath(win.location?.pathname);
  if (route) {
    const start = async () => {
      if (route.chat) { try { win.history.replaceState(win.history.state, '', '/'); } catch { /* the address stays */ } await openChat(route.chat); return; }
      await open();
      if (!route.shared) return;
      const result = await client.shared(route.shared);
      const { scheduleText } = await loadParts();
      if (result.ok) await edit(null, result.task, scheduleText(language(), 'sharedNote'));
      else await say(result.reason === 'gone' ? 'sharedGone' : result.reason, 'error');
    };
    if (getAnnouncedUser()) void start();
    else document.addEventListener(USER_READY_EVENT, () => { void start(); }, { once: true });
  }
  return { open, edit, openTask, openChat, act, checkKeys, client };
}
