// The rail of icons on the left of a computer and the way it keeps the panel beside it (docs/superpowers/specs/2026-11-05-desktop-rail-sidebar-design.md). The panel is the left menu (#sidebar) as it is;
// the rail is the element `#desktop-rail` of the page, filled here. What this does:
//   - says what the layout is (rail-mode.js) on <html> (`data-rail-layout`), keeps it right when the window changes size or the choice changes;
//   - opens the panel when the layout docks it (pinned) and shuts it when it does not, with the same `toggleSidebar` the menu always used;
//   - on hover, opens the panel over the page while the pointer is on the rail or on the panel (`data-rail-peek`), after the pointer left it shuts it a moment later;
//   - makes the button of the top bar and the key Ctrl/Cmd+Shift+S dock or free the panel (the choice is kept on this device), and in the drawer layout open and close it.
// Names are put in with textContent; the markup that is not text is made here, not taken from a person.

import { PAGE_OPENS_EVENT } from '../pages/page-and-menu.js';
import { openRailMenu } from './rail-menu.js';
import { mountPanelModeRow } from './rail-settings.js';
import { mountSettingsHead } from './rail-panels.js';
import { registerShortcutAction } from '../shortcuts/shortcut-actions.js';
import { onShortcutsChanged, shortcutLabelFor } from '../shortcuts/shortcut-hints.js';
import { layoutFor, otherMode, readPanelMode, writePanelMode, PEEK_LEAVE_MS, SETTINGS_PEEK_MS, RAIL_MIN_WIDTH, DOCKED_MIN_WIDTH } from './rail-mode.js';

// How long the panel is held shut after it was freed, while the pointer is still on the button that freed it.
const HOLD_MS = 700;
const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = Object.freeze({
  home: '<path d="M3 10.5 12 3l9 7.5"></path><path d="M5 9v12h5v-6h4v6h5V9"></path>',
  sidebar: '<rect x="3" y="3" width="18" height="18" rx="4"></rect><path d="M9 3v18"></path>',
  // The two modes of the panel are drawn differently so that the person sees which one is on: docked (the panel is a part of the page: its side is filled) and on hover (the panel comes and goes: a dashed
  // edge and an arrow that points to where it opens).
  panelPinned: '<rect x="3" y="3" width="18" height="18" rx="4"></rect><path d="M9 3v18"></path><path d="M7 3H7a4 4 0 0 0-4 4v10a4 4 0 0 0 4 4h2V3z" fill="currentColor" fill-opacity="0.35" stroke="none"></path>',
  panelHover: '<rect x="3" y="3" width="18" height="18" rx="4"></rect><path d="M10 3v18" stroke-dasharray="1.7 2.5"></path><path d="m5.2 9.5 2.5 2.5-2.5 2.5"></path>',
  compose: '<path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path>',
  extensions: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"></rect><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"></rect><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"></rect><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"></rect>'
});

function icon(document, name) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] || '';
  return svg;
}

/** The label of a shortcut with the key: Ctrl+, or ⌘, . */
export const shortcutHint = (platform = '', key = '') => (/mac|iphone|ipad/i.test(platform) ? `⌘${key}` : `Ctrl+${key}`);

/** The label of the shortcut that docks or frees the panel. */
export const shortcutLabel = (platform = '') => (/mac|iphone|ipad/i.test(platform) ? '⌘⇧S' : 'Ctrl+Shift+S');

/**
 * deps: document, storage (localStorage or null), toggleSidebar(show?) (the one of the menu), text(key) (the words of the rail and of the page), platform (navigator.platform), setTimeout / clearTimeout.
 * Returns { layout(), mode(), setMode(mode), togglePanel(), peek(on), items, stop() } or null when the page has no `#desktop-rail`.
 */
