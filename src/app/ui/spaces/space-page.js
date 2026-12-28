// A space that is open (docs/superpowers/specs/2026-12-27-spaces-design.md, §6). On a phone it is the whole screen, with round buttons over its corners: the menu at the left, its chat and the "⋯" at the right.
// On a computer it stands at the right of its chat, as the big screen of the browser agent does (browser-live/panel-dock.js: the edge is dragged), or takes the whole place when the chat is put away. A space that
// was left stays as it was for a while, so that it is there at once when it is opened again.

import { holdBack, releaseBack } from '../browser-live/phone-back.js';
import { createPanelDock } from '../browser-live/panel-dock.js';
import { isWide, make } from '../projects/project-parts.js';
import { createSpaceFrame } from './space-frame.js';
import { spaceButton, spaceIcon } from './space-parts.js';
import { createMakingBar } from './space-progress-view.js';
import { spaceText } from './space-texts.js';

const KEPT = 3;
const PLACE_AFTER_MS = 180;
const GROW = { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const WIDTH_KEY = 'noureon.spacePanel';
const JOB_LATE_MS = 12_000;
const LEAST_WAIT_MS = 15_000;
const MOST_WAIT_MS = 10 * 60_000;

/**
 * deps: document, language(), client, serve(space, name, args), menu(space, button) (the "⋯"), toChat(space) (goes to the chat of the space), allow(space) (asks whether a space of somebody else may use what is the
 * person's; resolves whether it may), backOut() (brings the left menu), storage, onOpen(page), onClose(id). Returns { open(space, options), openMaking(entry), progress(entry), notMade(), view, close(), current, reload(id), changed(space) }.
 */
export function createSpacePage({ document, language, client, serve, menu, toChat, allow = async () => true, backOut = () => false, storage = null, onOpen = () => {}, onClose = () => {} }) {
  const win = document.defaultView;
  const html = document.documentElement;
  const t = (key, values) => spaceText(language(), key, values);
  const dock = createPanelDock({ document, storage: storage && { getItem: () => storage.getItem(WIDTH_KEY), setItem: (_key, value) => storage.setItem(WIDTH_KEY, value), removeItem: () => storage.removeItem(WIDTH_KEY) } });
  const pool = [];
  const grounds = new Map();
  // (Its element is made once and only put away when it is closed: the frames in it would begin anew if they were taken out of the page.)
  let root = null;
  let shown = false;
  let going = null;
  let stage = null;
  let bar = null;
  let chatButton = null;
  let panelButton = null;
  let moreButton = null;
  // Over a space that is being changed: { element, mark, name, bar, icon }.
  let cover = null;
  let current = null;
  // (On a computer a space opens over the whole page; its chat is asked for, and comes from the left.)
  let sideBySide = false;
  let timer = null;
  let covered = false;

  // ----- the room its page has under the buttons and the edges of the phone
  const edges = () => {
    const probe = make(document, 'div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top, 0px);padding-bottom:var(--safe-bottom, 0px)';
    document.body.append(probe);
    const { paddingTop, paddingBottom } = win.getComputedStyle(probe);
    probe.remove();
    return isWide(document) ? { top: 60, bottom: 0 } : { top: Math.round(Math.max(parseFloat(paddingTop) || 0, 10) + 52), bottom: Math.round(parseFloat(paddingBottom) || 0) };
  };
  const tellEdges = () => { const now = edges(); for (const one of pool) one.frame.tell('edges', now); };

  // ----- where it stands
  const wideChat = () => win.matchMedia?.('(min-width: 1024px)').matches === true;
  const isDocked = () => shown && dock.isOpen;
  const place = () => {
    if (!shown) return;
    // (The big screen of the browser agent is in that place already: the space takes the whole room, and leaves it as it was.)
    const taken = html.hasAttribute('data-browser-panel') && !dock.isOpen;
    const beside = wideChat() && sideBySide && !taken;
    if (beside && !dock.isOpen) {
      // (The panel of the timeline and the sources has the same place.)
      document.dispatchEvent(new win.CustomEvent('noureon:side-panel-ask', { detail: { open: false } }));
      dock.open();
      dock.mountHandle(root, { label: t('resize'), snapWords: t('letGo'), onSnap: () => close() });
    } else if (!beside && dock.isOpen) { dock.close(); root.querySelectorAll('.bf-resize, .bf-snap').forEach((node) => node.remove()); }
    root.classList.toggle('is-side', beside);
    // (Over the chat: the menu marks the space, not the chat behind it.)
    html.toggleAttribute('data-space-over', !beside);
    // (A computer has the button at the top left in its place; a narrower screen goes to the chat.)
    chatButton.hidden = wideChat();
    panelButton.hidden = !wideChat() || taken;
    // (A space being made has nothing to rename or share yet.)
    moreButton.hidden = Boolean(current?.making);
    const label = t(beside ? 'hideChat' : 'chat');
    panelButton.title = label;
    panelButton.setAttribute('aria-label', label);
    panelButton.setAttribute('aria-pressed', String(beside));
  };
  /** Shows or puts away the chat beside the space: its left edge goes to its new place, and the chat is there behind it. */
  const showChat = (show) => {
    if (!shown || !wideChat()) return false;
    const from = root.getBoundingClientRect().left;
    sideBySide = show;
    if (show) toChat(current.space);
    place();
    onOpen(api);
    const to = root.getBoundingClientRect().left;
    if (from !== to && !html.classList.contains('is-instant') && !win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.animate([{ left: `${from}px`, width: 'auto' }, { left: `${to}px`, width: 'auto' }], { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
    }
    return isDocked();
  };
  const onSide = (event) => {
    if (!isDocked()) return;
    covered = event.detail?.open === true;
    dock.cover(covered);
    root.classList.toggle('is-covered', covered);
  };
  const onResize = () => { place(); tellEdges(); };

  function build() {
    root = make(document, 'div', 'pj sp');
    root.setAttribute('role', 'region');
    stage = make(document, 'div', 'sp-stage');
    bar = make(document, 'div', 'sp-bar');
    const left = make(document, 'div', 'sp-bar-left');
    panelButton = spaceButton(document, 'panel', t('chat'), () => { if (current) showChat(!isDocked()); });
    left.append(spaceButton(document, 'menu', t('menu'), () => { if (!backOut()) close(); }, 'sp-round sp-menu-button'), panelButton);
    const right = make(document, 'div', 'sp-bar-right');
    chatButton = spaceButton(document, 'chat', t('chat'), () => {
      if (!current) return;
      const { space } = current;
      close();
      toChat(space);
    });
    const more = spaceButton(document, 'dots', t('more'), () => { if (current) menu(current.space, more); });
    more.setAttribute('aria-haspopup', 'menu');
    moreButton = more;
    const cross = spaceButton(document, 'close', t('close'), () => close(), 'sp-round sp-cross');
    right.append(chatButton, more, cross);
    bar.append(left, right);
    root.append(stage, bar);
    (document.getElementById('app-container') || document.body).append(root);
  }
  const listen = () => {
    win.addEventListener('resize', onResize);
    document.addEventListener('noureon:side-panel', onSide);
    document.addEventListener('visibilitychange', onVisible);
    win.addEventListener('keydown', onKey);
  };
  const onKey = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('.pj-menu:not([data-ghost]), .bs-root, .pj-backdrop:not([data-ghost]), .modal.visible')) return;
    if (root?.contains(event.target) || event.target === document.body) { event.preventDefault(); close(); }
  };

  // ----- what a background program or another device changed
  const follow = () => {
    win.clearTimeout(timer);
    if (!current || current.making || document.visibilityState === 'hidden') return;
    const { space } = current;
    const next = space.job?.nextRunAt ? Date.parse(space.job.nextRunAt) - Date.now() + JOB_LATE_MS : MOST_WAIT_MS;
    timer = win.setTimeout(() => { void look(); }, Math.min(MOST_WAIT_MS, Math.max(LEAST_WAIT_MS, next)));
  };
  const look = async () => {
    const one = current;
    if (!one || one.making) return;
    const found = await client.refresh(one.id);
    if (current !== one) return;
    if (found.ok) {
      one.space = found.space;
      // (By what this very frame was made of: the kept page of the client may be newer than it.)
      if (one.version && one.version !== found.space.updatedAt) { await reload(one.id); return; }
      if (found.changed) one.frame?.tell('data', { data: found.data });
    } else if (found.reason === 'gone') { close(); return; }
    follow();
  };
  const onVisible = () => {
    if (!current) return;
    if (document.visibilityState === 'hidden') { current.frame?.tell('hide'); win.clearTimeout(timer); } else { current.frame?.tell('show'); void look(); }
  };

  const drop = (one) => { const at = pool.indexOf(one); if (at >= 0) pool.splice(at, 1); one.frame?.dispose(); };
  const say = (words, again, label = t('again')) => {
    const box = make(document, 'div', 'sp-say');
    box.append(make(document, 'p', '', words));
    if (again) { const button = make(document, 'button', 'pj-button', label); button.type = 'button'; button.addEventListener('click', () => { box.remove(); again(); }); box.append(button); }
    stage.append(box);
    return box;
  };

  /** Loads the page of a space into the stage. */
  async function load(one, { fresh = false } = {}) {
    stage.querySelector('.sp-say')?.remove();
    // (Only when it takes a moment: what comes at once needs no place kept for it.)
    const place = make(document, 'div', 'sp-load glint');
    const wait = win.setTimeout(() => stage.append(place), PLACE_AFTER_MS);
    const over = () => { win.clearTimeout(wait); place.remove(); };
    const found = await client.open(one.id, { fresh });
    if (current !== one) { over(); return; }
    if (!found.ok) {
      over();
      if (found.reason === 'gone') { say(t('gone')); return; }
      say(t(found.reason === 'offline' || found.reason === 'needAccount' ? found.reason : 'broken'), () => { void load(one, { fresh: true }); });
      return;
    }
    one.space = found.opened.space;
    one.version = one.space.updatedAt;
    root.setAttribute('aria-label', one.space.name);
    if (!one.space.granted && !one.asked) {
      one.asked = true;
      const may = await allow(one.space);
      if (current !== one) { over(); return; }
      if (may) { const kept = await client.open(one.id); if (kept.ok) one.space = kept.opened.space; }
    }
    const frame = createSpaceFrame({
      document, opened: found.opened, serve: (name, args) => serve(one.space, name, args), edges: edges(),
      // (The browser asks the person too. One that came from somebody else has to have said so, and to have been allowed.)
      may: (name) => one.space.granted && (!one.space.added || one.space.uses.includes(name)),
      onReady: ({ ground }) => {
        over();
        if (ground) { grounds.set(one.id, ground); if (current === one) root.style.setProperty('--sp-ground', ground); }
        frame.element.classList.add('is-ready');
        for (const old of stage.querySelectorAll('.sp-frame')) if (old !== frame.element && old.dataset.space === one.id) old.remove();
      }
    });
    one.frame = frame;
    frame.element.dataset.space = one.id;
    frame.element.classList.add('is-open');
    stage.prepend(frame.element);
    follow();
    // (It was shown as it was last seen: what is new comes in a moment.)
    if (found.kept) void look();
  }

  /** The page is brought up, if it is not, and what was on it is left. Returns whether it was not there. */
  function appear() {
    const fresh = !shown;
    if (!root) build();
    if (fresh) {
      shown = true;
      sideBySide = false;
      going?.cancel();
      going = null;
      root.classList.add('pj');
      root.hidden = root.inert = false;
      listen();
    }
    if (current) leave(current);
    return fresh;
  }
  function open(space, { from = null, still = false } = {}) {
    if (current?.id === space.id) return;
    const fresh = appear();
    let one = pool.find((kept) => kept.id === space.id);
    // (Its page was changed since: the one that is kept is of an earlier version.)
    if (one?.version && space.updatedAt && one.version !== space.updatedAt) { drop(one); one = null; }
    current = one || { id: space.id, space, frame: null, asked: false };
    root.setAttribute('aria-label', space.name);
    root.style.setProperty('--sp-ground', grounds.get(space.id) || 'var(--chat-bg)');
    if (one) {
      one.space = space;
      one.frame.element.classList.add('is-open');
      one.frame.wake();
      void look();
    } else {
      one = current;
      pool.push(one);
      while (pool.length > KEPT) drop(pool.find((kept) => kept !== current));
      void load(one);
    }
    arrive(fresh, { from, still });
  }
  function arrive(fresh, { from = null, still = false } = {}) {
    place();
    if (!wideChat()) holdBack(win, () => close());
    if (fresh && !still && !html.classList.contains('is-instant') && !win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (from && !root.classList.contains('is-side')) {
        const at = root.getBoundingClientRect();
        root.animate([{ clipPath: `inset(${Math.max(0, from.top - at.top)}px ${Math.max(0, at.right - from.right)}px ${Math.max(0, at.bottom - from.bottom)}px ${Math.max(0, from.left - at.left)}px round 18px)` }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], GROW);
      } else root.animate([{ opacity: 0, translate: isDocked() ? '1.5rem 0' : '0 0.75rem' }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
    }
    onOpen(api);
  }
  const leave = (one) => { win.clearTimeout(timer); progress(null); one.bar?.stop(); one.view?.remove(); one.frame?.element.classList.remove('is-open'); one.frame?.rest(); if (!one.frame && !one.making) drop(one); stage.querySelector('.sp-say')?.remove(); };

  // ----- how far a space is that a reply is at (space-progress.js): one that is being made, or changed, has a page with its icon, its name and the bar (never the page as it was or half done)
  const uncover = () => { if (!cover) return; cover.bar.stop(); cover.element.remove(); cover = null; };
  const makingView = (icon, name) => {
    const element = make(document, 'div', 'sp-making');
    const mark = spaceIcon(document, icon, 'sp-icon');
    const words = make(document, 'div', 'sp-making-name', name);
    const bar = createMakingBar({ document, language });
    element.append(mark, words, bar.element);
    return { element, mark, name: words, bar, icon: icon || '' };
  };
  /** `entry` (space-events.js) of what is shown here, or null: nothing of it is being made any more. */
  function progress(entry) {
    if (!entry || !root) { uncover(); return; }
    if (current?.making) { if (current.runId === entry.runId) told(entry); return; }
    if (!current) return;
    if (!cover) {
      cover = makingView(entry.icon || current.space.icon, entry.name || current.space.name);
      cover.element.classList.add('is-over');
      stage.append(cover.element);
    }
    cover.bar.show(entry);
  }
  /** The page of a space that is being made: its icon and name, as far as they are known, and the bar. */
  function told(entry) {
    const one = current;
    const name = entry.name || t('newSpace');
    one.space = { ...one.space, name, icon: entry.icon, conversationId: entry.conversationId };
    root.setAttribute('aria-label', name);
    if (one.name.textContent !== name) one.name.textContent = name;
    if (one.icon !== entry.icon) { one.icon = entry.icon; const mark = spaceIcon(document, entry.icon, 'sp-icon'); one.mark.replaceWith(mark); one.mark = mark; }
    one.bar.show(entry);
  }
  function openMaking(entry, { still = false } = {}) {
    if (current?.making && current.runId === entry.runId) return;
    const fresh = appear();
    const { element: view, mark, name, bar } = makingView('', '');
    current = { id: `making:${entry.runId}`, runId: entry.runId, making: true, frame: null, view, mark, name, bar, icon: '', space: { id: '', name: '', icon: '', conversationId: entry.conversationId, uses: [], granted: true } };
    root.style.setProperty('--sp-ground', 'var(--chat-bg)');
    stage.append(view);
    arrive(fresh, { still });
    progress(entry);
  }
  /** The reply ended and there is no space: said so, with the way to its chat. */
  function notMade() {
    if (!current?.making) return;
    const { space } = current;
    current.bar.stop();
    current.view.remove();
    say(t('notMade'), () => { close(); toChat(space); }, t('chat'));
  }
  function close({ restore = true } = {}) {
    if (!shown) return;
    const { id } = current;
    leave(current);
    current = null;
    dock.close();
    html.removeAttribute('data-space-over');
    releaseBack(win);
    win.removeEventListener('resize', onResize);
    document.removeEventListener('noureon:side-panel', onSide);
    document.removeEventListener('visibilitychange', onVisible);
    win.removeEventListener('keydown', onKey);
    shown = false;
    root.inert = true;
    const put = () => { going = null; root.hidden = true; root.classList.remove('pj', 'is-side', 'is-covered'); root.querySelectorAll('.bf-resize, .bf-snap').forEach((node) => node.remove()); };
    if (restore && !html.classList.contains('is-instant') && !win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      going = root.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: root.classList.contains('is-side') ? '1rem 0' : '0 0.75rem' }], { duration: 150, easing: 'ease-out', fill: 'forwards' });
      const mine = going;
      mine.finished.then(() => { if (going === mine) { put(); mine.cancel(); } }, () => {});
    } else put();
    onClose(id);
  }
  /** The space was changed (by the model, or somewhere else): its page is loaded anew, if it is here. */
  async function reload(id) {
    const one = pool.find((kept) => kept.id === id);
    if (!one) return;
    if (one !== current) { drop(one); return; }
    await load(one, { fresh: true });
  }

  const api = {
    open, openMaking, progress, notMade, close, reload,
    /** What is on the page: { id } of a space, or { runId } of one being made; null when it is not shown. */
    get view() { return current ? (current.making ? { runId: current.runId } : { id: current.id }) : null; },
    get current() { return current?.space || null; },
    get isBeside() { return isDocked(); },
    /** Brings the chat beside the space, on a computer. False when there is no room for both: the caller goes to the chat some other way. */
    showChat: () => isDocked() || showChat(true),
    get element() { return shown ? root : null; },
    /** Its name or its icon is another one now. */
    changed(space) { const one = pool.find((kept) => kept.id === space.id); if (one) { one.space = space; if (one.version) one.version = space.updatedAt; } if (one && one === current) root.setAttribute('aria-label', space.name); },
    forget(id) { if (current?.id === id) close(); const one = pool.find((kept) => kept.id === id); if (one) drop(one); }
  };
  return api;
}
