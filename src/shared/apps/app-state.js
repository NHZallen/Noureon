// What a person has set in the interactive panels of a message, kept with the message (`metadata.uiState`, docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §7):
// `{ v: 1, at, panels: [{ code, kept, words, failed, at }] }`. `code` is the mark of the program (a changed program begins anew), `kept` what its room gave (room-prelude.js), `words` what
// the panel said then: the model reads those, and so does everything that cannot open a panel. `failed`: it did not
// work and asking the model again did not help.

const WORDS_CHARS = 4000;
/** More than this is not worth carrying about (a picture drawn square by square with all its steps back). */
const KEPT_CHARS = 60_000;

/** The mark of a program. Spaces and the dashes that markdown writes in another way do not count. */
export function codeMark(code = '') {
  let hash = 2166136261;
  for (const letter of String(code).replace(/[\s~\u2013]+/g, '')) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
  return (hash >>> 0).toString(36);
}

const panelsOf = (state) => (state?.v === 1 && Array.isArray(state.panels) ? state.panels.filter((one) => one && typeof one === 'object') : []);

/** What is kept of the panel with this program: `{ kept, words, failed, at }`, or null. */
export const panelState = (state, code) => panelsOf(state).find((one) => one.code === codeMark(code)) || null;

/** The state of a message with one panel changed. `codes`: the programs the message has now; what is kept of any other one goes. */
export function withPanelState(state, { code, kept, words = '', failed = false, codes = [code] }, at = Date.now()) {
  const mark = codeMark(code);
  const there = new Set(codes.map(codeMark));
  const fits = kept && JSON.stringify(kept).length <= KEPT_CHARS;
  const others = panelsOf(state).filter((one) => one.code !== mark && there.has(one.code));
  return { v: 1, at, panels: [...others, { code: mark, ...(fits ? { kept } : {}), words: String(words).slice(0, WORDS_CHARS), ...(failed ? { failed: true } : {}), at }] };
}

/** When something was last set in a conversation: of two copies that are alike in all else, the later one is right. */
export const panelsChangedAt = (conversation) => Math.max(0, ...(conversation?.messages || []).map((message) => Number(message?.metadata?.uiState?.at) || 0));
