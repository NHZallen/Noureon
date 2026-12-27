// Starts the scheduled tasks for the page (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): the entry "Scheduled" of the left menu, the page and the editor (loaded when they are first opened:
// ui/schedule/), the addresses that open them, the marks in a chat, and the keys of the tasks that are active, which follow the ones the person has. A reply never waits for any of it.

import { MEMORY_UPDATED_EVENT, MESSAGE_DRAWN_EVENT } from '../../ui/memory-notes/memory-events.js';
import { bindEntry } from '../../ui/pages/early-press.js';
import { createMenuNeighbour } from '../../ui/pages/page-and-menu.js';
import { PENDING_TASK_KEY, scheduleRouteFromPath } from '../../ui/schedule/schedule-path.js';
import { whenCalm } from '../../ui/motion/calm.js';
import { nextRun } from '../../../shared/schedule/recurrence.js';
import { USER_READY_EVENT, getAnnouncedUser, hasCloudAccount } from '../features/user-ready.js';
import { SERVICES, getService } from '../services.js';
import { MODELS } from '../shell/model-registry.js';
import { SEARCH_OWNERS, createScheduleClient } from './schedule-client.js';

const ENTRY_ID = 'open-schedules-btn';
const KEYS_FIRST_MS = 20_000;
const WARM_MS = 3000;
const PENDING_MAX_MS = 60 * 60 * 1000;
const CHAT_TRIES = 6;

/** Whether a message has something of the scheduled tasks to show. */
const isMarked = (message) => Boolean(message?.metadata?.scheduledTask || message?.metadata?.scheduleUpdates?.length);

