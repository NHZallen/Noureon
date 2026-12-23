// The big screen of the browser agent on a computer takes its room from the chat (Linear NOU-245). There is one size, the person's own: it opens as wide as it can be (the chat keeps a narrow column), the edge
// is dragged to make it narrower, and the choice is kept in this browser. Dragged narrower than is of any use it goes back to the card when it is let go. While the panel of the timeline and the sources is open
// that panel has the place, and this one waits behind it (`cover`), its width kept.
// This module says the width to the page (`--browser-panel-w`, `html[data-browser-panel]` and `html[data-browser-covered]`, read by src/styles/browser-focus.css) and draws the edge.

export const CHAT_COLUMN = 384; // px: what the chat keeps beside it (24rem)
export const SNAP_AT = 440; // px: narrower than this, letting go of the edge puts the screen back to the card
export const PANEL_KEY = 'noureon.browserPanel';
const SMALLEST = 352; // px: a window with no more room than this
const DRAG_MIN = 280;
const KEY_STEP = 40;
const NARROW_CHAT = 704; // px: a column of the chat under this uses the composer of several rows (styles/browser-panel-composer.css)
const FULL = `calc(100vw - var(--rail-inset, 0px) - ${CHAT_COLUMN}px)`;

export function createPanelDock({ document, storage = null }) {
  const html = document.documentElement;
  const view = () => document.defaultView;
  const main = () => document.querySelector('main.flex-1');
  let width = 0; // 0: as wide as it can be
  try {
    const saved = Math.round(Number(storage?.getItem?.(PANEL_KEY)));
    if (saved >= SNAP_AT) width = saved;
  } catch {
    // The choice is not kept in a window that keeps nothing.
  }
  let open = false;
  let covered = false;
  let dragged = 0; // the width while the edge is held
  let observer = null;
  let handle = null;
  let hint = null;

  const room = () => (main()?.getBoundingClientRect?.().width || view()?.innerWidth || 1280);
  const widest = () => Math.max(SMALLEST, room() - CHAT_COLUMN);
  const shownWidth = () => dragged || Math.min(width || Infinity, widest());
  const snapAt = () => Math.min(SNAP_AT, widest() * 0.8);
  const keep = (px) => {
    width = px;
    try {
      if (px) storage?.setItem?.(PANEL_KEY, String(px)); else storage?.removeItem?.(PANEL_KEY);
    } catch {
      // Not kept.
    }
  };
  const sayRoom = (chat) => { if (open) html.setAttribute('data-browser-panel', chat < NARROW_CHAT ? 'narrow' : 'wide'); };

  const apply = () => {
    if (!open) {
      html.removeAttribute('data-browser-panel');
      html.removeAttribute('data-browser-covered');
      html.style.removeProperty('--browser-panel-w');
      return;
    }
    html.toggleAttribute('data-browser-covered', covered);
    html.style.setProperty('--browser-panel-w', covered ? '25rem' : dragged ? `${dragged}px` : `clamp(${SMALLEST}px, ${width || 9999}px, ${FULL})`);
    if (!observer) sayRoom(room() - (covered ? 400 : shownWidth()));
    handle?.setAttribute('aria-valuenow', String(Math.round(shownWidth())));
  };

  return {
    get width() { return width; },
    get isOpen() { return open; },
    get covered() { return covered; },
    open() {
      open = true;
      covered = false;
      dragged = 0;
      const Observer = view()?.ResizeObserver;
      sayRoom(room() - shownWidth());
      if (Observer && main() && !observer) {
        observer = new Observer((entries) => sayRoom(entries[0].contentRect.width));
        observer.observe(main());
      }
      apply();
    },
    close() {
      open = false;
      covered = false;
      dragged = 0;
      observer?.disconnect();
      observer = null;
      handle = null;
      hint = null;
      apply();
    },
    /** The panel of the timeline and the sources is in this place now (or not any more). */
    cover(value) {
      covered = Boolean(value) && open;
      apply();
    },
    setWidth(px) {
      keep(Math.round(Math.min(Math.max(Number(px) || 0, snapAt()), widest())));
      apply();
    },
    /** Puts the edge into the panel. `label`: what it is, `snapWords`: what is said while letting go would put the screen back, `onSnap`: the edge was let go there. */
    mountHandle(panel, { label = '', snapWords = '', onSnap = () => {} } = {}) {
      handle = document.createElement('div');
      handle.className = 'bf-resize';
      handle.tabIndex = 0;
      for (const [name, value] of Object.entries({ role: 'separator', 'aria-orientation': 'vertical', 'aria-label': label, title: label })) handle.setAttribute(name, value);
      hint = document.createElement('div');
      hint.className = 'bf-snap';
      hint.textContent = snapWords;
      hint.hidden = true;
      let holding = false;
      const release = () => {
        if (!holding) return false;
        holding = false;
        html.classList.remove('is-resizing-browser');
        panel.classList.remove('is-snapping');
        return true;
      };
      handle.addEventListener('pointerdown', (event) => {
        if (event.button) return;
        event.preventDefault();
        handle.setPointerCapture?.(event.pointerId);
        holding = true;
        html.classList.add('is-resizing-browser');
      });
      handle.addEventListener('pointermove', (event) => {
        if (!holding) return;
        dragged = Math.round(Math.min(Math.max((view()?.innerWidth || 0) - event.clientX, DRAG_MIN), widest()));
        const snaps = dragged < snapAt();
        hint.hidden = !snaps;
        panel.classList.toggle('is-snapping', snaps);
        apply();
      });
      const drop = () => {
        const px = dragged;
        if (!release() || !px) return;
        hint.hidden = true;
        // Too narrow: back to the card from where it is, and the next time it is as wide as it was before.
        if (px < snapAt()) { onSnap(); return; }
        dragged = 0;
        // Dragged as far as it goes is "as wide as it can be", also in a window that is wider later.
        keep(px >= widest() - 4 ? 0 : px);
        apply();
      };
      handle.addEventListener('pointerup', drop);
      handle.addEventListener('pointercancel', drop);
      handle.addEventListener('dblclick', () => { keep(0); apply(); });
      handle.addEventListener('keydown', (event) => {
        const by = { ArrowLeft: KEY_STEP, ArrowRight: -KEY_STEP }[event.key];
        if (!by) return;
        event.preventDefault();
        const next = shownWidth() + by;
        if (next < snapAt()) { onSnap(); return; }
        this.setWidth(next);
      });
      panel.append(handle, hint);
      apply();
      return handle;
    }
  };
}
