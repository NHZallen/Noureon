// A place for the caret after a tag. What is turned on (the search, a skill…) stands in the message box as something that cannot be edited, and WebKit (every browser of an iPhone) draws no caret
// after such a thing when nothing editable follows it: the box was open, with the keyboard up, and nothing blinked in it (Allen's recording, 2026-12-26). So a character that is not seen and has
// no width stands there. It is part of no text: whoever reads the box reads it without (`withoutPlace`), and it goes with the last tag, so that the box is empty again.

const PLACE = '\u200b';
const ALL = /\u200b/g;

export const withoutPlace = (text) => String(text ?? '').replace(ALL, '');

const fixed = (node) => node?.nodeType === 1 && node.getAttribute('contenteditable') === 'false';

/** Gives the box its place when it ends with something fixed, and takes it away when nothing else is left. Returns the text node of the place that was made, for the caret to be put in. */
export function keepCaretPlace(editor, document) {
  if (!editor.lastChild) return null;
  if (!editor.firstElementChild && !withoutPlace(editor.textContent)) {
    if (!editor.textContent) return null;
    editor.replaceChildren();
    return null;
  }
  if (!fixed(editor.lastChild)) return null;
  const place = document.createTextNode(PLACE);
  editor.append(place);
  return place;
}
