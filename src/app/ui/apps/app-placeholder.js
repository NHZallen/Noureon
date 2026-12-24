// Where an app stands in an answer. The markdown leaves a place for each ```ui block here, with the waiting line charts and tables have; the apps themselves (app-host.js: the
// closed room, the blocks and their style, about 380 KB) are loaded when the first place is on the page or the model begins to write one.

import { withoutApps } from '../../../shared/apps/app-blocks.js';
import { getAppTexts } from './app-texts.js';

let host = null;
let loading = null;

/** Loads the apps and lets them fill the places of the page, now and later. */
export function loadApps({ getLanguage } = {}) {
  if (typeof document === 'undefined') return null;
  loading ||= Promise.all([import('./app-host.js'), import('./answer-apps.css').catch(() => {}), import('./answer-apps-figures.css').catch(() => {})]).then(([module]) => {
    host = module.createAppHost({ getLanguage });
    host.watch(document.body);
  }).catch(() => {
    loading = null; // no connection: the next place tries again, these say so
    for (const place of document.querySelectorAll('.answer-app:not([data-ready])')) place.textContent = getAppTexts(getLanguage?.()).failed;
  });
  return loading;
}

/** The line that waits, as the ones for a chart or a table (chat-streaming.css). */
export function createWaitingLine(document, label) {
  const [line, sign, text] = ['div', 'span', 'span'].map((tag) => document.createElement(tag));
  line.className = 'streaming-structured-pending streaming-app-pending';
  line.setAttribute('role', 'status');
  line.setAttribute('aria-live', 'polite');
  sign.className = 'streaming-structured-indicator';
  sign.setAttribute('aria-hidden', 'true');
  text.textContent = label;
  line.append(sign, text);
  return line;
}

/** Puts a place where each `ui` block of rendered markdown is. Returns whether there was one. */
export function applyAppPlaceholders({ document, root, language }) {
  const blocks = [...root.querySelectorAll('pre > code.language-ui')];
  for (const code of blocks) {
    const place = document.createElement('div');
    place.className = 'answer-app';
    place.dataset.code = encodeURIComponent(code.textContent || '');
    place.append(createWaitingLine(document, getAppTexts(language).making));
    code.parentElement.replaceWith(place);
  }
  return blocks.length > 0;
}

/** The text of an answer to copy: what each app says now, never its program. */
export const answerWithAppWords = (text) => withoutApps(text, (code) => host?.wordsFor(code) || '');
