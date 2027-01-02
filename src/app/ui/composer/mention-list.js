// The list over the message box that "@" and "/" open (runtime/cli/cli-mentions.js, runtime/skill/skill-mode.js), as the reference app has it (Allen's recording, 2026-12-26): a line that says what
// can be searched for, then rows of a picture, a name and, at the right, what kind of thing it is. It narrows as more is typed; choosing takes the sign and what followed it out of the text.
// Loaded with the first sign that is typed.

import { seenTop } from '../motion/phone-slide.js';
import { html, raw } from '../dom/safe-html.js';

/** The list is no taller than this; on a phone half a row shows that there is more. */
const TALL = 352;
const TALL_ON_PHONE = 270;
const LEAST = 96;

/** In the side panel of the extension (ui/side-panel/list-pages.js) the list is a page with a title and a cross, in groups by kind, and has more rows: { title(mark), closing() → { icon, label }, rows(mark, query) }. */
export const listExtras = { title: null, closing: null, rows: null };

/**
 * A row with `on` carries a tick. `sign`: what opens it, matched against the text before the caret (its second group is what was typed after the sign); `mark`: the sign itself. `find(query)` gives { rows: [{ key, icon, name, kind, choose }], none: {
 * text, link: { icon, text, open } } } (`icon`: markup of ours), or null where there is no list. `header()`: the line at the top.
 */
