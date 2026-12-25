// Puts the person back in the message box with the keyboard up: after a file, a tool or a skill was chosen the next thing is to write (Allen, 2026-12-25).
// An iPhone raises its keyboard only for a focus given inside a press: this is called in the press itself, never after waiting for something.

/** While a chooser of files is open its keyboard is away, but the box is still the one that is typed in (viewport-lock.js leaves it be). */
let pickingUntil = 0;
const PICKING_MS = 120_000;
/** A chooser that is gone so soon was closed by the keyboard that came with it, not by the person. */
const CLASH_MS = 900;
let clashes = false;

export const isPickingFiles = () => Date.now() < pickingUntil;

/** Types in the message box, where it was typed in last (at its end when it never was). */
export function typeInComposer(document) {
  const editor = document.getElementById('message-input');
  if (!editor || editor.getAttribute('aria-disabled') === 'true') return false;
  if (document.activeElement === editor) return true;
  // (Read first: the box notes where the caret is as it gets the focus, and that is its start.)
  const place = editor.__composerSavedRange;
  // (Not told to leave the page where it is: that slide is what brings the box above the keyboard.)
  editor.focus();
  const selection = document.getSelection?.();
  if (!selection) return true;
  let range = place && editor.contains(place.startContainer) ? place : null;
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

/** The same for a press that opens the phone's chooser of files (`input`): the box is typed in before it, so that the keyboard is there again when the chooser has gone. */
export function typeAfterPicking(document, inputs) {
  if (clashes || !typeInComposer(document)) return;
  const began = Date.now();
  pickingUntil = began + PICKING_MS;
  const done = (event) => {
    for (const input of inputs) for (const name of ['change', 'cancel']) input.removeEventListener(name, done);
    // (Long enough for the keyboard to come.)
    pickingUntil = Date.now() + 1200;
    if (event.type === 'cancel' && Date.now() - began < CLASH_MS) clashes = true;
    else typeInComposer(document);
  };
  for (const input of inputs) for (const name of ['change', 'cancel']) input.addEventListener(name, done);
}
