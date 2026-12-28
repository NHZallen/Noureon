// The small parts the screens of the spaces share (docs/superpowers/specs/2026-12-27-spaces-design.md): the icon of a space, its round buttons, the marks that are not among those of the projects.

import { make } from '../projects/project-parts.js';

const svg = (inner, size = 20) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const SPACE_MARKS = Object.freeze({
  // (The sign of the spaces: a page with something of its own in it.)
  space: svg('<rect x="4" y="4" width="16" height="16" rx="4.5"></rect><path d="M4.4 9.5h15.2"></path><circle cx="12" cy="14.7" r="1.9"></circle>'),
  add: svg('<rect x="3" y="3" width="18" height="18" rx="4.5"></rect><path d="M12 8.2v7.6M8.2 12h7.6"></path>'),
  menu: svg('<path d="M4 8.5h16M4 15.5h16"></path>'),
  // (The chat beside a space on a computer: it comes from the left.)
  panel: svg('<rect x="3" y="3" width="18" height="18" rx="5"></rect><path d="M8.5 9v6"></path>'),
  chat: svg('<path d="M20.5 11.6a8 8 0 0 1-8.2 7.8 8.7 8.7 0 0 1-3.5-.7L4 20l1.3-3.7A7.5 7.5 0 0 1 4 11.6a8 8 0 0 1 8.2-7.8 8 8 0 0 1 8.3 7.8z"></path>'),
  dots: svg('<circle cx="5.5" cy="12" r="1.1"></circle><circle cx="12" cy="12" r="1.1"></circle><circle cx="18.5" cy="12" r="1.1"></circle>'),
  updown: svg('<circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="19" r="1"></circle>', 18),
  close: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"></path>'),
  share: svg('<path d="M12 15V3.5"></path><path d="M8 7l4-4 4 4"></path><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"></path>'),
  icon: svg('<path d="M4 7.5A3.5 3.5 0 0 1 7.5 4h9A3.5 3.5 0 0 1 20 7.5v6L13.5 20h-6A3.5 3.5 0 0 1 4 16.5z"></path><path d="M20 13.5h-3a3.5 3.5 0 0 0-3.5 3.5v3"></path>')
});

/** The icon of a space: its emoji, or the sign of the spaces. */
export function spaceIcon(document, icon, className = 'sp-icon') {
  const mark = make(document, 'span', className, icon || null);
  if (!icon) mark.innerHTML = SPACE_MARKS.space;
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

/** @param {Document} document @param {keyof typeof SPACE_MARKS} mark @param {string} label @param {(event: Event) => void} onClick @param {string} [className] */
export function spaceButton(document, mark, label, onClick, className = 'sp-round') {
  const button = make(document, 'button', className);
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = SPACE_MARKS[mark];
  button.addEventListener('click', onClick);
  return button;
}
