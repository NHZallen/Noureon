// The model picker of the composer on a phone (council-controls-lifecycle.js). The name of the model and its level are one button. A press raises a large slider of
// how much it thinks, the message box blurred behind it, with the keyboard left as it is; a press on the name above the slider, or on the button of a model with no levels, opens
// the list as a sheet from the bottom. The panels are the ones a computer shows, drawn by the lifecycle: here what a phone adds is put on them after each drawing,
// the list goes into its sheet, and the slider follows the finger. Loaded on a phone only.

import { installBoxLines } from '../../ui/composer/box-lines.js';
import { typeInComposer } from '../../ui/composer/type-again.js';
import { modelPickerText } from '../../ui/model-picker/model-picker-texts.js';
import { lowerSlider, raiseSlider } from '../../ui/model-picker/slider-motion.js';
import { holdFinger } from '../../ui/motion/finger-holds.js';
import { installSendDepth } from '../../ui/model-picker/send-depth.js';
import { replySteering } from '../features/reply-steering.js';
import { dropKeyboard } from '../../ui/motion/phone-slide.js';
import { whenCalm } from '../../ui/motion/calm.js';

/** The sheet of the list is out of sight so long after it was closed. */
const GONE_MS = 320;
const KEEPS_KEYBOARD = '#model-picker-btn, .mp-quick-title, .mp-scrim, [data-mp-slider]';
const NEXT = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 6 15 12 9 18"></polyline></svg>';

