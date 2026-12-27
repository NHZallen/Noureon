// The page of the scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md), after the recordings Allen gave: the tasks as cards with a "⋯", and below them what could be scheduled, made from the
// person's chats. A phone has the tabs Active, Paused and Done; a computer (§13) a large title with a menu that filters and sorts, the search and "New" at its right, and the cards in two columns. It is laid in the app as the page of the projects is and takes its look (projects.css, projects-wide.css); what is its own is in
// schedule.css. The search stands at the top, not at the foot: nothing has to slide for the keyboard then. Names are put in with textContent.

import { repeatLabel, whenLabel } from '../../../shared/schedule/schedule-words.js';
import { ICONS, isWide, make, openMenu } from '../projects/project-parts.js';
import { SCHEDULES_PATH, scheduleRouteFromPath } from './schedule-path.js';
import { MARKS, askQuestion, roundButton, taskMark } from './schedule-parts.js';
import { openNestedMenu } from './schedule-choices.js';
import { localTimeZone } from './schedule-editor.js';
import { SORTS, STATUSES, orderTasks } from './schedule-order.js';
import { scheduleText } from './schedule-texts.js';

const TABS = ['active', 'paused', 'done'];
const RUNNING_POLL_MS = 4000;
// A task that has just begun is asked for more often: many are over in a few seconds.
const JUST_BEGUN_POLL_MS = 1200;
const JUST_BEGUN_MS = 30_000;
const POLL_MS = 30_000;
let current = null;
// How the list of a computer was filtered and sorted last, for this visit.
const view = { status: 'all', sort: 'default' };

export const closeSchedulePage = () => current?.close();

/** What stands under the name of a task. */
export function taskLine(task, language, now = Date.now()) {
  const t = (key, values) => scheduleText(language, key, values);
  if (task.creating) return t('creating');
  if (task.running) return t('running');
  const repeat = repeatLabel(task.schedule, language);
  // (The time zone of the person: a task of another one says when it runs here.)
  const at = (iso) => whenLabel(Date.parse(iso), { timeZone: localTimeZone(), language, now });
  if (task.status === 'done') return t('doneAt', { when: at(task.lastRunAt || task.updatedAt) });
  const failed = task.lastStatus === 'failed';
  if (task.status === 'paused') return `${t(failed ? 'gaveUp' : 'paused')} · ${repeat}`;
  return [task.nextRunAt ? at(task.nextRunAt) : '', task.schedule.freq === 'once' ? '' : repeat, failed ? t('lastFailed') : ''].filter(Boolean).join(' · ');
}

/**
 * The items of the "⋯" of a task, the same on its card and in its editor. `act(name, task)` does one of: run, chat, share, pause, resume, remove.
 */
export function taskMenuItems(task, language, act) {
  const item = (key, mark, name, rest = {}) => ({ label: scheduleText(language, key), ...mark, action: () => act(name, task), ...rest });
  return [
    item('runNow', { mark: MARKS.play }, 'run'),
    item('openChat', { icon: 'chat' }, 'chat'),
    item('share', { mark: MARKS.share }, 'share'),
    ...(task.status === 'active' ? [item('pause', { mark: MARKS.pause }, 'pause')] : task.status === 'paused' ? [item('resume', { mark: MARKS.play }, 'resume')] : []),
    item('remove', { icon: 'trash' }, 'remove', { danger: true })
  ];
}

/** Asks whether a task may go. */
export const askRemove = ({ document, language }) => askQuestion({ document, root: document.body, title: scheduleText(language, 'removeTitle'), body: scheduleText(language, 'removeBody'), yes: scheduleText(language, 'remove'), no: scheduleText(language, 'cancel') });

/**
 * Opens the page, once. deps: document, language, client (schedule-client.js), act(name, task), edit(task | null, draft), ideas() (resolves the suggestions: runtime/schedule/schedule-suggestions.js),
 * hasAccount(), backOut() (brings the left menu; false when it is there already), onClose(). Returns { element, close, refresh, tasks }.
 */
