// The parts the screens of the scheduled tasks are made of (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md). The look is the one of the projects (ui/projects/project-parts.js, projects.css):
// what is here is only what those do not have. Every text of a person is put in with textContent.

import { leaving } from '../motion/leave-ghost.js';
import { ICONS, make } from '../projects/project-parts.js';

const svg = (inner, size = 18) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const MARKS = Object.freeze({
  play: svg('<circle cx="12" cy="12" r="9"></circle><path d="M10 8.5v7l5.5-3.5z"></path>'),
  pause: svg('<circle cx="12" cy="12" r="9"></circle><path d="M10 9v6"></path><path d="M14 9v6"></path>'),
  share: svg('<path d="M12 15V3"></path><path d="M8 7l4-4 4 4"></path><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"></path>'),
  // (The sign of the scheduled tasks everywhere: a calendar with a check. The entry of the left menu has the same one, templates/fragments/00-shell.fragment.js.)
  calendar: svg('<rect x="3.5" y="4.5" width="17" height="16.5" rx="3.5"></rect><path d="M8 2.5v4"></path><path d="M16 2.5v4"></path><path d="M8.6 13.3l2.4 2.4 4.6-5"></path>', 20),
  filter: svg('<path d="M4 7h16"></path><path d="M7 12h10"></path><path d="M10 17h4"></path>', 20),
  updown: svg('<path d="M8 9l4-4 4 4"></path><path d="M16 15l-4 4-4-4"></path>', 16),
  right: svg('<path d="M9 6l6 6-6 6"></path>', 16)
});

/** A round button of a head. @param {Document} document @param {string} icon @param {string} label @param {(event: Event) => void} onClick */
export function roundButton(document, icon, label, onClick) {
  const button = make(document, 'button', 'pj-round');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.innerHTML = ICONS[icon](20);
  button.addEventListener('click', onClick);
  return button;
}

/** The square of a task: its emoji, or the calendar. */
export function taskMark(document, emoji) {
  const mark = make(document, 'span', 'sch-mark', emoji || null);
  if (!emoji) mark.innerHTML = MARKS.calendar;
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

/**
 * A page over the page: the cross at the left, the title, and at the right what `right` is given (set again with `setRight`). `form`: a dialog of a computer, with the title at the left, the cross at the right and
 * its buttons in a row at the foot (`setFoot`). `onLeave` is asked when the person wants to go (the cross, Escape); it answers
 * whether it may. Returns { close, body, sheet, backdrop, setRight, setFoot }.
 */
export function openPanel({ document, root, title, closeLabel, className = '', form = false, onLeave = async () => true, onClose = () => {} }) {
  const win = document.defaultView;
  const backdrop = make(document, 'div', 'pj-backdrop sch-backdrop');
  const sheet = make(document, 'div', `pj-sheet sch-sheet${form ? ' is-form' : ''}${className ? ` ${className}` : ''}`);
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', title);
  const head = make(document, 'div', 'pj-sheet-head sch-head');
  const heading = make(document, 'div', 'pj-sheet-title', title);
  heading.setAttribute('role', 'heading');
  heading.setAttribute('aria-level', '2');
  const right = make(document, 'div', 'sch-head-right');
  const body = make(document, 'div', 'pj-sheet-body sch-body');
  const opener = document.activeElement;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    win.removeEventListener('keydown', onKey, true);
    leaving.page(backdrop);
    backdrop.remove();
    try { opener?.focus?.({ preventScroll: true }); } catch { /* the opener may be gone */ }
    onClose();
  };
  const leave = async () => { if (!closed && await onLeave()) close(); };
  const onKey = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || backdrop !== [...document.querySelectorAll('.pj-backdrop:not([data-ghost])')].at(-1) || document.querySelector('.pj-menu:not([data-ghost]), .bs-root')) return;
    event.stopPropagation();
    event.preventDefault();
    void leave();
  };
  const cross = roundButton(document, 'close', closeLabel, () => { void leave(); });
  head.append(...(form ? [heading, right, cross] : [cross, heading, right]));
  const foot = make(document, 'div', 'sch-foot');
  sheet.append(head, body, ...(form ? [foot] : []));
  backdrop.appendChild(sheet);
  root.appendChild(backdrop);
  // (On a computer the panel is a dialog: a click beside it is the way out too.)
  backdrop.addEventListener('click', (event) => { if (event.target === backdrop) void leave(); });
  win.addEventListener('keydown', onKey, true);
  return { close, leave, body, sheet, backdrop, setRight: (...nodes) => right.replaceChildren(...nodes), setFoot: (...nodes) => foot.replaceChildren(...nodes) };
}

/** A question in the middle: resolves true for the button that does it. */
export function askQuestion({ document, root, title, body, yes, no, danger = true }) {
  return new Promise((resolve) => {
    const win = document.defaultView;
    const backdrop = make(document, 'div', 'pj-backdrop is-dialog sch-question');
    const box = make(document, 'div', 'pj-sheet');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', title);
    const words = make(document, 'div', 'sch-question-words');
    words.append(make(document, 'div', 'sch-question-title', title), make(document, 'div', 'sch-question-body', body));
    const row = make(document, 'div', 'sch-question-row');
    const answer = (value) => {
      win.removeEventListener('keydown', onKey, true);
      leaving.dialog(backdrop);
      backdrop.remove();
      resolve(value);
    };
    const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); answer(false); } };
    const button = (label, className, value) => { const node = make(document, 'button', `pj-button ${className}`, label); node.type = 'button'; node.addEventListener('click', () => answer(value)); return node; };
    const stay = button(no, 'pj-secondary', false);
    row.append(stay, button(yes, `pj-secondary${danger ? ' is-danger' : ''}`, true));
    box.append(words, row);
    backdrop.appendChild(box);
    root.appendChild(backdrop);
    backdrop.addEventListener('click', (event) => { if (event.target === backdrop) answer(false); });
    win.addEventListener('keydown', onKey, true);
    stay.focus({ preventScroll: true });
  });
}