export function createMentionList({ document, messageInput, id, sign, mark, header, find }) {
  const win = document.defaultView;
  let menu = null;
  // What is shown: { mention, rows, active, link }.
  let state = null;

  const close = () => {
    if (menu) menu.hidden = true;
    state = null;
  };

  /** Where in the box the sign is: { node, start, end, query }, or null. */
  const atCaret = () => {
    // (Where the caret is, is only asked for when there is a sign: the browser lays the page out to answer, at every letter.)
    if (!(messageInput.textContent || '').includes(mark)) return null;
    const selection = document.getSelection?.();
    if (!selection?.rangeCount || !selection.isCollapsed) return null;
    const { startContainer: node, startOffset: offset } = selection.getRangeAt(0);
    if (node?.nodeType !== 3 || !messageInput.contains(node)) return null;
    const found = sign.exec(node.data.slice(0, offset));
    return found ? { node, start: offset - found[2].length - 1, end: offset, query: found[2] } : null;
  };

  const markActive = () => {
    menu?.querySelectorAll('[data-mention]').forEach((item, index) => {
      const active = index === state?.active;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-selected', String(active));
      // Only the list is scrolled to the row (scrollIntoView would scroll the page too, and on a phone with the keyboard up the page then jumps).
      const list = item.parentElement;
      if (!active || !list) return;
      if (index === 0) list.scrollTop = 0;
      else if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
      else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
    });
  };

  /** Takes the sign and what followed it out of the text, and does what the row is for. */
  const choose = (row) => {
    const mention = state?.mention;
    close();
    if (!row || !mention) return;
    try {
      const range = document.createRange();
      range.setStart(mention.node, mention.start);
      range.setEnd(mention.node, mention.end);
      range.deleteContents();
      const selection = document.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    } catch { /* the text was changed under the list: what was chosen is still chosen */ }
    row.choose();
    messageInput.dispatchEvent(new win.Event('input', { bubbles: true }));
    if (!row.leaves) messageInput.focus?.();
  };

  const ensure = () => {
    if (menu) return menu;
    const host = messageInput.closest('.input-wrapper')?.parentElement;
    if (!host) return null;
    host.classList.add('cli-menu-host');
    menu = document.createElement('div');
    menu.className = 'cli-menu';
    menu.id = id;
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;
    // The box keeps its caret while the list is clicked.
    menu.addEventListener('mousedown', (event) => event.preventDefault());
    const rowOf = (event) => state?.rows.findIndex((row) => row.key === event.target.closest?.('[data-mention]')?.dataset.mention) ?? -1;
    menu.addEventListener('click', (event) => {
      // (What a press opens is not closed by the same press: further up it is one beside every panel that is open.)
      event.stopPropagation();
      const index = rowOf(event);
      if (index >= 0) choose(state.rows[index]);
      else if (event.target.closest?.('[data-mention-close]')) close();
      else if (event.target.closest?.('[data-mention-link]')) {
        const { link } = state || {};
        close();
        link?.open();
      }
    });
    menu.addEventListener('mousemove', (event) => {
      const index = rowOf(event);
      if (index < 0 || index === state.active) return;
      state.active = index;
      markActive();
    });
    host.append(menu);
    return menu;
  };

  // The list is no taller than the room that is seen above the box: the keyboard and the bars of the browser take part of the screen, and a list sized by the whole screen would reach under them
  // (its first rows cut off).
  const fit = () => {
    const wrapper = messageInput.closest('.input-wrapper');
    if (!menu || menu.hidden || !wrapper?.getBoundingClientRect) return;
    // From the top of what is seen, however the phone tells it (ui/motion/phone-slide.js), to where the box comes to rest: an iPhone lays it over the keyboard at once and moves it there by `translate`
    // (keyboard-lift.js). Sized by where it was seen on the way, the list stood out of the screen once the box was up (Allen's picture, 2026-12-26).
    const moving = wrapper.closest?.('#input-bar-container');
    const onItsWay = moving ? Number.parseFloat(win.getComputedStyle(moving).translate?.split(' ')[1]) || 0 : 0;
    const room = wrapper.getBoundingClientRect().top - onItsWay - seenTop(win) - 16;
    const most = win.matchMedia?.('(max-width: 768px)')?.matches ? TALL_ON_PHONE : TALL;
    menu.style.maxHeight = room > 0 ? `${Math.max(LEAST, Math.min(room, most))}px` : '';
  };
  win.visualViewport?.addEventListener?.('resize', fit);
  win.visualViewport?.addEventListener?.('scroll', fit);
  document.addEventListener('noureon:box-moved', fit);

  const show = (mention) => {
    let found = find(mention.query);
    const more = listExtras.rows?.(mark, mention.query) || [];
    if (more.length) found = { rows: [...more, ...(found?.rows || [])] };
    if (!found) {
      close();
      return;
    }
    const element = ensure();
    if (!element) return;
    // (Drawn again for the same words, as when more has arrived: the row that was marked stays marked.)
    const marked = state?.mention.query === mention.query ? state.rows[state.active]?.key : null;
    const { rows, none } = found;
    state = { mention, rows, active: Math.max(0, rows.findIndex((row) => row.key === marked)), link: none?.link };
    const grouped = (row, at) => (listExtras.title && row.kind !== rows[at - 1]?.kind ? html`<div class="cli-menu-group">${row.kind}</div>` : '');
    const lines = rows.map((row, at) => html`${grouped(row, at)}<button type="button" class="cli-menu-item" role="option" data-mention="${row.key}"><span class="cli-menu-icon">${raw(row.icon)}</span><span class="cli-menu-name">${row.name}${row.on ? html`<span class="cli-menu-on">✓</span>` : ''}${listExtras.title && row.note ? html`<span class="cli-menu-note">${row.note}</span>` : ''}</span><span class="cli-menu-kind">${row.kind}</span></button>`);
    const empty = none ? html`<div class="cli-menu-empty">${none.text}</div>${none.link ? html`<button type="button" class="cli-menu-store" data-mention-link>${raw(none.link.icon)}<span>${none.link.text}</span></button>` : ''}` : '';
    const closing = listExtras.closing?.();
    const head = closing ? html`<div class="pn-hd"><button type="button" class="pn-ib" data-mention-close aria-label="${closing.label}"><span class="pn-icon">${raw(closing.icon)}</span></button><div class="pn-t">${listExtras.title(mark)}</div><span></span></div>` : '';
    element.innerHTML = String(html`${head}<div class="cli-menu-list">${mention.query ? '' : html`<div class="cli-menu-header">${header()}</div>`}${lines}${empty}</div>`);
    element.hidden = false;
    // Above the box (and above what is attached to it), as wide as it.
    const wrapper = messageInput.closest('.input-wrapper');
    const host = element.parentElement;
    if (wrapper && host) element.style.bottom = `${Math.max(0, host.clientHeight - wrapper.offsetTop) + 8}px`;
    fit();
    markActive();
  };

  const evaluate = () => {
    const mention = atCaret();
    if (mention) show(mention);
    else if (state) close();
  };

  // The keys of the list come before the box's own (Enter would send the message).
  const onKeyDown = (event) => {
    if (!state || !menu || menu.hidden || !messageInput.contains(event.target)) return;
    const { rows } = state;
    const steps = { ArrowDown: 1, ArrowUp: rows.length - 1 }[event.key];
    const takes = (event.key === 'Enter' || event.key === 'Tab') && !event.isComposing;
    if (event.key !== 'Escape' && !(rows.length && (steps !== undefined || takes))) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') close();
    else if (takes) choose(rows[state.active]);
    else {
      state.active = (state.active + steps) % rows.length;
      markActive();
    }
  };
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('noureon:list-changed', () => { if (state) evaluate(); });
  messageInput.addEventListener('input', evaluate);
  messageInput.addEventListener('keyup', (event) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) evaluate();
  });
  messageInput.addEventListener('click', evaluate);
  let closing = 0;
  messageInput.addEventListener('blur', () => { closing = win.setTimeout(close, 120); });
  // Typed in again after the keyboard was put away, with the sign still before the caret: the list comes back (Allen's recording, 2026-12-26). The click alone did not do: on an iPhone the field is
  // sent away as it gets the focus (keyboard-lift.js), and the caret is told a moment after the focus.
  messageInput.addEventListener('focus', () => {
    win.clearTimeout(closing);
    win.setTimeout(evaluate, 0);
  });
  document.addEventListener('selectionchange', () => { if (!state && document.activeElement === messageInput) evaluate(); });

  return { evaluate, close, isOpen: () => Boolean(state) };
}
