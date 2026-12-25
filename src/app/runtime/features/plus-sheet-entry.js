// The "+" of the composer on a phone opens a sheet from the bottom (ui/plus-sheet) instead of the small menu above it. All that
// loads with the page is this listener; the sheet (code and styles) loads at the first press. A wider screen, and a press made by
// a script (editing a sent message uses the old menu), go on to the menu as before; so does a press when the sheet cannot load:
// the button is pressed again by the script, which the listener lets through.

const load = () => import('../../ui/plus-sheet/plus-sheet-open.js');

export function installPlusSheet(deps) {
  const isPhone = () => Boolean(deps.window.matchMedia?.('(max-width: 768px)')?.matches);
  const place = deps.document.getElementById('file-input-container');
  // (Loaded as the finger comes down, and before that when the page has been there for a while: the first press waited for the network.)
  const ahead = () => { if (isPhone()) load().catch(() => {}); };
  place?.addEventListener('pointerdown', ahead, { passive: true });
  deps.window.setTimeout?.(ahead, 2500);
  place?.addEventListener('click', (event) => {
    const button = event.target.closest?.('[id="add-file-btn"]');
    if (!event.isTrusted || !button || !isPhone()) return;
    event.preventDefault();
    event.stopPropagation();
    load().then(({ openPlusSheet }) => openPlusSheet(deps), () => button.click());
  }, true);
}