export function createPhonePicker({ document, setPanelOpen, paintDepth, commitDepth, getLanguage = () => 'en', onClosed = () => {}, loadSheet = () => import('../../ui/model-picker/model-picker-sheet.js') }) {
  const isPhone = () => Boolean(document.defaultView?.matchMedia?.('(max-width: 768px)')?.matches);
  const node = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });
  // The sheet that is up or on its way: { body, api, layout }.
  let sheet = null;
  // What is to be said once the sheet has gone (a notice at the top of the screen would lie over its title).
  let later = null;

  // A phone has no room for the provider after a model's name ("... · OpenRouter"): the list says it under each. (Marked: only one part is ever taken off.)
  const withoutProvider = (name) => {
    if (!name || name.dataset.short) return;
    name.dataset.short = 'true';
    const cut = name.textContent.lastIndexOf(' · ');
    if (cut > 0) name.textContent = name.textContent.slice(0, cut);
  };

  // The box shows its two rows, with what was chosen, while the list is over it and the keyboard is down, until something else on the page is pressed or the box is typed in again.
  const box = (container) => container.closest('.input-wrapper');
  const holdRows = (container) => {
    const wrapper = box(container);
    if (!wrapper || wrapper.dataset.rows !== undefined) return;
    wrapper.dataset.rows = '';
    const release = (event) => {
      if (event.type === 'pointerdown' && wrapper.contains(event.target)) return;
      delete wrapper.dataset.rows;
      document.removeEventListener('pointerdown', release, true);
      wrapper.removeEventListener('focusin', typed);
    };
    const typed = (event) => { if (event.target.id === 'message-input') release(event); };
    document.addEventListener('pointerdown', release, true);
    wrapper.addEventListener('focusin', typed);
  };

  // The level in the button of the model and above the slider.
  const sayLevel = (container, label) => {
    for (const place of container.querySelectorAll('.mp-trigger-level, .mp-quick-level')) if (place.textContent !== label) place.textContent = label;
  };

  // What a phone has that the drawing has not: the level beside the model's name, the name above the slider, and behind it the veil and the haze.
  const decorate = (container) => {
    const button = container.querySelector('#model-picker-btn');
    const name = button?.querySelector('.mp-trigger-name');
    if (!button?.classList.contains('is-council')) withoutProvider(name);
    const level = container.querySelector('.mp-depth-trigger-value')?.textContent;
    const panel = container.querySelector('#model-depth-popover');
    if (level === undefined || !name || !panel || panel.querySelector('.mp-quick-title')) return;
    name.after(node('span', 'mp-trigger-level', level));
    const title = node('button', 'mp-quick-title');
    title.type = 'button';
    // (It moves by itself when it is pressed: the sinking of every button, press-feedback.js, would take its size over.)
    title.dataset.noPress = '';
    title.innerHTML = NEXT;
    title.prepend(node('span', 'mp-quick-name', name.textContent), node('span', 'mp-quick-level', level));
    panel.prepend(title);
    const veil = node('button', 'mp-scrim');
    veil.type = 'button';
    veil.tabIndex = -1;
    veil.setAttribute('aria-label', modelPickerText(getLanguage(), 'done'));
    // (The veil only takes the presses outside; what is blurred is the haze behind the slider and over the message box.)
    panel.after(veil, ...['far', 'mid', 'near'].map((name) => node('div', `mp-haze is-${name}`)));
  };

  // (The list that goes with its sheet is not the open one any more. It is told by a mark no style looks at: its rows need not be drawn again on their way out.)
  const leaves = (current) => {
    current?.body.querySelector('.mp-panel')?.setAttribute('data-left', '');
    current?.button()?.setAttribute('aria-expanded', 'false');
  };
  const closeSheet = () => {
    const current = sheet;
    sheet = null;
    leaves(current);
    if (current && !current.api) current.body.remove();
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
    panel?.querySelectorAll('.mp-row-name').forEach(withoutProvider);
    if (sheet) {
      if (panel) sheet.body.replaceChildren(panel);
      if (layout && sheet.layout && layout !== sheet.layout) {
        sheet.body.scrollTop = 0;
        sheet.api?.refit();
      }
      if (layout) sheet.layout = layout;
      return;
    }
    const current = { body: node('div', ''), api: null, layout, button: () => container.querySelector('#model-picker-btn') };
    sheet = current;
    holdRows(container);
    if (panel) current.body.append(panel);
    // (In the page at once, though not seen: whoever asks meanwhile whether the list is open finds it. When the sheet had still to be loaded, the drawing that follows a new council took the list
    // for closed, and it never came: Allen's recording of 2026-12-26.)
    current.body.hidden = true;
    container.append(current.body);
    loadSheet().then(({ openModelSheet }) => {
      if (sheet !== current) return;
      current.body.hidden = false;
      current.api = openModelSheet({
        document, mount: container, body: current.body,
        label: modelPickerText(getLanguage(), 'modelPicker'), doneLabel: modelPickerText(getLanguage(), 'done'),
        // (What comes after a model or a council was chosen is to write, whether the list was closed by its button, by a pull or by a press beside it: Allen, 2026-12-26.)
        typesNext: () => sheet === current && typeInComposer(document),
        onClose: () => {
          if (sheet !== current) return;
          sheet = null;
          leaves(current);
          const say = later;
          later = null;
          // (Once it is out of sight: what is drawn then would hold up its way.)
          document.defaultView.setTimeout(() => {
            // (Opened again in the meantime: what is to be said waits for that one.)
            if (sheet) {
              later ||= say;
              return;
            }
            onClosed();
            say?.();
          }, GONE_MS);
        }
      });
    }).catch((error) => {
      console.error('The model list could not be opened:', error);
      current.body.remove();
      if (sheet === current) sheet = null;
    });
  };

  // How much of the page was seen when the slider came over a box that is typed in; null: it stands over no keyboard.
  let overKeyboard = null;
  // The slider goes back into its button, and then what comes after it.
  const lower = (container, then) => {
    overKeyboard = null;
    lowerSlider(container, document.defaultView, () => {
      setPanelOpen(container, 'depth', false);
      then?.();
    });
  };
  // The keyboard is taken away under the slider (by the button of Chrome, "Done" of Safari, the back button of Android): the slider goes with it, and what is left is the box as one line (Allen,
  // 2026-12-26). An iPhone tells it in this order: the window is left, the height comes back, the box is left (keyboard-lift.js); the first of them counts.
  const followKeyboard = (container) => {
    const win = document.defaultView;
    const goes = () => { if (overKeyboard !== null) lower(container); };
    win.addEventListener('blur', goes);
    win.visualViewport?.addEventListener?.('resize', () => { if (win.visualViewport.height > overKeyboard + 100) goes(); });
    box(container)?.addEventListener('focusout', (event) => { if (event.target.id === 'message-input' && !container.contains(event.relatedTarget)) goes(); });
  };

  // The levels of the model that would answer, as its slider has them; none for a council and for a model without levels.
  const depthInput = (container) => container.querySelector('#model-depth-popover [data-mp-depth-input]');
  const holdSend = (container) => installSendDepth({
    window: document.defaultView,
    document,
    button: document.getElementById('submit-btn'),
    busy: () => replySteering.isReplying(),
    words: () => ({ title: modelPickerText(getLanguage(), 'thinkingDepth'), close: modelPickerText(getLanguage(), 'close') }),
    read: () => {
      const input = depthInput(container);
      if (!input || input.disabled) return null;
      let labels = [];
      try { labels = JSON.parse(input.closest('[data-mp-depth]')?.dataset.mpLabels || '[]'); } catch { return null; }
      return { labels, index: Number(input.value) };
    },
    // (The level is the chat's before the message goes: it is set at once and saved behind.)
    choose: (index) => {
      const input = depthInput(container);
      if (!input) return;
      const label = paintDepth(input, index);
      if (label) sayLevel(container, label);
      void commitDepth(container, input, index);
    }
  });

  const bind = (container) => {
    installBoxLines({ window: document.defaultView, document, wrapper: box(container) });
    holdSend(container);
    followKeyboard(container);
    // (Loaded before it is asked for, once the page has settled: the first press on it waited for the network.)
    document.defaultView.setTimeout(() => whenCalm(() => loadSheet().catch(() => {}), { quietMs: 900, typing: true }), 1500);
    // Presses that are a phone's own, taken before the picker's handler sees them.
    container.addEventListener('click', (event) => {
      if (!isPhone()) return;
      const target = event.target.closest?.('#model-picker-btn, .mp-quick-title, .mp-scrim');
      const depth = container.querySelector('#model-depth-popover');
      // (A model with no levels, and a council, have no slider: their button opens the list as before.)
      if (!target || !depth || target.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      if (target.matches('.mp-quick-title')) {
        // (The box stays as it is while the keyboard goes: the list comes over it.)
        holdRows(container);
        overKeyboard = null;
        dropKeyboard(document.defaultView);
        lower(container, () => setPanelOpen(container, 'model', true));
      } else if (target.matches('#model-picker-btn') && !depth.classList.contains('visible')) {
        setPanelOpen(container, 'depth', true);
        raiseSlider(container, document.defaultView);
        overKeyboard = document.activeElement?.id === 'message-input' ? document.defaultView.visualViewport?.height ?? 0 : null;
        // (So that the list is there when it is asked for.)
        loadSheet().catch(() => {});
      } else lower(container);
    }, true);

    // A press on these leaves the keyboard of the phone as it is (on anything else it would take the focus from the message box, and the keyboard with it).
    container.addEventListener('mousedown', (event) => {
      if (isPhone() && event.target.closest?.(KEEPS_KEYBOARD)) event.preventDefault();
    });
    holdFinger(container, 'touchstart', (event) => {
      if (isPhone() && event.cancelable && event.target.closest?.('[data-mp-slider]')) event.preventDefault();
    });

    // The thumb follows the finger (the range input under it would jump from dot to dot), and lands on the nearest level when let go.
    let drag = null;
    const move = (x) => {
      const { track, thumb, last } = drag;
      drag.position = Math.min(1, Math.max(0, (x - track.left - thumb / 2) / Math.max(1, track.width - thumb))) * last;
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
      // (Measured once: a finger moves more often than a phone can lay the page out.)
      drag = { id: event.pointerId, wrap, input, position: Number(input.value), track: input.getBoundingClientRect(), thumb: wrap.querySelector('.mp-thumb')?.offsetWidth || 0, last: Math.max(1, Number(input.max)) };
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

  /** Keeps `say` until the list has gone; false when none is open. */
  const afterList = (say) => {
    if (!sheet) return false;
    later = say;
    return true;
  };

  return { bind, sync, afterList };
}