export function openSchedulePage({ document, language, client, act, edit, ideas = async () => [], hasAccount = () => true, backOut = () => false, onClose = () => {} }) {
  if (current) { void current.refresh(); return current; }
  const win = document.defaultView;
  const t = (key, values) => scheduleText(language, key, values);
  const root = make(document, 'div', 'pj sch is-list');
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', t('title'));
  const opener = document.activeElement;
  const state = { tab: 'active', query: '', tasks: client.known, failure: '', ideas: null, sign: '', ideasSign: '' };
  let closed = false;
  let menu = null;
  let timer = null;
  let list = null;
  let hero = null;
  let suggested = null;
  // The cards that are drawn: the id of a task -> { sign, card }.
  let cards = new Map();
  let runningSince = 0;
  // The card whose menu is open.
  let menuCard = null;

  // ----- one card (what it does is done to the task as it is then, not as it was when the card was drawn)
  const latest = (task) => (state.tasks || []).find((entry) => entry.id === task.id) || task;
  const cardOf = (task) => {
    const card = make(document, 'div', 'sch-card');
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.dataset.taskId = task.id;
    const words = make(document, 'span', 'sch-card-text');
    words.append(make(document, 'span', 'sch-card-title', task.title));
    const line = make(document, 'span', `sch-card-line${task.running ? ' is-running' : ''}`, taskLine(task, language));
    words.append(line);
    const more = make(document, 'button', 'pj-more');
    more.type = 'button';
    more.setAttribute('aria-label', t('more'));
    more.setAttribute('aria-haspopup', 'menu');
    more.innerHTML = ICONS.dots(18);
    const open = (point = null) => {
      if (menu?.anchor === more) { menu.close(); return; }
      menu?.close();
      more.setAttribute('aria-expanded', 'true');
      menuCard = card;
      menu = openMenu({ document, root, anchor: point ? null : more, point, items: taskMenuItems(latest(task), language, act), onClose: () => { more.removeAttribute('aria-expanded'); menu = null; } });
    };
    more.addEventListener('click', (event) => { event.stopPropagation(); open(); });
    // (One that is still being made has nothing to open yet.)
    if (task.creating) { card.append(taskMark(document, task.emoji), words); return card; }
    card.addEventListener('contextmenu', (event) => { event.preventDefault(); open({ x: event.clientX, y: event.clientY }); });
    card.addEventListener('click', () => edit(latest(task)));
    card.addEventListener('keydown', (event) => { if (event.target === card && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); edit(latest(task)); } });
    card.append(taskMark(document, task.emoji), words, more);
    return card;
  };
  const ideaOf = (idea) => {
    const card = make(document, 'button', 'sch-card is-idea');
    card.type = 'button';
    const words = make(document, 'span', 'sch-card-text');
    words.append(make(document, 'span', 'sch-card-title', idea.title), make(document, 'span', 'sch-card-line is-long', idea.description));
    card.append(taskMark(document, idea.emoji), words);
    card.addEventListener('click', () => edit(null, idea));
    return card;
  };
  const places = (n, className) => Array.from({ length: n }, () => make(document, 'div', `sch-card is-place glint${className}`));
  const quiet = (words) => make(document, 'p', 'pj-none', words);

  // A card that is the same stays where it is, with its open menu and the focus of the keyboard: a task that ends must not close the menu of another.
  const drawCards = (shown, lines) => {
    const before = cards;
    cards = new Map(shown.map((task, index) => [task.id, before.get(task.id)?.sign === lines[index] ? before.get(task.id) : { sign: lines[index], card: cardOf(task) }]));
    const nodes = [...cards.values()].map(({ card }) => card);
    const stays = list.childElementCount === shown.length && shown.every((task, index) => before.get(task.id)?.card === list.children[index]);
    if (menu && menuCard && !(stays && nodes.includes(menuCard))) menu.close();
    if (!stays) { list.replaceChildren(...nodes); return; }
    nodes.forEach((node, index) => { if (list.children[index] !== node) list.children[index].replaceWith(node); });
  };

  // ----- what the page shows now (only drawn again when it is not the same, so nothing flashes for nothing)
  const drawList = () => {
    if (closed || !list) return;
    const query = state.query.trim().toLowerCase();
    const wide = root.classList.contains('is-wide');
    const status = wide ? view.status : state.tab;
    const inTab = wide ? orderTasks(state.tasks, { ...view, language }) : (state.tasks || []).filter((task) => task.status === state.tab);
    const shown = query ? inTab.filter((task) => `${task.title} ${task.prompt}`.toLowerCase().includes(query)) : inTab;
    const lines = shown.map((task) => JSON.stringify([task.id, task.title, task.emoji, task.status, Boolean(task.creating), Boolean(task.running), taskLine(task, language)]));
    // (A computer greets somebody who has no task yet with the sign of the page; what could be scheduled stands right under it.)
    const none = wide && !query && status === 'all' && state.tasks?.length === 0;
    hero.hidden = !none;
    const sign = JSON.stringify([status, none, query, state.failure, state.tasks === null, lines]);
    if (sign !== state.sign) {
      state.sign = sign;
      if (shown.length) drawCards(shown, lines);
      else {
        if (menuCard) menu?.close();
        cards = new Map();
        if (state.tasks === null) list.replaceChildren(...(state.failure ? [quiet(t(state.failure))] : places(2, '')));
        else list.replaceChildren(...(none ? [] : [quiet(t(query ? 'noMatch' : { all: 'emptyActive', active: 'emptyActive', paused: 'emptyPaused', done: 'emptyDone' }[status]))]));
      }
    }
    const ideasShown = ['all', 'active'].includes(status) && !query && hasAccount();
    const taken = new Set((state.tasks || []).map((task) => task.title));
    const offers = (state.ideas || []).filter((idea) => !taken.has(idea.title));
    const ideasSign = ideasShown ? JSON.stringify([none, state.ideas === null, offers.map((idea) => idea.title)]) : '';
    if (ideasSign === state.ideasSign) return;
    state.ideasSign = ideasSign;
    if (!ideasShown || (state.ideas && !offers.length)) { suggested.replaceChildren(); return; }
    const heading = make(document, 'div', 'sch-suggested', t('suggested'));
    heading.setAttribute('role', 'heading');
    heading.setAttribute('aria-level', '2');
    suggested.replaceChildren(...(none ? [] : [heading]), ...(state.ideas === null ? places(wide ? 4 : 3, ' is-idea') : offers.map(ideaOf)));
  };

  /** The button of the menu that filters and sorts; it says so when not all the tasks are shown. */
  const filterButton = () => {
    const button = make(document, 'button', 'pj-round sch-filter');
    button.type = 'button';
    button.setAttribute('aria-label', t('filter'));
    button.title = t('filter');
    button.setAttribute('aria-haspopup', 'menu');
    button.innerHTML = MARKS.filter;
    const mark = () => button.classList.toggle('is-on', view.status !== 'all');
    const set = (values) => { Object.assign(view, values); mark(); drawList(); };
    button.addEventListener('click', () => {
      if (menu?.anchor === button) { menu.close(); return; }
      menu?.close();
      button.setAttribute('aria-expanded', 'true');
      menuCard = null;
      const opened = openNestedMenu({
        document, root, anchor: button, onClose: () => { button.removeAttribute('aria-expanded'); menu = null; },
        parts: [
          { heading: t('filterBy'), label: t('status'), current: view.status, onPick: (status) => set({ status }), items: STATUSES.map((value) => ({ value, label: t({ all: 'all', active: 'tabActive', paused: 'tabPaused', done: 'tabDone' }[value]) })) },
          { label: t('sortBy'), current: view.sort, onPick: (sort) => set({ sort }), items: SORTS.map((value) => ({ value, label: t({ default: 'sortDefault', next: 'sortNext', updated: 'sortUpdated', name: 'sortName' }[value]) })) }
        ]
      });
      menu = { ...opened, anchor: button };
    });
    mark();
    return button;
  };

  // ----- the frame: a phone's (title, search, tabs in the scrolling body) or a computer's (the filter, the search and + at the right of the title)
  const drawFrame = () => {
    menu?.close();
    state.sign = '';
    state.ideasSign = '';
    cards = new Map();
    const wide = isWide(document);
    root.classList.toggle('is-wide', wide);
    const title = make(document, 'div', 'pj-title', t('title'));
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '1');
    const back = roundButton(document, 'back', t('back'), () => { if (!backOut()) close(); });
    const plus = roundButton(document, 'plus', t('add'), () => edit(null));
    plus.classList.add('has-label');
    plus.append(make(document, 'span', 'pj-round-label', t('addShort')));
    const search = make(document, 'div', 'pj-search');
    const lens = make(document, 'span', 'pj-search-icon');
    lens.innerHTML = ICONS.search(20);
    const input = make(document, 'input', 'pj-search-input');
    input.type = 'search';
    input.enterKeyHint = 'search';
    input.placeholder = t(wide ? 'searchShort' : 'search');
    input.setAttribute('aria-label', t('search'));
    input.value = state.query;
    input.addEventListener('input', () => { state.query = input.value; drawList(); });
    search.append(lens, input);
    const tabs = make(document, 'div', 'pj-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', t('title'));
    for (const key of TABS) {
      const tab = make(document, 'button', 'pj-tab', t({ active: 'tabActive', paused: 'tabPaused', done: 'tabDone' }[key]));
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(key === state.tab));
      tab.addEventListener('click', () => {
        state.tab = key;
        for (const other of tabs.children) other.setAttribute('aria-selected', String(other === tab));
        body.scrollTop = 0;
        drawList();
      });
      tabs.append(tab);
    }
    list = make(document, 'div', 'sch-cards');
    hero = make(document, 'div', 'sch-hero');
    hero.hidden = true;
    const sign = make(document, 'span', 'sch-hero-mark');
    sign.innerHTML = MARKS.calendar;
    hero.append(sign, make(document, 'div', 'sch-hero-title', t('heroTitle')), make(document, 'div', 'sch-hero-text', t('heroText')));
    suggested = make(document, 'div', 'sch-cards sch-ideas');
    const head = make(document, 'header', 'pj-head');
    const body = make(document, 'main', 'pj-body');
    if (wide) {
      const box = make(document, 'div', 'pj-head-actions');
      box.append(filterButton(), search, plus);
      head.append(back, title, box);
      body.append(hero, list, suggested);
      root.replaceChildren(head, body);
    } else {
      head.append(back, title, plus);
      const top = make(document, 'div', 'pj-top');
      top.append(search);
      body.append(tabs, hero, list, suggested);
      root.replaceChildren(head, top, body);
    }
    drawList();
  };

  // ----- the server is asked now, then again while the page is there: often while a task runs, else now and then and when the page is looked at again
  const later = () => {
    win.clearTimeout(timer);
    if (closed) return;
    const tasks = state.tasks || [];
    const next = Math.min(...tasks.filter((task) => task.status === 'active' && task.nextRunAt).map((task) => Date.parse(task.nextRunAt) - Date.now() + 3000), POLL_MS);
    runningSince = tasks.some((task) => task.running) ? runningSince || Date.now() : 0;
    const often = Date.now() - runningSince < JUST_BEGUN_MS ? JUST_BEGUN_POLL_MS : RUNNING_POLL_MS;
    timer = win.setTimeout(() => { if (document.visibilityState === 'hidden') later(); else void refresh(); }, runningSince ? often : Math.max(RUNNING_POLL_MS, next));
    timer?.unref?.();
  };
  async function refresh() {
    if (closed) return;
    if (!hasAccount()) { state.tasks = null; state.failure = 'needAccount'; drawList(); return; }
    const result = await client.list();
    if (closed) return;
    // (What was seen before stays when the server cannot be asked.)
    if (result.ok) Object.assign(state, { tasks: result.tasks, failure: '' });
    else if (state.tasks === null) state.failure = result.reason;
    drawList();
    later();
  }
  const show = () => { state.tasks = client.known; drawList(); later(); };

  const openPanels = () => document.querySelector('.pj-backdrop:not([data-ghost]), .bs-root');
  const onKey = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || menu || openPanels()) return;
    event.preventDefault();
    close();
  };
  const onPopState = () => { if (!scheduleRouteFromPath(win.location.pathname)?.list) close({ addressDone: true }); };
  const onSeen = () => { if (document.visibilityState === 'visible') void refresh(); };
  const media = win.matchMedia?.('(min-width: 768px)') || null;
  const page = { element: root, close, refresh, show, get tasks() { return state.tasks || []; } };
  function close({ addressDone = false } = {}) {
    if (closed) return;
    closed = true;
    menu?.close();
    win.clearTimeout(timer);
    win.removeEventListener('popstate', onPopState);
    win.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onSeen);
    media?.removeEventListener?.('change', drawFrame);
    document.documentElement.classList.remove('pj-open');
    root.remove();
    current = null;
    if (!addressDone) { try { win.history.replaceState(win.history.state, '', '/'); } catch { /* nothing to restore */ } }
    try { opener?.focus?.({ preventScroll: true }); } catch { /* the opener may be gone */ }
    onClose();
  }

  document.documentElement.classList.add('pj-open');
  // (Taken off once it is in: a menu inside a page that is still being moved is placed by the page, not by the screen.)
  root.classList.add('is-coming-in');
  win.setTimeout(() => root.classList.remove('is-coming-in'), 320)?.unref?.();
  (document.getElementById('app-container') || document.body).append(root);
  win.addEventListener('popstate', onPopState);
  win.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onSeen);
  media?.addEventListener?.('change', drawFrame);
  try { if (win.location.pathname !== SCHEDULES_PATH) win.history[scheduleRouteFromPath(win.location.pathname) ? 'replaceState' : 'pushState']({ schedules: true }, '', SCHEDULES_PATH); } catch { /* an address that cannot be set does not stop the page */ }
  drawFrame();
  current = page;
  void refresh();
  if (hasAccount()) void ideas().then((found) => { state.ideas = found; drawList(); }, () => { state.ideas = []; drawList(); });
  return page;
}
