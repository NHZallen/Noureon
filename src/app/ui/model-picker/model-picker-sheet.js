// The list of models on a phone: a sheet from the bottom (ui/sheet/bottom-sheet.js) holding the picker's panel (council-controls-phone.js puts it in `body`).
// The keyboard yields to it and comes back after it if it was up. Loaded when the list is first asked for.

import { createBottomSheet } from '../sheet/bottom-sheet.js';

export function openModelSheet({ document, mount, body, label, doneLabel, onClose }) {
  const editor = document.getElementById('message-input');
  const wasFocused = Boolean(editor) && (document.activeElement === editor || editor.contains(document.activeElement));
  if (wasFocused) editor.blur?.();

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
    onClose: () => {
      if (wasFocused) {
        try { editor.focus?.({ preventScroll: true }); } catch { /* the editor is gone */ }
      }
      onClose();
    }
  });
  sheet.card.classList.add('mp-sheet');
  done.addEventListener('click', () => sheet.close());
  return sheet;
}
