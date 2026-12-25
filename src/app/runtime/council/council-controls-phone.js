// The model picker of the composer on a phone (council-controls-lifecycle.js). The name of the model and its level are one button. A press raises a large slider of
// how much it thinks, the message box blurred behind it, with the keyboard left as it is; a press on the name above the slider, or on the button of a model with no levels, opens
// the list as a sheet from the bottom. The panels are the ones a computer shows, drawn by the lifecycle: here what a phone adds is put on them after each drawing,
// the list goes into its sheet, and the slider follows the finger. Loaded on a phone only.

import { modelPickerText } from '../../ui/model-picker/model-picker-texts.js';

const KEEPS_KEYBOARD = '#model-picker-btn, .mp-quick-title, .mp-scrim, [data-mp-slider]';
const NEXT = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18"></polyline></svg>';

export function createPhonePicker({ document, setPanelOpen, paintDepth, commitDepth, getLanguage = () => 'en', onClosed = () => {}, loadSheet = () => import('../../ui/model-picker/model-picker-sheet.js') }) {
  const isPhone = () => Boolean(document.defaultView?.matchMedia?.('(max-width: 768px)')?.matches);
  const node = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  // The sheet that is up or on its way: { body, api, layout }.
  let sheet = null;

  // The level in the button of the model and above the slider.
  const sayLevel = (container, label) => {
    for (const place of container.querySelectorAll('.mp-trigger-level, .mp-quick-level')) place.textContent = label;
  };

  // What a phone has that the drawing has not: the level beside the model's name, the name above the slider, and behind it the veil and the haze.
  // A phone has no room for the provider after a model's name ("... · OpenRouter"): the list says it under each.
  const decorate = (container) => {
    const button = container.querySelector('#model-picker-btn');
    const name = button?.querySelector('.mp-trigger-name');
    if (name && !name.dataset.short && !button.classList.contains('is-council')) {
      // (Marked: this runs again on a drawing that has not changed, and takes one part off only.)
      name.dataset.short = 'true';
      const cut = name.textContent.lastIndexOf(' · ');
      if (cut > 0) name.textContent = name.textContent.slice(0, cut);
    }
    const level = container.querySelector('.mp-depth-trigger-value')?.textContent;
    const panel = container.querySelector('#model-depth-popover');
    if (level === undefined || !name || !panel || panel.querySelector('.mp-quick-title')) return;
    name.after(node('span', 'mp-trigger-level', level));
    const title = node('button', 'mp-quick-title');
    title.type = 'button';
    title.innerHTML = NEXT;
    title.prepend(node('span', 'mp-quick-name', name.textContent), node('span', 'mp-quick-level', level));
    panel.prepend(title);
    const veil = node('button', 'mp-scrim');
    veil.type = 'button';
    veil.tabIndex = -1;
    veil.setAttribute('aria-label', modelPickerText(getLanguage(), 'done'));
    // (The veil only takes the presses outside; what is blurred is the haze behind the slider and over the message box.)
    panel.after(veil, node('div', 'mp-haze'));
  };

  const closeSheet = () => {
    const current = sheet;
    sheet = null;
    current?.api?.close();
  };

  /** After the picker was drawn: what a phone adds, and the model panel, when open, goes into the sheet; otherwise there is no sheet. */
  const sync = (container, open, layout = '') => {
    if (!isPhone()) {
      closeSheet();
      return;
    }
    decorate(container);
    if (!open) {
      closeSheet();
      return;
    }
    const panel = container.querySelector('.mp-root #model-picker-popover');
    if (sheet) {
      if (panel) sheet.body.replaceChildren(panel);
      if (layout && sheet.layout && layout !== sheet.layout) {
        sheet.body.scrollTop = 0;
        sheet.api?.refit();
      }
      if (layout) sheet.layout = layout;
      return;
    }
    const current = { body: node('div', ''), api: null, layout };
    sheet = current;
    if (panel) current.body.append(panel);
    loadSheet().then(({ openModelSheet }) => {
      if (sheet !== current) return;
      current.api = openModelSheet({
        document, mount: container, body: current.body,
        label: modelPickerText(getLanguage(), 'modelPicker'), doneLabel: modelPickerText(getLanguage(), 'done'),
        onClose: () => {
          if (sheet !== current) return;
          sheet = null;
          onClosed();
        }
      });
    }).catch((error) => {
      console.error('The model list could not be opened:', error);
      if (sheet === current) sheet = null;
    });
  };

  const bind = (container) => {
    // Presses that are a phone's own, taken before the picker's handler sees them.
    container.addEventListener('click', (event) => {
      if (!isPhone()) return;
      const target = event.target.closest?.('#model-picker-btn, .mp-quick-title, .mp-scrim');
      const depth = container.querySelector('#model-depth-popover');
      // (A model with no levels, and a council, have no slider: their button opens the list as before.)
      if (!target || !depth || target.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      if (target.matches('.mp-quick-title')) setPanelOpen(container, 'model', true);
      else setPanelOpen(container, 'depth', target.matches('#model-picker-btn') && !depth.classList.contains('visible'));
    }, true);

    // A press on these leaves the keyboard of the phone as it is (on anything else it would take the focus from the message box, and the keyboard with it).
    container.addEventListener('mousedown', (event) => {
      if (isPhone() && event.target.closest?.(KEEPS_KEYBOARD)) event.preventDefault();
    });
    container.addEventListener('touchstart', (event) => {
      if (isPhone() && event.cancelable && event.target.closest?.('[data-mp-slider]')) event.preventDefault();
    }, { passive: false });

    // The thumb follows the finger (the range input under it would jump from dot to dot), and lands on the nearest level when let go.
    let drag = null;
    const move = (x) => {
      const box = drag.input.getBoundingClientRect();
      const thumb = drag.wrap.querySelector('.mp-thumb')?.offsetWidth || 0;
      const last = Math.max(1, Number(drag.input.max));
      drag.position = Math.min(1, Math.max(0, (x - box.left - thumb / 2) / Math.max(1, box.width - thumb))) * last;
      const label = paintDepth(drag.input, drag.position);
      if (label) sayLevel(container, label);
    };
    container.addEventListener('pointerdown', (event) => {
      const wrap = isPhone() && !(event.button > 0) && event.target.closest?.('[data-mp-slider]');
      const input = wrap && wrap.querySelector('[data-mp-depth-input]');
      if (!input || input.disabled) return;
      event.preventDefault();
      try { wrap.setPointerCapture?.(event.pointerId); } catch { /* no capture */ }
      wrap.dataset.dragging = '';
      drag = { id: event.pointerId, wrap, input, position: Number(input.value) };
      move(event.clientX);
    });
    container.addEventListener('pointermove', (event) => {
      if (drag && drag.id === event.pointerId) move(event.clientX);
    });
    const release = (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const { wrap, input, position } = drag;
      drag = null;
      delete wrap.dataset.dragging;
      const index = event.type === 'pointercancel' ? Number(input.value) : Math.round(position);
      const label = paintDepth(input, index);
      if (label) sayLevel(container, label);
      void commitDepth(container, input, index);
    };
    container.addEventListener('pointerup', release);
    container.addEventListener('pointercancel', release);
  };

  return { bind, sync };
}
