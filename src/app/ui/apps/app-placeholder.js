// Where an app stands in an answer. The markdown leaves a place for each ```ui block here, with the waiting line; the apps themselves (app-host.js: the
// closed room, the blocks and their style, about 380 KB) are loaded when the first place is on the page or the model begins to write one.

import { withoutApps } from '../../../shared/apps/app-blocks.js';
import { createWaitingLine, tellStep } from '../waiting/waiting-line.js';
import { getAppTexts } from './app-texts.js';

let host = null;
let loading = null;
/** What there is so far of the apps that are being written, by their places. */
const writing = new WeakMap();

/** Loads the apps and lets them fill the places of the page, now and later. */
export function loadApps({ getLanguage } = {}) {
  if (typeof document === 'undefined') return null;
  loading ||= Promise.all([import('./app-host.js'), import('./answer-apps.css').catch(() => {}), import('./answer-apps-figures.css').catch(() => {}), import('./answer-apps-pictures.css').catch(() => {})]).then(([module]) => {
    host = module.createAppHost({ getLanguage });
    host.watch(document.body);
    for (const place of document.querySelectorAll('.answer-app[data-growing]')) host.grow(place, ...(writing.get(place) || ['']));
  }).catch(() => {
    loading = null; // no connection: the next place tries again, these say so
    for (const place of document.querySelectorAll('.answer-app:not([data-ready])')) place.textContent = getAppTexts(getLanguage?.()).failed;
  });
  return loading;
}

/** The place of an app the model is writing: it grows there as far as it is written (`growApp`). */
export function createGrowingApp(document, language) {
  const place = document.createElement('div');
  const texts = getAppTexts(language);
  place.className = 'answer-app';
  place.dataset.growing = '1';
  place.append(createWaitingLine(document, texts.making));
  tellStep(place.firstElementChild, texts.plan);
  return place;
}
export function growApp(place, code, follow) {
  writing.set(place, [code, follow]);
  host?.grow(place, code, follow);
}

/** Puts the apps into the new places of a part of the page at once, not a moment later: or the page is short for that moment and the chat loses its place. */
export const fillApps = (root) => host?.hydrate(root);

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
