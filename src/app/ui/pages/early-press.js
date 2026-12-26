// The entries of the left menu (Projects, Scheduled) are there from the first paint, but the parts behind them are loaded after the page. A press in between was lost: nothing happened and it had to be
// pressed again (found on 2026-12-26 with a slow computer). It is kept instead, and done as soon as the part is there, unless something else was pressed since. Page only.

const ENTRY = '.cli-sidebar-entry';
const KEPT_MS = 15_000;
let pressed = null;

/** Notes the press of an entry whose part is not there yet. Called once, as early as the page can. */
export function rememberEarlyPresses(document) {
  document?.addEventListener?.('click', (event) => {
    const entry = event.target?.closest?.(ENTRY);
    pressed = entry?.id && entry.dataset.bound !== 'true' ? { id: entry.id, at: Date.now() } : null;
  }, true);
}

/** Gives an entry what a press does, once, and does it at once for a press that came before. */
export function bindEntry(entry, run) {
  if (!entry || entry.dataset.bound === 'true') return;
  entry.dataset.bound = 'true';
  entry.addEventListener('click', run);
  if (pressed?.id !== entry.id) return;
  const isFresh = Date.now() - pressed.at < KEPT_MS;
  pressed = null;
  if (isFresh) run();
}
