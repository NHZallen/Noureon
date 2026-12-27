// The lists things are chosen from on the screens of the scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §13), after the recording Allen gave: a list at its button with a check at
// what is chosen (the time, the model, the depth), on a phone a sheet from below for a long one; and the menu of the page that filters and sorts, whose two entries open a second list beside them.

import { analyseFields, rankEntries } from '../model-picker/model-search.js';
import { leaving } from '../motion/leave-ghost.js';
import { ICONS, make } from '../projects/project-parts.js';
import { createBottomSheet } from '../sheet/bottom-sheet.js';

const GAP = 6;
const EDGE = 8;
const TALLEST = 320;

/** Lays a list at its button: under it when there is room, else above it; `beside`: at its side. */
function place(win, list, anchor, { beside = false } = {}) {
  const at = anchor.getBoundingClientRect();
  const viewWidth = win.innerWidth || 800;
  const viewHeight = win.innerHeight || 600;
  const width = list.offsetWidth || 220;
  if (beside) {
    const right = at.right + GAP + width <= viewWidth - EDGE;
    list.style.left = `${Math.round(right ? at.right + GAP + 4 : Math.max(EDGE, at.left - width - GAP - 4))}px`;
    list.style.top = `${Math.round(Math.max(EDGE, Math.min(at.top - 5, viewHeight - (list.offsetHeight || 160) - EDGE)))}px`;
    list.style.transformOrigin = `${right ? 'left' : 'right'} top`;
    return;
  }
  const under = viewHeight - at.bottom - GAP - EDGE;
  const over = at.top - GAP - EDGE;
  const down = under >= Math.min(TALLEST, list.scrollHeight || 200) || under >= over;
  list.style.maxHeight = `${Math.round(Math.min(TALLEST, down ? under : over))}px`;
  const height = list.offsetHeight || 200;
  list.style.left = `${Math.round(Math.max(EDGE, Math.min(at.right - width, viewWidth - width - EDGE)))}px`;
  list.style.top = `${Math.round(down ? at.bottom + GAP : at.top - GAP - height)}px`;
  list.style.transformOrigin = `right ${down ? 'top' : 'bottom'}`;
}

const optionOf = (document, { value, label, note = '' }, chosen) => {
  const option = make(document, 'div', `sch-option${chosen ? ' is-on' : ''}`);
  option.setAttribute('role', 'option');
  option.setAttribute('aria-selected', String(chosen));
  option.dataset.value = value;
  option.append(make(document, 'span', 'sch-option-label', label));
  if (note) option.append(make(document, 'span', 'sch-option-note', note));
  if (chosen) option.insertAdjacentHTML('beforeend', ICONS.check(16));
  return option;
};

/**
 * Opens a list of choices. `groups`: [{ label, items: [{ value, label, note, find }] }] (a group without a label has none; `note`: a word at the right that tells two of one name apart); `current`: the value that holds; `onPick(value)`. `phone`: as a sheet from below with `title`.
 * `typed`: a field stays in use while the list is there (it keeps the focus and gives the list its keys with `onKey`). `search`: { label, none }: a field at the top that looks through the list as the one of
 * the model picker does (`find` of an item: what can be found of it, model-search.js); `none` is said when nothing fits. Returns { close, onKey(event), show(value) }.
 */
