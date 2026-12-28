// What a model says between its calls ("I will look at the official pages first"): not the answer, but a line between the groups of what the reply did
// (docs/superpowers/specs/2026-12-28-step-groups-design.md). The loops of a reply tell it as a `note` event when a round wrote words and goes on with calls;
// the server and the page keep the notes and the order the rows came in, for the saved reply to draw them as the live one did.

export const MAX_NOTE_CHARS = 600;
const MAX_NOTES = 40;
const MAX_ROWS = 600;
// A call after which the words before it are still the answer: it is made once everything is said.
const SILENT_TOOLS = new Set(['memory_write']);

export const NARRATION_GUIDANCE = [
  'When the work takes more than one quick step, you may first say in one or two short sentences, in the language of the user, what you are going to do; and after a group of calls, when what you found changes what you do next, say so briefly before the next calls.',
  'The user sees these sentences between the steps of your work, not as part of the answer: plain words, no headings, lists, links, citations or code.',
  'Write them in the same reply as the calls they announce: never end a reply on a sentence that says what you are about to do. Do not repeat them in your final answer, and say nothing before a single quick look-up or a write to memory.'
].join('\n');

/**
 * The words of a round that goes on with calls, to take out of the answer: { type: 'note', text, chars }, or null when they stay. `words`: what the round wrote;
 * `chars`: how many characters of the answer that is, as they were sent; `calls`: what the round calls now.
 */
export function narrationOf({ words, chars, calls }) {
  const text = String(words || '').trim();
  if (!text || text.length > MAX_NOTE_CHARS || !calls?.length || calls.every((call) => SILENT_TOOLS.has(call?.name))) return null;
  return { type: 'note', text, chars };
}

/** The answer without the words at its end that became a note. */
export const withoutNote = (answer, chars) => String(answer || '').slice(0, Math.max(0, String(answer || '').length - (Number(chars) || 0)));

const LETTERS = /^[twocpsn]*$/;

/** `saved`: what `state()` gave before the server was replaced. One letter for each row, in the order they came (sandbox-run-view.js draws by it). */
export function createReplyTimeline(saved = null) {
  let line = LETTERS.test(saved?.timeline || '') ? String(saved?.timeline || '').slice(0, MAX_ROWS) : '';
  const notes = (Array.isArray(saved?.notes) ? saved.notes : []).slice(0, MAX_NOTES).map((note) => String(note).slice(0, MAX_NOTE_CHARS));
  const skills = new Set();
  const connectors = new Set();
  const add = (letter) => { if (line.length < MAX_ROWS) line += letter; };
  const firstOf = (set, key, letter) => { if (key && !set.has(key)) { set.add(key); add(letter); } };

  return {
    /** A stretch of thinking began (a reply without Python: with it, what was thought stands with its run). */
    thought() { add('t'); },
    /** An event of the steps: the row it makes, if it makes one, is noted. */
    event(event) {
      switch (event?.type) {
        case 'note':
          if (notes.length < MAX_NOTES) { notes.push(String(event.text).slice(0, MAX_NOTE_CHARS)); add('n'); }
          break;
        case 'note-back':
          if (notes.length) { notes.pop(); const at = line.lastIndexOf('n'); if (at >= 0) line = line.slice(0, at) + line.slice(at + 1); }
          break;
        case 'searching': if ((event.kind === 'search' || event.kind === 'page') && event.doneLabel) add('w'); break;
        case 'skill': firstOf(skills, event.name, 'o'); break;
        case 'memory': if (event.key) add('o'); break;
        case 'connector': if (event.event === 'call') firstOf(connectors, String(event.connector || event.label || ''), 'c'); break;
        case 'image': if (event.event === 'start') add('p'); break;
        case 'step': add('s'); break;
        default: break;
      }
    },
    get hasNotes() { return notes.length > 0; },
    /** What goes into the run record: nothing for a reply the model said nothing in between. */
    record() { return notes.length ? { notes: [...notes], timeline: line } : null; },
    state() { return { notes: [...notes], timeline: line }; },
    /** The reply was cut where the person added a message: what comes is another message's. */
    clear() { line = ''; notes.length = 0; skills.clear(); connectors.clear(); }
  };
}
