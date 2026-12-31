// Several browser actions in one turn of the model (NOU-247, 2026-12-23): it says "open these three pages", or "fill these fields, then click the button", and they are done one after the other, in the order given.
// Each turn of the model costs about four seconds; OpenAI, Anthropic and Google give their models the same. A turn with one action is as it always was.
//
//   - When one action does not go through (an error, an answer of the person that is not a yes), the rest of the turn is not done: the model thought of it for a page that is not there.
//   - The numbers of the things on a page are those the model saw before the turn. Once the page is another one they are not used any more; and before each click the page is read again: what is clicked must still be
//     what the model saw (a "Next" that became "Pay now" is not clicked), and what the server asks the person about (browser-tripwire.js) is judged by the page as it is now.
//   - An action that leaves the page where it is, with another one on the same page to follow, answers with a word only; the page is shown after the last one, and whenever it is about to go.

export const MAX_TURN_ACTIONS = 10;
export const TURN_STOPPED = 'Not done: an earlier browser action of this turn did not go through, so the rest of the turn was not done. Read its answer, then decide again.';
export const TURN_TOO_LONG = `Not done: at most ${MAX_TURN_ACTIONS} browser actions fit in one turn. Read the answers above and go on in your next turn.`;
export const PAGE_GONE = 'Not done: an earlier action of this turn led to another page, so the numbers from before are not good any more. The page as it is now is in an answer above; use its numbers.';
export const THING_CHANGED = 'Not done: the thing with that number is not what it was before the earlier actions of this turn. Here is the page now, with new numbers.';

// What leaves the page of the actions before it in place (after the others it is gone, so it is shown before them).
const STAYS = new Set(['browser_click', 'browser_hover', 'browser_type', 'browser_press', 'browser_scroll', 'browser_wait', 'browser_snapshot', 'browser_upload', 'browser_download', 'browser_fill_login', 'browser_request_confirmation']);
const LEAVES = new Set(['browser_open', 'browser_back', 'browser_tabs']);

export function createBrowserTurn() {
  let turn = null;
  return {
    /** The browser calls (names, in order) of the turn that begins; `url` and `elements` (number -> thing) are the look the model has seen. */
    start(names, { url = '', elements = new Map() } = {}) {
      turn = names.length > 1 ? { names, at: 0, url, seen: elements, stopped: false, through: false, moved: false, hidden: false } : null;
    },
    /** A turn with more than one action is going on. */
    get on() { return Boolean(turn); },
    /** Nothing more of this turn is done (its calls get no row in the steps). */
    get over() { return Boolean(turn) && (turn.stopped || turn.at >= MAX_TURN_ACTIONS); },
    /** Before each call: '' when it may be done, else what the model is told. */
    next() {
      if (!turn) return '';
      if (turn.stopped) return TURN_STOPPED;
      if (turn.at >= MAX_TURN_ACTIONS) return TURN_TOO_LONG;
      turn.at += 1;
      turn.through = false;
      return '';
    },
    /** Which call of the turn this is, from 0. */
    get place() { return turn ? turn.at - 1 : -1; },
    /** The call went through (nothing else counts as that), and after it: a call that did not stops the turn. */
    through() { if (turn) turn.through = true; },
    end() { if (turn && !turn.through) turn.stopped = true; },
    /** An action that was done, and the address the page has after it. */
    did(name, url) { if (turn && (LEAVES.has(name) || (url && turn.url && url !== turn.url))) turn.moved = true; },
    get moved() { return Boolean(turn?.moved); },
    /** This is not the first action: the page may be another than the one the model saw. */
    get later() { return Boolean(turn) && turn.at > 1; },
    /** The page as it is now still has the thing the model saw under that number. */
    same(page, ref) {
      if (!turn) return true;
      const now = (page?.elements || []).find((element) => element.ref === ref);
      const before = turn.seen.get(ref);
      return Boolean(now) && !(turn.url && page.url && page.url !== turn.url) && (!before || (before.name === now.name && before.role === now.role));
    },
    /** Whether the page need not be shown now, because the next action goes on with it; and whether that has been done since it was shown last. */
    hide() {
      const next = turn && !turn.moved && turn.names.slice(turn.at).find((name) => name !== 'browser_plan');
      if (!next || !STAYS.has(next) || turn.at >= MAX_TURN_ACTIONS) return false;
      turn.hidden = true;
      return true;
    },
    shown() { if (turn) turn.hidden = false; },
    get hidden() { return Boolean(turn?.hidden); }
  };
}