export function openChoices({ document, root, anchor, title = '', groups, current = '', phone = false, typed = false, search = null, onPick, onClose = () => {} }) {
  const win = document.defaultView;
  const list = make(document, 'div', phone ? 'sch-options is-sheet' : 'pj-menu sch-options');
  // (With a search the rows are a list of their own under its field.)
  const rows = search ? make(document, 'div', 'sch-options-rows') : list;
  rows.setAttribute('role', 'listbox');
  if (title) rows.setAttribute('aria-label', title);
  list.tabIndex = -1;
  let options = [];
  let active = -1;
  const fill = (shown) => {
    let first = true;
    rows.replaceChildren();
    for (const group of shown) {
      if (group.label) rows.append(make(document, 'div', 'sch-options-label', group.label));
      for (const item of group.items) {
        // (One that stands in two groups, among the last used too, is marked once.)
        const chosen = first && item.value === current;
        if (chosen) first = false;
        rows.append(optionOf(document, item, chosen));
      }
    }
    options = [...rows.querySelectorAll('.sch-option')];
    active = options.findIndex((option) => option.classList.contains('is-on'));
  };
  fill(groups);
  const mark = (index, scroll = true) => {
    options[active]?.classList.remove('is-active');
    active = index;
    options[active]?.classList.add('is-active');
    if (scroll) options[active]?.scrollIntoView?.({ block: 'nearest' });
  };
  let closed = false;
  let sheet = null;
  const gone = () => { if (closed) return false; closed = true; win.removeEventListener('pointerdown', onOutside, true); onClose(); return true; };
  const close = () => { if (sheet) { sheet.close(); return; } if (gone()) { leaving.menu(list); list.remove(); if (!typed) anchor?.focus?.({ preventScroll: true }); } };
  const pick = (option) => { if (!option) return; const { value } = option.dataset; close(); onPick(value); };
  const onOutside = (event) => { if (!list.contains(event.target) && !anchor?.contains?.(event.target)) close(); };
  const onKey = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[event.key];
    if (step) mark(Math.max(0, Math.min(options.length - 1, active + step)));
    else if (!inField && (event.key === 'Home' || event.key === 'End')) mark(event.key === 'Home' ? 0 : options.length - 1);
    else if (event.key === 'Enter' || (!inField && event.key === ' ')) pick(options[active]);
    else if (event.key === 'Escape' || event.key === 'Tab') close();
    else return false;
    if (event.key !== 'Tab') { event.preventDefault(); event.stopPropagation(); }
    return true;
  };
  list.addEventListener('click', (event) => pick(event.target.closest?.('.sch-option')));
  let field = null;
  if (search) {
    const box = make(document, 'label', 'sch-options-search');
    box.innerHTML = ICONS.search(16);
    field = make(document, 'input', 'sch-options-field');
    field.type = 'search';
    field.autocomplete = 'off';
    field.spellcheck = false;
    field.enterKeyHint = 'done';
    field.placeholder = search.label;
    field.setAttribute('aria-label', search.label);
    box.append(field);
    list.append(box, rows);
    // Every one once, though it stands in two groups; what fits best comes first.
    const all = [...new Map(groups.flatMap((group) => group.items).map((item) => [item.value, item])).values()];
    const fields = all.map((item) => analyseFields(item.find || [item.label, item.value, item.note || '']));
    field.addEventListener('input', () => {
      const words = field.value.trim();
      const found = words ? rankEntries(words, fields).map((index) => all[index]) : null;
      fill(found ? [{ items: found }] : groups);
      if (found && !found.length) rows.append(make(document, 'div', 'sch-options-none', search.none));
      if (found) { mark(0, false); rows.scrollTop = 0; } else options[active]?.scrollIntoView?.({ block: 'center' });
    });
    field.addEventListener('keydown', onKey);
  } else list.addEventListener('keydown', onKey);
  // While a field is written in, the keys that move in it are its own.
  const inField = typed || Boolean(field);
  if (phone) {
    const grip = make(document, 'div', 'pj-action-grip');
    const heading = make(document, 'div', 'pj-action-title', title);
    // (With a search it comes at its large height: the field is at the top then, and the keyboard leaves the rows under it to be seen.)
    sheet = createBottomSheet({ document, parts: [grip, heading, list], handles: [grip, heading], body: list, label: title, zIndex: 1300, initial: search ? 'large' : 'medium', onClose: gone });
    sheet.card.classList.add('pj-action-sheet');
    sheet.refit();
    options[active]?.scrollIntoView?.({ block: 'center' });
  } else {
    // (A press in the list does not take the field's focus.)
    if (typed) list.addEventListener('pointerdown', (event) => event.preventDefault());
    list.addEventListener('pointermove', (event) => { const at = options.indexOf(event.target.closest?.('.sch-option')); if (at >= 0 && at !== active) mark(at, false); });
    root.append(list);
    list.style.minWidth = `${Math.round(Math.max(anchor.offsetWidth || 0, 168))}px`;
    place(win, list, anchor);
    options[active]?.scrollIntoView?.({ block: 'center' });
    if (active >= 0) mark(active, false);
    win.addEventListener('pointerdown', onOutside, true);
    // (It keeps its height and its width while one searches: a list over its button would leave it.)
    if (field) { list.style.height = `${list.offsetHeight}px`; list.style.width = `${list.offsetWidth}px`; }
    if (!typed) (field || list).focus({ preventScroll: true });
  }
  return { close, onKey, show: (value) => { const at = options.findIndex((option) => option.dataset.value >= value); if (at >= 0) { mark(at, false); options[at].scrollIntoView?.({ block: 'center' }); } } };
}

/**
 * A menu whose entries open a list beside them. `parts`: [{ heading, label, items: [{ value, label }], current, onPick }] with a line between them. A mouse opens a list by resting on its entry, a press or the arrow to
 * the right does too. Returns { close }.
 */
