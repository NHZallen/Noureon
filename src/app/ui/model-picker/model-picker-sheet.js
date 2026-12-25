// The list of models on a phone: a sheet from the bottom (ui/sheet/bottom-sheet.js) holding the picker's panel (council-controls-phone.js puts it in `body`).
// The keyboard goes before it comes (the sheet sees to that) and comes back after it only for a council. Loaded when the list is first asked for.

import { createBottomSheet } from '../sheet/bottom-sheet.js';

/** `onDone()`: the button at the foot was pressed; true when something else comes at once (the keyboard), so that the sheet gets out of its way. */
export function openModelSheet({ document, mount, body, label, doneLabel, onClose, onDone = () => false }) {
  const node = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  const head = node('div', 'mp-sheet-head');
  head.append(node('div', 'mp-sheet-grip'), node('h2', 'mp-sheet-title', label));
  body.classList.add('mp-sheet-body');
  const done = node('button', 'mp-sheet-done', doneLabel);
  done.type = 'button';
  const foot = node('div', 'mp-sheet-foot');
  foot.append(done);

  const sheet = createBottomSheet({
    document, mount, parts: [head, body, foot], handles: [head], body, label,
    onClose
  });
  sheet.card.classList.add('mp-sheet');
  done.addEventListener('click', () => (onDone() ? sheet.leave() : sheet.close()));
  return sheet;
}
