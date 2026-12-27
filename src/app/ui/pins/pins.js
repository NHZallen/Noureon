// The place at the top of the left menu where everything pinned stands together (docs/superpowers/specs/2026-12-27-spaces-design.md, §8): Nouras, projects, chats and spaces, each kind under its name. The kinds and
// the things inside one are put in another order by dragging (pin-drag.js, loaded after the page). What is pinned is a mark of the thing itself; the order is the setting `sidebarPins`, which goes to the cloud with
// the others. A thing that is let go of is back in its own list, where the order of that list puts it.
//
// Each kind says itself what is pinned and how its row looks (`registerPins`), and leaves the pinned ones out of its own list; `drawPins` is called whenever a list was drawn.

import { SERVICES, getService } from '../../runtime/services.js';
import { i18n } from '../../../data/i18n/index.js';
import { normalizePins, orderPins } from '../../../shared/pins/pin-order.js';

const FOLD_KEY = 'noureon.pins.open.v1';
const kinds = new Map();
let drag = null;

/** `items()`: the pinned things of a kind in the order of their own list, each with an `id`; `row(item)` makes the row of one. */
export function registerPins(kind, { items, row }) { kinds.set(kind, { items, row }); }

const settings = () => getService(SERVICES.settingsAccess);
let language = () => 'zh-TW';
const text = (key) => i18n[language()]?.[key] || '';
const keep = (value) => { const access = settings(); access?.update?.({ sidebarPins: normalizePins(value) }); void access?.save?.(); };
const kept = (document) => { try { return document.defaultView?.localStorage || null; } catch { return null; } };

function sectionOf(document) {
  const found = document.getElementById('pins-section');
  if (found) return found;
  const before = document.querySelector('.sidebar-section[data-section="astras"]');
  if (!before) return null;
  const section = document.createElement('div');
  section.id = 'pins-section';
  section.className = 'sidebar-section';
  section.dataset.section = 'pins';
  const store = kept(document);
  let open = true;
  try { open = store?.getItem(FOLD_KEY) !== '0'; } catch { /* the fold is only a convenience */ }
  section.dataset.open = String(open);
  const header = document.createElement('header');
  header.className = 'sidebar-section-header';
  const title = document.createElement('div');
  title.className = 'title-group';
  title.append(document.createElement('span'));
  const arrow = before.querySelector('.section-toggle-arrow')?.cloneNode(true);
  if (arrow) title.append(arrow);
  header.append(title);
  header.addEventListener('click', (event) => {
    // (The page folds every section by a listener of its own: this one is made later and folds itself.)
    event.stopImmediatePropagation();
    section.dataset.open = String(section.dataset.open !== 'true');
    try { store?.setItem(FOLD_KEY, section.dataset.open === 'true' ? '1' : '0'); } catch { /* as above */ }
  });
  const content = document.createElement('div');
  content.className = 'sidebar-section-content';
  const list = document.createElement('div');
  list.id = 'pins-list';
  content.append(list);
  section.append(header, content);
  before.before(section);
  return section;
}

/** Draws the place again. `getLanguage` once, by the page. */
export function drawPins(document, { getLanguage = null } = {}) {
  if (getLanguage) language = getLanguage;
  // (While something is held in the hand the list stands still; it is drawn when it is put down.)
  if (!document?.querySelector || drag?.holding) return;
  const order = normalizePins(settings()?.getConfig?.()?.sidebarPins);
  const groups = order.kinds.map((kind) => ({ kind, items: orderPins(kinds.get(kind)?.items() || [], order.order[kind]) })).filter(({ items }) => items.length);
  if (!groups.length) { document.getElementById('pins-section')?.remove(); return; }
  const section = sectionOf(document);
  if (!section) return;
  section.querySelector('.title-group > span').textContent = text('pinsTitle');
  const list = section.querySelector('#pins-list');
  list.replaceChildren(...groups.map(({ kind, items }) => {
    const group = document.createElement('div');
    group.className = 'pins-group';
    group.dataset.kind = kind;
    const name = document.createElement('div');
    name.className = 'pins-kind';
    name.textContent = text(`pins_${kind}`);
    const rows = document.createElement('div');
    rows.className = 'pins-rows';
    for (const item of items) {
      const holder = document.createElement('div');
      holder.className = 'pins-item';
      holder.dataset.id = item.id;
      holder.append(kinds.get(kind).row(item));
      rows.append(holder);
    }
    group.append(name, rows);
    return group;
  }));
  if (drag) { drag.watch?.(section); return; }
  drag = { holding: false };
  void import('./pin-drag.js').then(({ startPinDrag }) => {
    drag = startPinDrag({
      document,
      keep: (next) => { keep(next); drawPins(document); },
      /** The order as it stands on the page. */
      read: () => {
        const groupsNow = [...document.querySelectorAll('.pins-group')];
        const before = normalizePins(settings()?.getConfig?.()?.sidebarPins);
        const shown = groupsNow.map((group) => group.dataset.kind);
        return { kinds: [...shown, ...before.kinds.filter((kind) => !shown.includes(kind))], order: { ...before.order, ...Object.fromEntries(groupsNow.map((group) => [group.dataset.kind, [...group.querySelectorAll('.pins-item')].map((item) => item.dataset.id)])) } };
      }
    });
  }).catch((error) => { drag = null; console.warn('What is pinned cannot be put in another order now.', error); });
}

// ----- a Noura: its menus say that it is to be pinned (or not any more), and the page, which keeps the Nouras, does it
const PIN_NOURA = 'noureon:pin-noura';
export const askPinNoura = (document, id) => document.dispatchEvent(new document.defaultView.CustomEvent(PIN_NOURA, { detail: { id } }));
/** The first entry of the menu of a Noura on a computer. */
export function pinNouraItem(document, words, noura, onDone) {
  const button = document.createElement('button');
  button.className = 'w-full text-left px-4 py-2 hover:bg-[var(--hover-bg)] text-sm';
  button.textContent = words?.[noura?.pinned ? 'unpin' : 'pin'] || '';
  button.addEventListener('click', () => { onDone(); if (noura) askPinNoura(document, noura.id); });
  return button;
}
/** `getAstras`, `saveAppData`, `render`: of the page. */
export function keepPinnedNouras({ document, getAstras, saveAppData, render }) {
  document?.addEventListener?.(PIN_NOURA, (event) => {
    const noura = getAstras().find((one) => one.id === event.detail?.id);
    if (!noura) return;
    if (noura.pinned) delete noura.pinned; else noura.pinned = true;
    render();
    void saveAppData();
  });
}
