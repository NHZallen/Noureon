// "Your computers" of the "Browser agent" tab: those the person connected with the browser extension, each with when it was last used and a button that cuts it off, from any device (server/computers/store.js).
// The words are those of the side panel (ui/side-panel/panel-texts.js). Nothing is shown while there is none.
import { panelText } from '../side-panel/panel-texts.js';

const SCREEN = '<rect x="3" y="4.5" width="18" height="12" rx="2"></rect><path d="M9 20h6M12 16.5V20"></path>';
const NOW_MS = 15 * 60 * 1000;

/** `make`: the makers of the tab ({ el, row, body, mark, secTitle, twice, when }). `onCut(device)`: cut off, and the tab is to be drawn again. */
export function computersBlock({ make, computers, language, onCut, now = Date.now }) {
  const { el, row, body, mark, secTitle, twice, when } = make;
  const text = (key, values) => panelText(language, key, values);
  const section = el('section', 'ba-sec');
  const card = el('div', 'ba-card');
  for (const { device, name, lastUsedAt } of computers) {
    const used = now() - Date.parse(lastUsedAt) < NOW_MS ? text('usedNow') : text('usedAt', { time: when(lastUsedAt) });
    const button = el('button', 'ba-btn');
    button.type = 'button';
    twice(button, text('disconnect'), text('cutOffSure'), `computer ${device}`, () => onCut(device));
    card.append(row(mark(SCREEN), body(name || 'Chrome', used), button));
  }
  section.append(secTitle(text('yourComputers')), card);
  return section;
}
