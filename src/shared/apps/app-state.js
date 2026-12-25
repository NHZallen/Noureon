// What a person has set in the interactive panels of a message, kept with the message (`metadata.uiState`, docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §7):
// `{ v: 1, at, panels: [{ code, kept, words, failed, at }] }`. `code` is the mark of the program (a changed program begins anew), `kept` what its room gave (room-prelude.js), `words` what
// the panel said then: the model reads those, and so does everything that cannot open a panel. `failed`: it did not
// work and asking the model again did not help. Beside them `pictures: [{ find, looked, link, width, height, page, title }]`: what was found on the web for the words a program gave (`find`), so that it
// is the same picture on every device and in a shared conversation, and is never looked for twice; one without a `link` was looked for and not found. `looked`: found since pictures are
// looked at before they are shown (20.4.1).

import { isSign, wantsSign } from './picture-choice.js';

const WORDS_CHARS = 4000;
/** More than this is not worth carrying about (a picture drawn square by square with all its steps back). */
const KEPT_CHARS = 60_000;
/** So many pictures one answer may look for (fewer where each search costs something: start-panels.js). */
export const MAX_PICTURES = 12;
const FIND_CHARS = 160;

/** The mark of a program. Spaces and the dashes that markdown writes in another way do not count. */
export function codeMark(code = '') {
  let hash = 2166136261;
  for (const letter of String(code).replace(/[\s~\u2013]+/g, '')) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

const panelsOf = (state) => (state?.v === 1 && Array.isArray(state.panels) ? state.panels.filter((one) => one && typeof one === 'object') : []);

/** The address our server's link to a picture stands for (server/pictures.js). */
const addressIn = (link) => { try { return atob(String(link).split('/').pop().replace(/-/g, '+').replace(/_/g, '/')); } catch { return ''; } };
/** Kept before pictures were looked at, and nothing or the sign of a site: worth looking for once more. */
const isOld = ({ looked, link, find }) => !looked && (!link || (isSign(addressIn(link)) && !wantsSign(find)));
/** One picture for several things (the sign of a site, as it was until 2026-12-25) is right for none of them: those count as never looked for, and so do the old ones. */
const picturesOf = (state) => {
  const all = state?.v === 1 && Array.isArray(state.pictures) ? state.pictures.filter((one) => one && typeof one.find === 'string') : [];
  return all.filter((one) => !isOld(one) && (!one.link || !all.some((other) => other !== one && other.link === one.link)));
};
/** The words of a search for a picture as they are compared. */
export const findMark = (find) => String(find ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, FIND_CHARS);
/** What was found for these words: an entry (without a `link`: nothing), or null when they were not looked for yet. */
export const pictureOf = (state, find) => picturesOf(state).find((one) => one.find === findMark(find)) || null;
/** All that is kept: [{ find, link, … }]. */
export const picturesKept = picturesOf;
/** The words the message has looked for. */
export const picturesLookedFor = (state) => picturesOf(state).map((one) => one.find);
/** The state of a message with what one search found (`picture`, or null). */
export function withPicture(state, find, picture, at = Date.now()) {
  const mark = findMark(find);
  const { link, width, height, page, title } = picture || {};
  const entry = { find: mark, looked: true, ...(link ? { link, width, height, page, ...(title ? { title } : {}) } : {}) };
  return { v: 1, at, panels: panelsOf(state), pictures: [...picturesOf(state).filter((one) => one.find !== mark), entry].slice(-MAX_PICTURES) };
}

/** What is kept of the panel with this program: `{ kept, words, failed, at }`, or null. */
export const panelState = (state, code) => panelsOf(state).find((one) => one.code === codeMark(code)) || null;

/** The state of a message with one panel changed. `codes`: the programs the message has now; what is kept of any other one goes. */
export function withPanelState(state, { code, kept, words = '', failed = false, codes = [code] }, at = Date.now()) {
  const mark = codeMark(code);
  const there = new Set(codes.map(codeMark));
  const fits = kept && JSON.stringify(kept).length <= KEPT_CHARS;
  const others = panelsOf(state).filter((one) => one.code !== mark && there.has(one.code));
  const pictures = picturesOf(state);
  return { v: 1, at, ...(pictures.length ? { pictures } : {}), panels: [...others, { code: mark, ...(fits ? { kept } : {}), words: String(words).slice(0, WORDS_CHARS), ...(failed ? { failed: true } : {}), at }] };
}

/** When something was last set in a conversation: of two copies that are alike in all else, the later one is right. */
export const panelsChangedAt = (conversation) => Math.max(0, ...(conversation?.messages || []).map((message) => Number(message?.metadata?.uiState?.at) || 0));