export function createRail({ document, storage = null, toggleSidebar, text, platform = '', setTimeout: later, clearTimeout: cancel }) {
  const win = document.defaultView || globalThis;
  const rail = document.getElementById('desktop-rail');
  const sidebar = document.getElementById('sidebar');
  if (!rail || !sidebar) return null;
  const root = document.documentElement;
  const wait = later || win.setTimeout.bind(win);
  const unwait = cancel || win.clearTimeout.bind(win);
  const coarse = win.matchMedia?.('(pointer: coarse)') || null;
  let choice = readPanelMode(storage);
  let current = '';
  let timer = null;
  const stops = [];
  const listen = (target, type, handler, options) => { target.addEventListener(type, handler, options); stops.push(() => target.removeEventListener(type, handler, options)); };

  // ----- the icons of the rail: the places one goes to. Each has a panel (the one of the chats for now).
  const storePage = () => document.querySelector('body > .cs');
  const items = [
    { id: 'home', icon: 'home', label: () => text('railHome'), go: () => { document.querySelector('body > .cs .cs-back')?.click(); } },
    { id: 'extensions', icon: 'extensions', label: () => text('railExtensions'), go: () => { document.getElementById('open-cli-store-btn')?.click(); } }
  ];
  let activeId = 'home';
  const settingsPage = () => document.getElementById('settings-modal');
  const settingsOpen = () => Boolean(settingsPage()?.classList.contains('visible'));
  // The place that is lit is the one whose page is on the screen; the settings are a page of their own (the account's menu), so while they are there no place is lit.
  const placeNow = () => (settingsOpen() ? '' : storePage() ? 'extensions' : 'home');
  let settingsWasOpen = false;
  const syncActive = () => {
    placeInlineToggles();
    // The settings are opened from the menu of the account, with no icon of their own to be on: on hover their list shows for a moment (and stays while the pointer comes to it).
    const settingsNow = settingsOpen();
    if (settingsNow && !settingsWasOpen && current === 'hover') { peek(true); leave(SETTINGS_PEEK_MS); }
    settingsWasOpen = settingsNow;
    // The settings open over the app, under the page of the Extensions (a layer above): the page goes, as it does when another place of the rail is chosen.
    if (settingsOpen() && storePage()) document.querySelector('body > .cs .cs-back')?.click();
    const next = placeNow();
    if (next !== activeId) { activeId = next; labels(); }
  };
  const top = document.createElement('div');
  top.className = 'rail-top';
  const bottom = document.createElement('div');
  bottom.className = 'rail-bottom';
  bottom.id = 'rail-bottom';
  // The head of the panel (the chats): the search, the batch select and, where the new chat used to be, the button that docks or frees the panel; the new chat is a row under the search.
  // The old buttons stay in the page (other parts press them) and are hidden by the style while there is a rail.
  const header = sidebar.querySelector('.p-2.flex');
  const panelToggle = document.createElement('button');
  panelToggle.type = 'button';
  panelToggle.id = 'rail-panel-toggle';
  panelToggle.className = 'sidebar-item p-2 rounded-full w-10 h-10 flex items-center justify-center flex-shrink-0';
  if (header) header.append(panelToggle);
  const newChat = document.createElement('button');
  newChat.type = 'button';
  newChat.id = 'rail-new-chat';
  newChat.className = 'sidebar-item cli-sidebar-entry w-full text-left rounded-lg flex items-center';
  const newChatIcon = icon(document, 'compose');
  newChatIcon.setAttribute('class', 'cli-sidebar-icon');
  newChatIcon.setAttribute('width', '18');
  newChatIcon.setAttribute('height', '18');
  const newChatLabel = document.createElement('span');
  newChatLabel.className = 'cli-sidebar-label';
  newChatLabel.dataset.langKey = 'newChat';
  newChat.append(newChatIcon, newChatLabel);
  sidebar.querySelector('.overflow-y-auto')?.prepend(newChat);
  newChat.addEventListener('click', () => { document.getElementById('new-chat-btn')?.click(); });
  panelToggle.addEventListener('click', () => togglePanel());

  const avatar = document.createElement('button');
  avatar.type = 'button';
  avatar.className = 'rail-btn rail-avatar';
  avatar.setAttribute('aria-haspopup', 'menu');
  avatar.setAttribute('aria-expanded', 'false');
  avatar.innerHTML = '<span class="user-avatar" aria-hidden="true"></span>';
  bottom.append(avatar);
  rail.replaceChildren(top, bottom);
  rail.setAttribute('aria-hidden', 'false');
  const buttons = new Map();
  const drawItems = () => {
    top.replaceChildren();
    for (const item of items) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'rail-btn';
      button.dataset.railItem = item.id;
      button.append(icon(document, item.icon));
      button.addEventListener('click', () => activate(item.id));
      buttons.set(item.id, button);
      top.append(button);
    }
    labels();
  };
  // The button that docks or frees the panel shows the mode that is on (the icon, the name in its title) and says what pressing it does. A change of the mode swaps the icon with a short fade.
  const toggleIconName = () => (current === 'drawer' ? 'sidebar' : choice === 'hover' ? 'panelHover' : 'panelPinned');
  const toggleLabel = () => {
    const keys = shortcutLabelFor('togglePanel', platform);
    const shortcut = keys ? `(${keys})` : '';
    if (current === 'drawer') return `${text('railPanelToggle')} ${shortcut}`.trim();
    const now = text(choice === 'hover' ? 'railPanelHover' : 'railPanelPinned');
    const next = text(choice === 'hover' ? 'railToggleToPinned' : 'railToggleToHover');
    return `${now} · ${next} ${shortcut}`.trim();
  };
  const paintToggle = (button) => {
    const name = toggleIconName();
    if (button.dataset.railIcon === name) return;
    const first = !button.dataset.railIcon;
    button.dataset.railIcon = name;
    button.replaceChildren(icon(document, name));
    if (first) return;
    button.classList.remove('is-swapping');
    // read a style so that the animation starts again when the class is put back
    void button.offsetWidth;
    button.classList.add('is-swapping');
  };
  const syncToggles = () => {
    const text_ = toggleLabel();
    for (const button of [panelToggle, ...document.querySelectorAll('.rail-inline-toggle')]) {
      paintToggle(button);
      button.title = text_;
      button.setAttribute('aria-label', text_);
      if (current === 'drawer') button.removeAttribute('aria-pressed'); else button.setAttribute('aria-pressed', String(choice === 'pinned'));
    }
  };
  // The button that docks or frees the panel also stands in the title of the panel of the Extensions and of the settings (the head of the left menu has its own).
  const addInlineToggle = (host) => {
    if (!host || host.querySelector('.rail-inline-toggle')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rail-inline-toggle';
    button.addEventListener('click', () => togglePanel());
    host.append(button);
    labels();
  };
  const placeInlineToggles = () => {
    addInlineToggle(document.querySelector('body > .cs .cs-nav-title'));
    addInlineToggle(document.querySelector('#settings-modal .rail-panel-head'));
  };
  const labels = () => {
    rail.setAttribute('aria-label', text('railLabel'));
    syncToggles();
    for (const item of items) {
      const button = buttons.get(item.id);
      if (!button) continue;
      const label = item.label();
      button.title = label;
      button.setAttribute('aria-label', label);
      button.classList.toggle('is-active', item.id === activeId);
      if (item.id === activeId) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    }
    modeRow?.labels();
    settingsHead?.labels();
    newChatLabel.textContent = text('newChat');
    const account = text('railAccount');
    avatar.title = account;
    avatar.setAttribute('aria-label', account);
    const toggle = document.getElementById('menu-toggle-btn');
    if (toggle) {
      const label = toggleLabel();
      toggle.title = label;
      toggle.setAttribute('aria-label', label);
    }
  };

  const isOpen = () => sidebar.classList.contains('open');
  const modeRow = mountPanelModeRow({ document, text, onChange: (mode) => setMode(mode) });
  const settingsHead = mountSettingsHead({ document, text });

  // ----- the layout
  const currentLayout = () => layoutFor(win.innerWidth, choice, { coarse: Boolean(coarse?.matches) });
  function apply() {
    const next = currentLayout();
    const changed = next !== current;
    current = next;
    if (next === 'none') {
      root.removeAttribute('data-rail-layout');
      root.removeAttribute('data-rail-peek');
    } else {
      root.setAttribute('data-rail-layout', next);
      if (next !== 'hover') root.removeAttribute('data-rail-peek');
    }
    modeRow?.sync(next, choice);
    syncToggles();
    if (!changed) return;
    // The parts that live in the rail or in the menu when there is none (the usage rings) place themselves again.
    try { document.dispatchEvent(new win.CustomEvent('noureon:rail-layout', { detail: { layout: next } })); } catch { /* nothing listens */ }
    // The panel follows the layout: docked it is open, in every other layout it is shut until it is asked for.
    if (next === 'pinned') { if (!isOpen()) toggleSidebar(true); } else if (isOpen()) toggleSidebar(false);
    const toggle = document.getElementById('menu-toggle-btn');
    toggle?.setAttribute('aria-expanded', String(next === 'pinned'));
    panelToggle.setAttribute('aria-expanded', String(next === 'pinned'));
  }

  // ----- the panel on hover
  function peek(on) {
    if (on) release();
    unwait(timer);
    timer = null;
    if (current !== 'hover') { root.removeAttribute('data-rail-peek'); return; }
    if (on) root.setAttribute('data-rail-peek', 'on'); else root.removeAttribute('data-rail-peek');
  }
  // Right after the panel was freed (the choice went to "on hover") the pointer is still on the button that did it, and that button may be drawn again under the pointer, which the browser tells as the pointer
  // coming in: the panel must not come back for that. It is held shut until the pointer is seen on the page (outside the zone) or a moment has passed, and then the pointer on the rail brings it as always.
  let held = false;
  let holdTimer = null;
  const hold = () => {
    held = true;
    unwait(holdTimer);
    holdTimer = wait(() => { holdTimer = null; held = false; }, HOLD_MS);
  };
  const release = () => { held = false; unwait(holdTimer); holdTimer = null; };
  const enter = () => { if (!held) peek(true); };
  const leave = (ms = PEEK_LEAVE_MS) => {
    unwait(timer);
    timer = wait(() => { timer = null; peek(false); }, ms);
  };
  // The places where the pointer (or the keyboard) brings the panel out and keeps it out: the panel of the page that is on the screen (the left menu, the list of the Extensions, the list of the settings)
  // and the one thing on the rail that is that page's own (the house for the home, the squares for the Extensions, the picture of the account for the settings, which are opened from it). Another
  // place of the rail is a door, not the panel: the pointer on it brings nothing (pressing it goes there, and then it is the page's own). The empty strip of the rail brings nothing either.
  const PANELS = '#sidebar, body > .cs .cs-nav, #settings-modal nav';
  const ownIcon = () => (settingsOpen() ? '.rail-avatar' : storePage() ? '[data-rail-item="extensions"]' : '[data-rail-item="home"]');
  const inPanel = (node) => Boolean(node?.closest?.(PANELS));
  const onOwnIcon = (node) => Boolean(node?.closest?.(`#desktop-rail ${ownIcon()}`));
  const inZone = (node) => inPanel(node) || onOwnIcon(node);
  const onRailThing = (node) => Boolean(node?.closest?.('#desktop-rail .rail-btn, #desktop-rail .oq-entry'));
  listen(document, 'pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    if (inZone(event.target)) enter(); else release();
  });
  // Leaving the panel or any thing of the rail (a door that was pressed counts: the page it opened may not be there yet) lets the panel go, unless the pointer goes to another part of the zone.
  listen(document, 'pointerout', (event) => { if (event.pointerType !== 'touch' && (inZone(event.target) || onRailThing(event.target)) && !inZone(event.relatedTarget)) leave(); });
  listen(document, 'focusin', (event) => { if (inZone(event.target)) enter(); });
  listen(document, 'focusout', (event) => { if (inZone(event.target) && !inZone(event.relatedTarget)) leave(); });
  listen(document, 'keydown', (event) => { if (event.key === 'Escape' && root.getAttribute('data-rail-peek') === 'on') peek(false); });
  // The settings have no cross beside the rail: Escape is their way out too (when nothing else that Escape belongs to is open: a field being typed in, another dialog, the menu of the account).
  listen(document, 'keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || current === 'none' || !settingsOpen()) return;
    if (event.target?.closest?.('input, select, textarea, [contenteditable="true"]') || document.querySelector('.rail-menu')) return;
    if ([...document.querySelectorAll('.modal.visible')].some((modal) => modal.id !== 'settings-modal')) return;
    document.getElementById('close-settings-btn')?.click();
  });

  // ----- the choice and the places
  function setMode(mode) {
    if (mode !== 'pinned' && mode !== 'hover') return;
    choice = mode;
    writePanelMode(storage, mode);
    apply();
    labels();
  }
  function togglePanel() {
    if (current === 'drawer') { toggleSidebar(); return; }
    if (current === 'none') return;
    setMode(otherMode(choice));
    if (choice === 'hover') { hold(); peek(false); }
  }
  function activate(id) {
    const item = items.find((entry) => entry.id === id);
    if (!item) return;
    // The settings are a page over the app: going to a place lets them go (their own way out).
    if (settingsOpen()) document.getElementById('close-settings-btn')?.click();
    // The page of a place lies over the app (the Extensions); the home (the chats) is what is under it, so going there lets the page go.
    if (id === 'home' && storePage()) { item.go(); peek(true); return; }
    // (The page of the scheduled tasks lies over the chats too: the house leaves it, as the arrow at its title does.)
    if (id === 'home' && document.querySelector('#app-container > .sch.is-wide')) { document.dispatchEvent(new document.defaultView.CustomEvent(PAGE_OPENS_EVENT, { detail: { name: 'home' } })); peek(true); return; }
    if (id !== 'home') {
      if (current === 'drawer' && isOpen()) toggleSidebar(false);
      item.go();
      // The pointer is on the icon that was pressed, and that icon is the page's own once the page is there: the panel of the page that comes is out at once, and goes when the pointer leaves.
      peek(true);
      return;
    }
    activeId = id;
    labels();
    if (current === 'drawer') { if (!isOpen()) toggleSidebar(true); } else if (current === 'hover') peek(true);
  }

  // ----- the account: its picture is drawn by the avatar part (it paints every .user-avatar); its menu has settings, the dashboard and logout, which are the buttons the page already has.
  let menu = null;
  const press = (id) => () => { document.getElementById(id)?.click(); };
  function openMenu() {
    if (menu) { menu.close(); return; }
    const name = document.getElementById('username-display')?.textContent || '';
    menu = openRailMenu({
      document, anchor: avatar, title: name, onClose: () => { menu = null; },
      items: [
        { id: 'settings', label: text('settings'), hint: shortcutLabelFor('openSettings', platform), icon: 'settings', action: press('settings-btn') },
        { id: 'dashboard', label: text('railDashboard'), icon: 'dashboard', action: press('user-profile-btn') },
        { id: 'logout', label: text('logout'), icon: 'logout', danger: true, action: press('logout-btn') }
      ]
    });
  }
  avatar.addEventListener('click', openMenu);
  // The settings by their shortcut (the keys are chosen in the settings, ui/shortcuts/): the button the page has.
  stops.push(registerShortcutAction('openSettings', () => { if (current === 'none') return false; press('settings-btn')(); return true; }));
  // The button of the top bar: with a rail it docks or frees the panel (the menu's own handler would open and shut it, which is not what the rail does); in the drawer layout and on a phone it is what it was.
  listen(document, 'click', (event) => {
    if (current === 'none' || current === 'drawer') return;
    const button = event.target?.closest?.('#menu-toggle-btn');
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    togglePanel();
  }, true);
  // Docking or freeing the panel by its shortcut.
  stops.push(registerShortcutAction('togglePanel', () => { if (current === 'none') return false; togglePanel(); return true; }));
  // The title of a button and the hint of a menu name the keys the person chose: they are written again when the keys change.
  stops.push(onShortcutsChanged(() => labels()));

  // ----- start
  drawItems();
  apply();
  for (const query of [`(min-width: ${RAIL_MIN_WIDTH}px)`, `(min-width: ${DOCKED_MIN_WIDTH}px)`]) {
    const media = win.matchMedia?.(query);
    if (media?.addEventListener) { media.addEventListener('change', apply); stops.push(() => media.removeEventListener('change', apply)); }
  }
  coarse?.addEventListener?.('change', apply);
  listen(win, 'resize', apply);
  // The Extensions page is a layer in the body: while it is there its place is the lit one.
  if (typeof win.MutationObserver === 'function') {
    const watch = new win.MutationObserver(syncActive);
    watch.observe(document.body, { childList: true });
    if (settingsPage()) watch.observe(settingsPage(), { attributes: true, attributeFilter: ['class'] });
    stops.push(() => watch.disconnect());
  }
  syncActive();

  return {
    items,
    layout: () => current,
    mode: () => choice,
    setMode,
    togglePanel,
    peek,
    refresh: () => { apply(); labels(); },
    stop() { menu?.close({ refocus: false }); unwait(timer); stops.splice(0).forEach((stop) => stop()); root.removeAttribute('data-rail-layout'); root.removeAttribute('data-rail-peek'); }
  };
}