export function openNestedMenu({ document, root, anchor, parts, onClose = () => {} }) {
  const win = document.defaultView;
  const menu = make(document, 'div', 'pj-menu sch-nested');
  menu.setAttribute('role', 'menu');
  let beside = null;
  let closed = false;
  const shut = () => { beside?.list.remove(); beside?.entry.removeAttribute('aria-expanded'); beside = null; };
  const close = () => {
    if (closed) return;
    closed = true;
    win.removeEventListener('pointerdown', onOutside, true);
    win.removeEventListener('keydown', onKey, true);
    if (beside) leaving.menu(beside.list);
    leaving.menu(menu);
    shut();
    menu.remove();
    onClose();
  };
  const open = (part, entry, { focus = false } = {}) => {
    if (beside?.entry !== entry) {
      shut();
      const list = make(document, 'div', 'pj-menu sch-nested');
      list.setAttribute('role', 'menu');
      list.setAttribute('aria-label', part.label);
      for (const item of part.items) {
        const choice = make(document, 'button', 'pj-menu-item');
        choice.type = 'button';
        choice.setAttribute('role', 'menuitemradio');
        choice.setAttribute('aria-checked', String(item.value === part.current));
        choice.append(make(document, 'span', 'pj-menu-label', item.label));
        if (item.value === part.current) choice.insertAdjacentHTML('beforeend', ICONS.check(18));
        choice.addEventListener('click', () => { close(); part.onPick(item.value); });
        list.append(choice);
      }
      root.append(list);
      entry.setAttribute('aria-expanded', 'true');
      place(win, list, entry, { beside: true });
      beside = { list, entry };
    }
    if (focus) (beside.list.querySelector('[aria-checked="true"]') || beside.list.querySelector('button'))?.focus();
  };
  const entries = [];
  for (const part of parts) {
    if (entries.length) menu.append(make(document, 'div', 'sch-nested-line'));
    if (part.heading) menu.append(make(document, 'div', 'sch-options-label', part.heading));
    const entry = make(document, 'button', 'pj-menu-item');
    entry.type = 'button';
    entry.setAttribute('role', 'menuitem');
    entry.setAttribute('aria-haspopup', 'menu');
    entry.append(make(document, 'span', 'pj-menu-label', part.label));
    entry.insertAdjacentHTML('beforeend', ICONS.chevron(16));
    entry.addEventListener('pointerenter', (event) => { if (event.pointerType === 'mouse') open(part, entry); });
    entry.addEventListener('click', (event) => open(part, entry, { focus: event.detail === 0 }));
    entries.push({ part, entry });
    menu.append(entry);
  }
  const onOutside = (event) => { if (!menu.contains(event.target) && !beside?.list.contains(event.target) && !anchor.contains(event.target)) { event.stopPropagation(); close(); } };
  const onKey = (event) => {
    const inside = beside?.list.contains(document.activeElement);
    const row = inside ? [...beside.list.querySelectorAll('button')] : entries.map(({ entry }) => entry);
    const at = row.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') row[(at + (event.key === 'ArrowDown' ? 1 : row.length - 1) + (at < 0 ? 1 : 0)) % row.length]?.focus();
    else if (event.key === 'ArrowRight' && !inside && at >= 0) open(entries[at].part, entries[at].entry, { focus: true });
    else if (event.key === 'ArrowLeft' && inside) { const { entry } = beside; shut(); entry.focus(); }
    else if (event.key === 'Escape') { close(); anchor.focus?.({ preventScroll: true }); }
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  root.append(menu);
  place(win, menu, anchor);
  win.addEventListener('pointerdown', onOutside, true);
  win.addEventListener('keydown', onKey, true);
  entries[0]?.entry.focus({ preventScroll: true });
  return { close };
}

/** A time of day as it was typed ("8:37", "0837", "下午3:30", "3 pm") as 'HH:MM', or '' when it is none. */
export function readTime(text) {
  const words = String(text || '').normalize('NFKC').toLowerCase();
  const [, hours, minutes] = /^\D*(\d{1,2})(\d{2})\D*$/.exec(words) || /(\d{1,2})(?:\s*[:.h時点點]\s*(\d{1,2}))?/.exec(words) || [];
  if (hours === undefined) return '';
  const late = /下午|晚上|傍晚|中午|p\.?\s?m/.test(words);
  const early = /上午|早上|凌晨|清晨|a\.?\s?m/.test(words);
  const hour = Number(hours) + (late && Number(hours) < 12 ? 12 : 0) - (early && Number(hours) === 12 ? 12 : 0);
  return hour < 24 && Number(minutes || 0) < 60 ? `${String(hour).padStart(2, '0')}:${String(Number(minutes || 0)).padStart(2, '0')}` : '';
}
