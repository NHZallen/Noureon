// What a model thought while it made a reply, one stretch at a time: a stretch ends when the model does something (a search, a tool, words of the
// answer), and each has its own seconds. With it goes the order the stretches and the other rows of the reply happened in, so a saved reply draws
// them as the live one did. Used by the server (server/executor.js) and by the page for a reply it makes itself.

export const STRETCH_CHARS = 6000;
export const ALL_THOUGHT_CHARS = 30_000;
export const MAX_STRETCHES = 80;
// The rows that are not thinking: pages searched or opened, skills and memory and the like, connectors, pictures.
const ROWS = ['w', 'o', 'c', 'p'];
const MAX_ORDER = 300;

/**
 * `state`: what `state()` gave before the server was replaced (or, from a checkpoint made before stretches were kept, `{ text, first }`): those
 * stretches come first; the other rows of that time are gone with the process that made them.
 */
export function createThoughtTrail({ now = Date.now, state = null } = {}) {
  const done = [];
  let order = '';
  let open = null;
  let kept = 0;
  const seen = { w: 0, o: 0, c: 0, p: 0 };
  const note = (letter) => { if (order.length < MAX_ORDER) order += letter; };
  const take = (text) => {
    const part = String(text || '').slice(0, Math.max(0, ALL_THOUGHT_CHARS - kept));
    kept += part.length;
    return part;
  };
  const restored = Array.isArray(state?.stretches) ? state.stretches : state?.text ? [{ text: state.text, ms: Number(state.first) > 0 ? now() - Number(state.first) : 0 }] : [];
  for (const entry of restored.slice(0, MAX_STRETCHES)) {
    const text = take(String(entry?.text || '').slice(0, STRETCH_CHARS));
    if (!text) continue;
    done.push({ text, ms: Math.max(0, Math.round(Number(entry.ms) || 0)) });
    note('t');
  }

  const openMs = () => (open ? Math.max(1, now() - open.since) : 0);
  const stretches = () => [...done, ...(open?.text ? [{ text: open.text, ms: openMs() }] : [])];

  const trail = {
    get isOpen() { return Boolean(open); },
    get any() { return done.length > 0 || Boolean(open?.text); },
    /** How long it thought in all, without what it did between. */
    get ms() { return done.reduce((sum, entry) => sum + entry.ms, 0) + openMs(); },

    /** How many of each other row there are now: the new ones are noted as having happened here. */
    rows(counts = {}) {
      for (const letter of ROWS) {
        const count = Number(counts[letter]) || 0;
        for (; seen[letter] < count; seen[letter] += 1) note(letter);
      }
    },
    think(chunk) {
      if (!chunk) return;
      if (!open) {
        if (done.length >= MAX_STRETCHES || kept >= ALL_THOUGHT_CHARS) return;
        open = { since: now(), text: '' };
        note('t');
      }
      open.text += take(String(chunk).slice(0, Math.max(0, STRETCH_CHARS - open.text.length)));
    },
    /** The model does something else: the stretch is over. Resolves its milliseconds, 0 when none was open. */
    end() {
      if (!open) return 0;
      const ms = openMs();
      done.push({ text: open.text, ms });
      open = null;
      return ms;
    },
    /**
     * What goes into the run record, or null when nothing was thought. One stretch with nothing else to place it among is kept as it always
     * was (`thought`, `thoughtMs`); more than that as `thoughts` and `order`.
     */
    record(kind = 'model') {
      const list = stretches();
      if (!list.length) return null;
      const thoughtMs = list.reduce((sum, entry) => sum + entry.ms, 0);
      if (list.length === 1 && /^t*$/.test(order)) return { thought: list[0].text, thoughtKind: kind, ...(thoughtMs > 0 ? { thoughtMs } : {}) };
      return { thoughts: list, order, thoughtKind: kind, ...(thoughtMs > 0 ? { thoughtMs } : {}) };
    },
    /** What a checkpoint keeps, to go on from after the server is replaced. */
    state() { return { stretches: stretches() }; },
    /** The reply was cut where the person added a message: what comes is another message's. */
    clear() {
      done.length = 0;
      order = '';
      open = null;
      kept = 0;
      for (const letter of ROWS) seen[letter] = 0;
    }
  };
  return trail;
}
