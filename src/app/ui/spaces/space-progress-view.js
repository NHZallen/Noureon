// The bar of a space that is being made (space-progress.js says how far): in the card of the chat, and on the page that the row of the menu opens, where the step is in words under it (the card has the name
// and "being made" under its picture already, so there the words are not seen).

import { sandboxText } from '../../runtime/sandbox/sandbox-texts.js';
import { make } from '../projects/project-parts.js';
import { makingProgress } from './space-progress.js';

const EVERY_MS = 500;

export const makingWords = (language, entry) => sandboxText(language, entry?.stage === 'writing' ? (entry.edit ? 'spaceChanging' : 'spaceWriting') : entry?.stage === 'checking' ? 'spaceChecking' : 'spaceThinking');

/** `language()`. Returns { element, show(entry), stop() }: `show` again whenever the entry (space-events.js) says more; the bar creeps on by itself between. */
export function createMakingBar({ document, language, className = '' }) {
  const win = document.defaultView || globalThis;
  const element = make(document, 'div', `sp-progress ${className}`.trim());
  const track = make(document, 'div', 'sp-progress-track');
  const fill = make(document, 'i');
  const words = make(document, 'div', 'sp-progress-words');
  track.setAttribute('role', 'progressbar');
  words.setAttribute('role', 'status');
  track.append(fill);
  element.append(track, words);
  let shown = null;
  let at = 0;
  let timer = null;
  const tick = () => {
    if (!shown) return;
    at = Math.max(at, makingProgress(shown));
    fill.style.transform = `scaleX(${at.toFixed(3)})`;
    track.setAttribute('aria-valuenow', String(Math.round(at * 100)));
  };
  return {
    element,
    show(entry) {
      if (shown?.runId !== entry.runId) at = 0;
      shown = entry;
      const said = makingWords(language(), entry);
      if (words.textContent !== said) words.textContent = said;
      tick();
      timer ||= win.setInterval(tick, EVERY_MS);
    },
    stop() { win.clearInterval(timer); timer = null; shown = null; }
  };
}
