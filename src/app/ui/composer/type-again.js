// Puts the person back in the message box with the keyboard up: after a file, a tool or a skill was chosen the next thing is to write (Allen, 2026-12-25).
// An iPhone raises its keyboard only for a focus given inside a press, or for one that goes from one field to another. So a tool types in the box in the press itself; files are another matter
// (ui/plus-sheet/type-after-files.js).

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
