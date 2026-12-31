// What a model says between its calls ("I will look at the official pages first"): not the answer, but a line between the groups of what the reply did
// (docs/superpowers/specs/2026-12-28-step-groups-design.md). The loops of a reply tell it as a `note` event when a round goes on with calls and said something:
// in words before them, or in the `say` field of a call (some models never write text next to a call, but fill a field). The server and the page keep the
// notes and the order the rows came in, for the saved reply to draw them as the live one did.

export const MAX_NOTE_CHARS = 600;
const MAX_NOTES = 40;
const MAX_ROWS = 600;
// A call after which the words before it are still the answer: it is made once everything is said.
const SILENT_TOOLS = new Set(['memory_write']);
// The calls to the browser agent (server/browser-work.js) take no time: a line said before them stood on the screen for two seconds, like an answer, and was gone when the answer came. Nothing is said with them.
const QUICK_TOOLS = new Set(['browser_start', 'browser_tell', 'browser_stop']);

export const NARRATION_GUIDANCE = [
  'Tell the user what you are doing as you work: before your first calls, what you are going to do; and when what you found changes what you do next, or you move on to another part, say so briefly. One or two short sentences, in the language of the user.',
  'Say it in the `say` field of a call, which every tool has, and never as text of your reply: whatever you write as text is shown at once as your final answer. Write text only when you are answering.',
  'The user sees these sentences between the steps of your work, not as part of the answer: plain words, no headings, lists, links, citations or code. Do not repeat them in your final answer.'
].join('\n');

// The field the tools get when the page shows what is said between the calls.
const SAY_PROPERTY = Object.freeze({
  type: 'string',
  description: 'Shown to the user between the steps, not part of your answer: one short sentence in the user\'s language about what you are about to do, or what you just found and what you check next. Always fill it on your first call, and again whenever you move on; an empty string when this call only continues what you last said, and for the other calls made at the same time.'
});

/** The tool with the `say` field, asked for first. */
export const withSay = (tool) => (QUICK_TOOLS.has(tool.name) ? tool : {
  ...tool,
  parameters: { ...tool.parameters, properties: { say: SAY_PROPERTY, ...tool.parameters?.properties }, required: ['say', ...(tool.parameters?.required || [])] }
});

/**
 * The call as its tool is given it: without the words said with it (a tool of a connector would send them on to its service). `offered`: the tools before the field
 * was added; one that has a `say` of its own keeps it.
 */
export function unsaid(call, offered = []) {
  if (typeof call?.args?.say !== 'string' || offered.some((tool) => tool.name === call.name && tool.parameters?.properties?.say)) return call;
  const args = { ...call.args };
  delete args.say;
  return { ...call, args };
}

/**
 * What a round that goes on with calls said before them: { type: 'note', text, chars }, or null. `words`: what the round wrote; `chars`: how many
 * characters of the answer that is, as they were sent (they are taken out of it); `calls`: what the round calls now. A round that wrote no words may
 * have said it in the `say` field of a call (nothing is taken out of the answer then).
 */
export function narrationOf({ words, chars, calls }) {
  if (!calls?.length || calls.every((call) => SILENT_TOOLS.has(call?.name)) || calls.some((call) => QUICK_TOOLS.has(call?.name))) return null;
  const written = String(words || '').trim();
  if (written) return written.length > MAX_NOTE_CHARS ? null : { type: 'note', text: written, chars };
  const said = calls.map((call) => (typeof call?.args?.say === 'string' ? call.args.say.trim() : '')).find(Boolean);
  return said ? { type: 'note', text: said.slice(0, MAX_NOTE_CHARS), chars: chars || 0 } : null;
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
