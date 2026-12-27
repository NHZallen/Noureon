// The spaces in the left menu (docs/superpowers/specs/2026-12-27-spaces-design.md, §8): every space of the person with its icon, and as the last row "Create a space". What can be done with one is behind a long press
// on a phone and the "⋯" (or the right button) on a computer. The pinned ones stand with everything else that is pinned (ui/pins/pins.js).

import { drawPins, registerPins } from '../pins/pins.js';
import { make } from '../projects/project-parts.js';
import { spacesBeingMade } from './space-events.js';
import { spacesAtWork } from './space-progress.js';
import { spaceButton, spaceIcon, SPACE_MARKS } from './space-parts.js';
import { spaceText } from './space-texts.js';

const HOLD_MS = 500;

/** deps: document, language(), spaces (what start-spaces.js returns: client, open, create, showMenu, onChange, current), hasAccount(). Returns { render }. */
export function createSidebarSpaces({ document, language, spaces, hasAccount = () => true }) {
  const win = document.defaultView;
  const t = (key, values) => spaceText(language(), key, values);
  const isPhone = () => win.innerWidth < 768;
  // The spaces a reply is at: those there already have their name lit, the others a row of their own until they are there.
  let atWork = { working: new Map(), pending: [] };

  const rowOf = (space) => {
    const row = make(document, 'div', `sidebar-item sp-side-row w-full text-left p-2.5 rounded-lg flex items-center justify-between cursor-pointer${spaces.current?.id === space.id ? ' active' : ''}`);
    row.dataset.spaceId = space.id;
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    const name = make(document, 'span', `sp-side-name truncate text-sm${atWork.working.has(space.id) ? ' glint-words' : ''}`, space.name);
    const more = spaceButton(document, 'updown', t('more'), (event) => { event.stopPropagation(); void spaces.showMenu(space, 'side', { anchor: more }); }, 'sp-side-more');
    more.setAttribute('aria-haspopup', 'menu');
    row.append(spaceIcon(document, space.icon, 'sp-side-icon'), name, more);
    // A long press: the menu where the finger is; the click that follows is not a press on the row.
    let timer = null;
    let held = false;
    let from = null;
    const stop = () => { win.clearTimeout(timer); timer = null; };
    row.addEventListener('pointerdown', (event) => {
      if (!isPhone() || event.pointerType === 'mouse') return;
      held = false;
      from = { x: event.clientX, y: event.clientY };
      timer = win.setTimeout(() => { held = true; void spaces.showMenu(space, 'side', { point: { x: from.x, y: from.y } }); }, HOLD_MS);
    });
    row.addEventListener('pointermove', (event) => { if (timer && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 8) stop(); });
    for (const name_ of ['pointerup', 'pointercancel', 'pointerleave']) row.addEventListener(name_, stop);
    // (The finger that held it lifts over what came up: that is not a press on the row. `held` stays until the next press, for a click that comes all the same.)
    row.addEventListener('touchend', (event) => { if (held) event.preventDefault(); }, { passive: false });
    row.addEventListener('contextmenu', (event) => { event.preventDefault(); if (!isPhone()) void spaces.showMenu(space, 'side', { point: { x: event.clientX, y: event.clientY } }); });
    row.addEventListener('click', () => { if (held) { held = false; return; } void spaces.open(space.id); });
    row.addEventListener('keydown', (event) => { if (event.target === row && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); void spaces.open(space.id); } });
    return row;
  };
  const pendingRow = (entry) => {
    const row = make(document, 'button', `sidebar-item sp-side-row w-full text-left p-2.5 rounded-lg flex items-center cursor-pointer${spaces.page()?.view?.runId === entry.runId ? ' active' : ''}`);
    row.type = 'button';
    row.append(spaceIcon(document, entry.icon, 'sp-side-icon'), make(document, 'span', 'sp-side-name truncate text-sm glint-words', entry.name || t('newSpace')));
    row.addEventListener('click', () => { void spaces.openMaking(entry.runId); });
    return row;
  };
  registerPins('space', { items: () => (spaces.client.known || []).filter((space) => space.pinned), row: rowOf });

  document.getElementById('spaces-create-btn')?.addEventListener('click', () => { void spaces.create(); });
  function render() {
    // (Without a cloud account there are none: the row that makes one says what is needed.)
    const known = hasAccount() ? spaces.client.known || [] : [];
    atWork = spacesAtWork(hasAccount() ? spacesBeingMade() : [], known);
    drawPins(document);
    const list = document.getElementById('spaces-list');
    if (!list) return;
    list.replaceChildren(...atWork.pending.map(pendingRow), ...known.filter((space) => !space.pinned).map(rowOf));
    const create = document.getElementById('spaces-create-btn');
    const icon = create?.querySelector('.sp-side-icon');
    if (icon && !icon.firstChild) icon.innerHTML = SPACE_MARKS.add;
  }
  spaces.onChange(render);
  render();
  return { render };
}
