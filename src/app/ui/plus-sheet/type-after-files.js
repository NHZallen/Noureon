// The keyboard after files were chosen on a phone. They come through the phone's own chooser, which opens over the page: the keyboard is to come once they are in the message box, and not before (it
// lay over the choices, Allen's recording of 2026-12-26). But an iPhone raises its keyboard only for a focus given inside a press, or for one that goes from one field to another: so until then a
// field that asks for no keyboard and is not seen holds the place of the box, and the box takes over from it.

import { typeInComposer } from '../composer/type-again.js';
import { keyboardIsUp } from '../motion/phone-slide.js';

/** So long is waited for files that take a while to be read. */
const READING_MS = 20_000;
/** With no keyboard after so long there will be none. */
const COMES_MS = 1_200;

let letGo = () => {};

/** Called in the press that opens the phone's chooser of files (one of `inputs`): the box is typed in when what was chosen has come into it, and nothing happens when nothing was chosen. */
export function typeAfterPicking(document, inputs) {
  letGo();
  const win = document.defaultView;
  const wrapper = document.getElementById('message-input')?.closest('.input-wrapper');
  if (!wrapper) return;
  const cards = () => wrapper.querySelectorAll('.input-media-preview > *').length;
  const holder = document.createElement('input');
  holder.dataset.keyboardHolder = '';
  holder.inputMode = 'none';
  holder.tabIndex = -1;
  holder.setAttribute('aria-hidden', 'true');
  holder.setAttribute('autocomplete', 'off');
  // (On the screen, or the phone would slide the page to it; with letters of this size it does not zoom in on it.)
  holder.style.cssText = 'position:fixed;left:50%;top:40%;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;pointer-events:none';
  document.body.append(holder);
  holder.focus({ preventScroll: true });

  let watch = null;
  let timer = 0;
  const end = () => {
    letGo = () => {};
    watch?.disconnect();
    win.clearTimeout(timer);
    for (const input of inputs) {
      input.removeEventListener('change', chosen);
      input.removeEventListener('cancel', end);
    }
    holder.remove();
  };
  const before = cards();
  // Typed in by the page, with no finger on the screen: keyboard-lift.js moves the box of an iPhone only once a keyboard is told of.
  const ask = () => {
    const editor = document.getElementById('message-input');
    if (!editor) return;
    editor.dataset.unpressed = '';
    typeInComposer(document);
    delete editor.dataset.unpressed;
  };
  const look = () => {
    if (cards() <= before) return;
    // (From one field to the other: the first goes only after that.)
    ask();
    end();
    // (Unless the person has gone on meanwhile: left the box, or pressed it.)
    const editor = document.getElementById('message-input');
    const late = win.setTimeout(() => { if (keyboardIsUp(win) === false) editor.blur(); }, COMES_MS);
    for (const name of ['blur', 'pointerdown']) editor.addEventListener(name, () => win.clearTimeout(late), { once: true });
  };
  function chosen() {
    // (At once, as the phone hands the files over: the one moment it may still take this for the person's own doing and raise its keyboard. What was chosen is in the box a moment later.)
    ask();
    watch = new win.MutationObserver(look);
    watch.observe(wrapper, { childList: true, subtree: true });
    timer = win.setTimeout(end, READING_MS);
    look();
  }
  for (const input of inputs) {
    input.addEventListener('change', chosen);
    input.addEventListener('cancel', end);
  }
  letGo = end;
}