export function startSchedules({ document, configAccess, dataStore, showNotification = () => {}, loadChat = () => {}, getCurrentConversationId = () => null, client = createScheduleClient({ getChat: (id) => dataStore.getConversations().find((chat) => chat.id === id) || null }), load = null, storage = undefined }) {
  const win = document.defaultView || globalThis;
  const language = () => configAccess.getUiLanguage();
  const kept = storage === undefined ? (() => { try { return win.localStorage; } catch { return null; } })() : storage;
  const menu = createMenuNeighbour({ document, name: 'schedules' });
  // The screens and their styles are a separate part, loaded the first time.
  const importParts = load || (async () => {
    const styles = [import('../../../styles/projects.css'), import('../../../styles/projects-wide.css'), import('../../../styles/project-motion.css'), import('../../../styles/projects-composer.css'), import('../../../styles/schedule.css'), import('../../../styles/schedule-wide.css')];
    const [page, editor, share, texts, parts] = await Promise.all([import('../../ui/schedule/schedule-page.js'), import('../../ui/schedule/schedule-editor.js'), import('../../ui/schedule/schedule-share.js'), import('../../ui/schedule/schedule-texts.js'), import('../../ui/schedule/schedule-ideas.js'), ...styles.map((style) => style.catch((error) => console.warn('A style of the scheduled tasks did not load.', error)))]);
    return { ...page, ...editor, ...share, ...texts, ...parts };
  });
  // (Loaded once; a load that failed is tried again by the next one who asks.)
  let parts = null;
  const loadParts = () => (parts ||= importParts().catch((error) => { parts = null; throw error; }));
  // Before anybody presses anything: the screens, and the tasks as they are, so that what is pressed is there at once (it waited for both: Allen's recordings of 21:00, 2026-12-26).
  let warmed = false;
  const warm = () => {
    if (warmed || !hasCloudAccount()) return;
    warmed = true;
    void loadParts().catch(() => {});
    void import('./task-choice.js').catch(() => {});
    if (!client.known) void client.list();
  };
  let page = null;
  const refreshPage = () => { if (page?.element?.isConnected) page.show(); };
  const say = async (key, tone = 'success') => {
    // (Keys that are locked have a text of their own, which says where to unlock them.)
    if (key === 'locked') { getService(SERVICES.localKeys)?.ensureUnlocked(); return; }
    const { scheduleText } = await loadParts();
    showNotification(scheduleText(language(), key), tone);
  };
  const activeChat = () => dataStore.getConversations().find((entry) => entry.id === getCurrentConversationId()) || null;
  const activeModel = () => MODELS.find((model) => model.id === activeChat()?.model) || null;

  // ----- the chat of a task: the server may have made it while this page did not look
  /** Goes to the chat of a task. `leave` closes what it was asked from, once there is a chat to go to; when the person deleted that chat they are told, and stay where they are. */
  let finding = false;
  const openChat = async (task, leave = () => {}) => {
    let id = (client.known || []).find((entry) => entry.id === task.id)?.conversationId || task.conversationId;
    const here = () => dataStore.getConversations().find((chat) => chat.id === id);
    const isThere = () => { const chat = here(); return Boolean(chat) && !chat.deletedAt; };
    if (!id) { await say('noChat', 'warning'); return; }
    if (!isThere()) {
      if (finding) return;
      // (In the bin: said at once.)
      if (here()) { await say('chatGone', 'warning'); return; }
      finding = true;
      try {
        const known = await client.chatOf(task.id);
        if (!known.ok) { await say(known.reason, 'error'); return; }
        if (!known.exists) { await say('chatGone', 'warning'); return; }
        // It is there, and this device does not have it yet (a run made it a moment ago, or another device).
        id = known.id;
        let synced = false;
        for (let tries = 0; !isThere() && tries < CHAT_TRIES; tries += 1) {
          const sync = getService(SERVICES.cloudSync);
          if (sync?.getStatus?.()?.enabled) synced = (await sync.refresh?.().catch?.(() => null))?.state === 'ready' || synced;
          if (!isThere()) await new Promise((resolve) => win.setTimeout(resolve, 700));
        }
        // (The server has not heard yet that it was deleted here.)
        if (!isThere()) { await say(synced ? 'chatGone' : 'offline', synced ? 'warning' : 'error'); return; }
      } finally { finding = false; }
    }
    leave();
    page?.close?.();
    await loadChat(id);
    menu.shut();
  };

  // ----- what the "⋯" of a task does: it shows at once, and is taken back when the server does not agree
  // (One thing at a time for each task, in the order they were asked: a second change right after the first is kept too. The same press twice is one.)
  const working = new Map();
  const ahead = async (id, name, change, run, words) => {
    const before = working.get(id);
    if (before && name !== 'change' && before.name === name) return { ok: false, reason: '' };
    const settle = client.show(id, change);
    refreshPage();
    if (words) void say(words);
    const doing = (before?.doing || Promise.resolve()).then(run);
    const turn = { name, doing: doing.catch(() => {}) };
    working.set(id, turn);
    const result = await doing;
    settle(result.ok);
    if (working.get(id) === turn) working.delete(id);
    refreshPage();
    if (!result.ok) await say(result.reason, 'error');
    return result;
  };
  const act = async (name, task, { onGone = () => {} } = {}) => {
    if (name === 'chat') { await openChat(task, onGone); return; }
    if (name === 'share') { const { openScheduleShare } = await loadParts(); openScheduleShare({ document, language: language(), task, name: getAnnouncedUser()?.displayName || '', makeCode: () => client.share(task), notify: showNotification }); return; }
    if (name === 'remove') {
      const { askRemove } = await loadParts();
      if (!await askRemove({ document, language: language() })) return;
      onGone();
      await ahead(task.id, name, null, () => client.remove(task), 'removed');
      return;
    }
    onGone();
    if (name === 'run') await ahead(task.id, name, { running: true }, () => client.runNow(task), 'started');
    else if (name === 'pause') await ahead(task.id, name, { status: 'paused', nextRunAt: null, lastStatus: null }, () => client.pause(task), 'pausedNow');
    else {
      const next = nextRun(task.schedule, task.timeZone, Date.now());
      const { ok, without } = await ahead(task.id, name, { status: 'active', lastStatus: null, nextRunAt: next === null ? null : new Date(next).toISOString() }, () => client.resume(task), 'resumedNow');
      if (ok && without) await say('needsSearch', 'warning');
    }
  };

  // ----- the models a task can have (task-choice.js): the ones of the picker whose key is here; a new task begins with the one of the open chat
  const choicesOf = async (texts) => {
    const service = getService(SERVICES.replyParts);
    if (!service) return undefined;
    const [{ effortFor, firstChoice, levelsOf, modelGroups, modelNameOf, modelProviderOf }, { modelPickerText }] = await Promise.all([import('./task-choice.js'), import('../../ui/model-picker/model-picker-texts.js')]);
    const config = service.getConfig();
    const hasKey = (provider) => Boolean(service.getApiKeyForProvider(provider));
    const words = { recentLabel: texts.scheduleText(language(), 'recent'), betaLabel: texts.scheduleText(language(), 'beta') };
    return { first: firstChoice({ chat: activeChat(), config, hasKey }), groups: (current) => modelGroups({ config, hasKey, current, ...words }), nameOf: modelNameOf, providerOf: modelProviderOf, search: { label: modelPickerText(language(), 'searchModels'), none: modelPickerText(language(), 'noResults') }, levels: (id) => levelsOf(id, language()), effortFor };
  };
  /** What of a change stands in the list before the server has answered. */
  const shownAs = ({ model, effort, ...words }, task = null) => ({ ...words, ...(model || effort !== undefined ? { model: { ...task?.model, ...(model ? { id: model } : {}), ...(effort === undefined ? {} : { effort }) } } : {}) });
  /** A task that was made without a name gets one, and an icon, from what it does; nobody waits for it. */
  const giveName = async (task) => {
    const [{ askSmallModel }, { namePrompt, readName }] = await Promise.all([import('./small-model.js'), import('./task-name.js')]);
    const name = readName(await askSmallModel({ service: getService(SERVICES.replyParts), models: MODELS, active: activeModel(), prompt: namePrompt(task.prompt) }));
    const now = (client.known || []).find((entry) => entry.id === task.id);
    // (Unless the person has named it meanwhile, or it is gone.)
    if (!name || !now || now.title !== task.title) return;
    await client.update(now, { title: name.title, ...(now.emoji || !name.emoji ? {} : { emoji: name.emoji }) });
    refreshPage();
  };

  // ----- the editor: a task as it is, or a new one (which may begin with a draft). There is one at a time, however often it is asked for.
  let editor = null;
  let opening = false;
  const edit = async (task, draft = null, note = '', changes = null, sharedFrom = '') => {
    if (editor || opening) return null;
    opening = true;
    try {
      const parts = await loadParts();
      const { openScheduleEditor, taskMenuItems } = parts;
      const choices = await choicesOf(parts);
      editor = openScheduleEditor({
        choices, document, root: document.body, language: language(), task, draft, note, changes,
        notify: showNotification,
        menuItems: (shown, panel) => taskMenuItems(shown, language(), (name) => act(name, shown, { onGone: panel.close })),
        openChat: (shown, leave) => { void openChat(shown, leave); },
        save: (input, shown) => { void (task ? change(shown, input) : make(input, note, sharedFrom)); },
        onClose: () => { editor = null; const next = waiting.shift(); if (next) win.setTimeout(() => { void editAgain(...next); }, 350); }
      });
      return editor;
    } finally { opening = false; }
  };
  // What was written comes back in the editor when it could not be kept; while another one is open, after that.
  const waiting = [];
  const editAgain = async (...args) => { if (editor || opening) waiting.push(args); else await edit(...args); };
  const change = async (task, input) => {
    if (!Object.keys(input).length) return;
    const next = input.schedule ? nextRun(input.schedule, input.timeZone, Date.now()) : null;
    const result = await ahead(task.id, 'change', { ...shownAs(input, task), ...(input.schedule && task.status !== 'paused' ? { status: 'active', nextRunAt: next === null ? null : new Date(next).toISOString() } : {}) }, () => client.update(task, input), 'saved');
    if (result.ok && result.without) await say('needsSearch', 'warning');
    if (!result.ok && result.reason) await editAgain(task, null, '', input);
  };
  const make = async (input, note, sharedFrom) => {
    const next = nextRun(input.schedule, input.timeZone, Date.now());
    const drop = client.add({ id: `new-${Date.now()}`, title: input.title || input.prompt.replace(/\s+/g, ' ').slice(0, 40), emoji: input.emoji, prompt: input.prompt, status: 'active', schedule: input.schedule, timeZone: input.timeZone, newChat: input.newChat === true, nextRunAt: next === null ? null : new Date(next).toISOString(), creating: true });
    refreshPage();
    const result = await client.create({ ...input, ...(sharedFrom ? { sharedFrom } : {}) }, { active: activeModel()?.id || '' });
    drop();
    refreshPage();
    if (result.ok) { await (result.without === 'search' ? say('createdNoSearch', 'warning') : say('created')); if (page) void page.refresh(); if (!input.title?.trim()) void giveName(result.task).catch(() => {}); return; }
    await say(result.reason, 'error');
    // (One they have already cannot be made whatever is written.)
    if (result.reason !== 'owned') await editAgain(null, input, note, null, sharedFrom);
  };
  /** The task of a mark in a chat: at once, with what is known of it (`hint`: its name and icon in the message), and as the server has it a moment later. */
  const openTask = async (id, hint = {}) => {
    if (editor || opening) return;
    const known = (client.known || []).find((entry) => entry.id === id);
    const opened = await edit(known || { id, title: hint.title || '', emoji: hint.emoji || '', loading: true });
    if (!opened) return;
    const result = await client.get(id);
    if (editor !== opened) return;
    if (result.ok) { opened.update(result.task); return; }
    if (known && result.reason !== 'gone') return;
    opened.close();
    await say(result.reason, result.reason === 'gone' ? 'info' : 'error');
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
  const open = async () => {
    const { openSchedulePage } = await loadParts();
    menu.opens();
    page = openSchedulePage({ document, language: language(), client, act, edit, ideas: suggestions, hasAccount: hasCloudAccount, backOut: () => menu.bring(), onClose: () => { page = null; } });
    menu.watch(page);
    return page;
  };

  // ----- the entry of the left menu (it is in the page from its first paint: templates/fragments/00-shell.fragment.js)
  const entry = document.getElementById(ENTRY_ID);
  entry?.addEventListener('pointerdown', warm);
  bindEntry(entry, () => { menu.shut(); void open(); });

  // ----- the marks in a chat: their part is loaded with the first message that has one
  let marks = null;
  const mark = async (element, message) => {
    if (!isMarked(message)) return;
    warm();
    marks ||= Promise.all([import('../../ui/schedule/schedule-marks.js'), import('../../../styles/schedule.css').catch(() => {})]).then(([module]) => module);
    try { (await marks).markMessage({ document, element, message, language: language(), openTask: (id, hint) => { void openTask(id, hint); } }); } catch (error) { marks = null; console.warn('The marks of a scheduled task could not be drawn.', error); }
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
  // (The owners of the keys that were seen in this visit: one that is not there any more was taken away. A key that was never here says nothing: another device may have it.)
  const seen = new Set();
  const fingerprint = async () => {
    const keyOf = getService(SERVICES.replyParts)?.getApiKeyForProvider;
    const user = getAnnouncedUser()?.supabaseUserId;
    if (!keyOf || !user || !win.crypto?.subtle) return null;
    const owners = [...new Set([...MODELS.map((model) => model.provider), ...SEARCH_OWNERS])].sort();
    const keys = owners.map((provider) => `${provider}:${keyOf(provider) || ''}`);
    const hash = await win.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${user}\n${keys.join('\n')}`));
    return { user, has: owners.filter((provider) => keyOf(provider)), sign: [...new Uint8Array(hash)].slice(0, 6).map((byte) => byte.toString(16).padStart(2, '0')).join('') };
  };
  const signKey = (user) => `noureon-schedule-keys:${user}`;
  // What is kept: the sign of the keys the tasks have, and the owners of keys that were taken away while the server could not be told.
  const keepSign = (user, sign, gone = []) => { try { kept?.setItem(signKey(user), JSON.stringify({ sign, gone })); } catch { /* asked again the next time */ } };
  const keptSign = (user) => { try { return { gone: [], ...JSON.parse(kept?.getItem(signKey(user)) || '{}') }; } catch { return { gone: [] }; } };
  const note = (now) => { for (const owner of now?.has || []) seen.add(owner); };
  const checkKeys = async () => {
    try {
      // (Locked keys look like none; what the tasks have stays as it is.)
      if (getService(SERVICES.localKeys)?.isLocked()) return;
      const now = await fingerprint();
      if (!now) return;
      const before = keptSign(now.user);
      const gone = [...new Set([...seen, ...before.gone])].filter((owner) => !now.has.includes(owner));
      note(now);
      if (!gone.length && (!now.has.length || before.sign === now.sign)) return;
      const { renewed, paused, all } = await client.renewKeys({ has: now.has, gone });
      if (renewed || paused) refreshPage();
      if (paused) await say('pausedNoKey', 'warning');
      if (all) for (const owner of gone) seen.delete(owner);
      keepSign(now.user, all ? now.sign : before.sign, all ? [] : gone);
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
      else if (isOpen && !wasOpen) void fingerprint().then(note, () => {});
      wasOpen = isOpen;
    }).observe(settings, { attributes: true, attributeFilter: ['class'] });
  }

  // ----- the address of the page, and a task that was looked at on the page of a shared one (share-page/schedule-share-page.js): it waits in the storage until the app is up with a signed-in account
  const takePending = () => {
    let pending = null;
    try {
      pending = JSON.parse(kept?.getItem(PENDING_TASK_KEY) || 'null');
      if (pending) kept.removeItem(PENDING_TASK_KEY);
    } catch { /* not ours */ }
    return pending && Date.now() - Number(pending.at) < PENDING_MAX_MS ? pending : null;
  };
  let started = false;
  const start = async () => {
    if (started || !getAnnouncedUser()) return;
    started = true;
    win.setTimeout(() => whenCalm(warm), WARM_MS)?.unref?.();
    const pending = takePending();
    if (pending && !hasCloudAccount()) { await say('needAccount', 'error'); return; }
    if (pending?.taskId) { await openTask(pending.taskId, pending.task); return; }
    if (pending?.task) {
      // (Someone who signed in only now may have added it before.)
      const [{ scheduleText }, taken] = await Promise.all([loadParts(), pending.code ? client.owned(pending.code) : '', open()]);
      if (taken) await say('owned', 'info');
      else await edit(null, pending.task, pending.name ? scheduleText(language(), 'sharedNoteBy', { name: pending.name }) : scheduleText(language(), 'sharedNote'), null, pending.code || '');
      return;
    }
    if (scheduleRouteFromPath(win.location?.pathname)?.list) await open();
  };
  if (getAnnouncedUser()) void start();
  else document.addEventListener(USER_READY_EVENT, () => { void start(); });
  return { open, edit, openTask, openChat, act, checkKeys, client };
}
