// The interactive panels of a conversation as the model gets them again (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §7). The newest one travels whole, because "make it
// three people" builds on it; of an older one only what it said. What the newest shows at this moment goes after the message of the person, not into the history: so the history stays
// the same from one message to the next and the provider's cache of it stays good.

import { findApps, withoutApps } from './app-blocks.js';
import { panelState } from './app-state.js';

const OLD_CHARS = 600;
const NOW_CHARS = 2400;
const OUTLINE_CHARS = 300;

const isAnswer = (message) => message?.role === 'model' || message?.role === 'assistant';
const partsOf = (message) => (Array.isArray(message?.parts) ? message.parts : []);
const cut = (text, chars) => (text.length > chars ? `${text.slice(0, chars)}…` : text);

/** The words a program shows whatever is set in it: enough to know which panel it was. For one whose words were never kept. */
export function appOutline(code = '') {
  const words = [];
  for (const [, inside, , given] of String(code).matchAll(/<(?:Title|Heading|Text|Button|Tile)\b[^>]*>([^<{]+)|\b(?:label|title|note|placeholder)=(["'])(.*?)\2/g)) {
    const text = (inside ?? given ?? '').replace(/\s+/g, ' ').trim();
    if (text && !words.includes(text)) words.push(text);
  }
  return cut(words.join(' · '), OUTLINE_CHARS);
}

/** An answer for everything that reads or searches its words: what its panels say in the place of their programs. `state`: the `uiState` of its message. */
export const answerWords = (text, state) => (typeof text === 'string' && /^ {0,3}[`~]{3,}[ \t]*ui|^\s*<(?:Card|Columns|Stack)\b/im.test(text)
  ? withoutApps(text, (code) => panelState(state, code)?.words || appOutline(code)) : text);

const lineOf = (code, state) => {
  const words = (panelState(state, code)?.words || '').replace(/\s*\n\s*/g, ' · ').trim() || appOutline(code);
  return `[An interactive panel was here${words ? `. What it showed: ${cut(words, OLD_CHARS)}` : ''}]`;
};

/** The history with every panel but the newest as one line. Stored messages are never changed. */
export function compactAppsForApi(history = []) {
  if (!Array.isArray(history)) return history;
  const last = history.findLastIndex((message) => isAnswer(message) && partsOf(message).some((part) => findApps(part?.text).length));
  if (last < 0) return history;
  return history.map((message, index) => {
    if (!isAnswer(message)) return message;
    let changed = false;
    const lastPart = index === last ? partsOf(message).findLastIndex((part) => findApps(part?.text).length) : -1;
    const parts = partsOf(message).map((part, at) => {
      const apps = findApps(part?.text);
      if (!apps.length || (at === lastPart && apps.length === 1)) return part;
      changed = true;
      let left = apps.length;
      return { ...part, text: withoutApps(part.text, (code) => { left -= 1; return at === lastPart && !left ? `\`\`\`ui\n${code.replace(/\n$/, '')}\n\`\`\`` : lineOf(code, message.metadata?.uiState); }) };
    });
    return changed ? { ...message, parts } : message;
  });
}

/** What the newest panel shows now, for the model alone: '' when the person has set nothing in it. */
export function panelNote(history = []) {
  const message = (Array.isArray(history) ? history : []).findLast((one) => isAnswer(one) && partsOf(one).some((part) => findApps(part?.text).length));
  const code = message && partsOf(message).flatMap((part) => findApps(part?.text)).at(-1)?.code;
  const words = code ? panelState(message.metadata?.uiState, code)?.words : '';
  return words ? `[What the interactive panel shows now, after what the person has set in it. The app adds this, the person did not write it. When you write the panel again, begin from these values.]\n${cut(words, NOW_CHARS)}` : '';
}
