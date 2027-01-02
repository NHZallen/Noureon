// The add-on functions of the message box (search, council, deep research, browser, learning) as the "+" sheet of a phone and the "@" list read them: the buttons of the "+" menu are the truth, whether
// one can be used now (it is shown), whether it is on, and what it is called; pressing it does what the menu does.

const ADD_ONS = Object.freeze([
  ['web-search-popover-btn', 'webSearch'],
  ['model-council-menu-btn', 'modelCouncil'],
  ['research-mode-menu-btn', 'deepResearch'],
  ['browser-agent-menu-btn', 'browserAgent'],
  ['learning-mode-btn', 'learning']
]);

export const isOffered = (button) => Boolean(button) && button.style.display !== 'none';
export const labelOf = (button) => button?.querySelector('.composer-menu-label, .composer-menu-copy > span:first-child')?.textContent?.trim() || button?.textContent?.trim() || '';

// (In the side panel of the extension there is no council, and the browser is the person's own, always there.)
const NOT_IN_PANEL = new Set(['modelCouncil', 'browserAgent']);
const inPanel = (document) => document.documentElement?.dataset?.sidePanel !== undefined;

/** The ones that can be used now: [{ button, icon, label, on }] (`icon`: a name of composer-tool-icons.js). */
export const addOnsOf = (document) => ADD_ONS
  .map(([id, icon]) => ({ button: document.getElementById(id), icon }))
  .filter(({ button, icon }) => isOffered(button) && !(inPanel(document) && NOT_IN_PANEL.has(icon)))
  .map(({ button, icon }) => ({ button, icon, label: labelOf(button), on: button.classList.contains('is-active') }));
