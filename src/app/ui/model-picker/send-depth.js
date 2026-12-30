// Hold the send button to choose how much the model thinks for what is sent (a phone; after Allen's recording of 2026-12-26). The levels stand in a column over the button, the most thinking at
// the top, and ✕ where the button was. The finger slides up and letting go on a level sends with it. Beside the column nothing is chosen and the column stays: ✕ closes it, or a level is
// touched to send with it. A short press sends as before.

import { holdFinger } from '../motion/finger-holds.js';

/** Kept down so long, it is a hold. */
export const HOLD_MS = 350;
/** Down so long, the press is no quick one: from here on nothing of the page is selected under it. */
const STILL_MS = 180;
/** A finger that went further than this did not hold. */
const TAP = 10;
/** The rows are this far apart (px), less where there is not the room. */
const ROW = 48;
const ROW_LEAST = 34;
/** Room kept at the top of the screen for the title (px). */
const TOP = 64;
/** The column takes this much to the left of its widest name, and the dots. */
const BESIDE = 16;

const UP = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>';
const CROSS = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

/**
 * `read()`: { labels, index } of the model that would answer, or null when it has no levels to choose. `choose(index)` sets the level. `words()`: { title, close }.
 * `busy()`: a reply is being made (the button is another one then).
 */
export function installSendDepth({ window: win, document: doc, button, read, choose, words, busy = () => false }) {
  if (!button) return () => {};
  const phone = () => Boolean(win.matchMedia?.('(max-width: 768px)')?.matches);
  const still = () => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  const buzz = (ms) => { try { win.navigator.vibrate?.(ms); } catch { /* no haptics here */ } };
  let press = null;
  let open = null; // { root, rows, aim, box }

  const el = (tag, className, html = '') => {
    const node = doc.createElement(tag);
    node.className = className;
    if (html) node.innerHTML = html;
    return node;
  };

  const close = () => {
    const was = open;
    open = null;
    if (!was) return;
    doc.removeEventListener('noureon:chat-changed', close);
    doc.removeEventListener('keydown', onKey, true);
    win.removeEventListener('resize', close);
    button.removeAttribute('data-depth-open');
    if (still() || !was.root.animate) { was.root.remove(); return; }
    was.root.style.pointerEvents = 'none';
    was.root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished.then(() => was.root.remove(), () => was.root.remove());
  };
  const onKey = (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  const aim = (index) => {
    if (!open || open.aim === index) return;
    open.aim = index;
    open.rows.forEach((row, at) => row.classList.toggle('is-aim', at === index));
    open.root.classList.toggle('is-aiming', index !== null);
    if (index !== null) buzz(6);
  };
  /** The level under the finger, or null beside the column, above it, or back on the button. */
  const levelAt = (x, y) => {
    if (!open) return null;
    const { left, right, top, bottom, row } = open.box;
    if (x < left || x > right || y < top - row / 2 || y > bottom + 2) return null;
    return Math.min(open.rows.length - 1, Math.max(0, Math.floor((bottom - y) / row)));
  };
  const take = (index) => {
    close();
    choose(index);
    button.click();
  };

  const raise = (depth) => {
    const at = button.getBoundingClientRect();
    const root = el('div', 'sd-root');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    const { title, close: closeWord } = words();
    root.setAttribute('aria-label', title);
    const heading = el('p', 'sd-title');
    heading.textContent = title;
    const top = (win.visualViewport?.offsetTop || 0) + TOP;
    const count = depth.labels.length;
    const middle = at.left + at.width / 2;
    const foot = at.top - 10;
    const row = Math.max(ROW_LEAST, Math.min(ROW, Math.floor((foot - top) / count)));
    heading.style.top = `${Math.round((win.visualViewport?.offsetTop || 0) + 24)}px`;

    const track = el('div', 'sd-track');
    Object.assign(track.style, { left: `${middle - 22}px`, top: `${foot - row * count}px`, height: `${row * count}px` });
    // (Index 0 is the least thinking: it stands at the foot.)
    const rows = depth.labels.map((label, index) => {
      const node = el('button', `sd-row${index === depth.index ? ' is-now' : ''}`, `<span class="sd-name"></span><span class="sd-dot">${UP}</span>`);
      node.type = 'button';
      node.setAttribute('aria-pressed', index === depth.index ? 'true' : 'false');
      node.querySelector('.sd-name').textContent = label;
      Object.assign(node.style, { top: `${foot - row * (index + 1)}px`, height: `${row}px`, right: `${doc.documentElement.clientWidth - middle - 22}px` });
      node.style.setProperty('--sd-step', String(index));
      // (A keyboard or a screen reader presses it.)
      node.addEventListener('click', () => take(index));
      return node;
    });
    const cross = el('button', 'sd-close', CROSS);
    cross.type = 'button';
    cross.setAttribute('aria-label', closeWord);
    Object.assign(cross.style, { left: `${middle - 20}px`, top: `${at.top + at.height / 2 - 20}px` });
    cross.addEventListener('click', close);
    root.append(heading, track, ...rows.slice().reverse(), cross);
    doc.body.appendChild(root);
    const widest = Math.min(...rows.map((node) => node.querySelector('.sd-name').getBoundingClientRect().left));
    open = { root, rows, aim: null, box: { left: widest - BESIDE, right: middle + 36, top: foot - row * count, bottom: foot, row } };
    button.setAttribute('data-depth-open', '');

    // A finger put down again slides the same way; letting go on a level sends with it.
    let finger = false;
    root.addEventListener('touchstart', (event) => {
      const touch = event.touches?.[0];
      if (!touch || event.target.closest?.('.sd-close')) return;
      finger = true;
      aim(levelAt(touch.clientX, touch.clientY));
    }, { passive: true });
    root.addEventListener('touchmove', (event) => {
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      const touch = event.touches?.[0];
      if (finger && touch) aim(levelAt(touch.clientX, touch.clientY));
    }, { passive: false });
    root.addEventListener('touchend', (event) => {
      if (!finger) return;
      finger = false;
      if (event.cancelable) event.preventDefault();
      if (open?.aim !== null && open) take(open.aim);
    }, { passive: false });
    // (A press here takes nothing from the box: the keyboard stays.)
    root.addEventListener('mousedown', (event) => event.preventDefault());
    doc.addEventListener('noureon:chat-changed', close);
    doc.addEventListener('keydown', onKey, true);
    win.addEventListener('resize', close);
  };

  const root = doc.documentElement;
  const unselectable = (on) => root.toggleAttribute('data-holding', on);
  let holding = false;
  const forget = () => {
    win.clearTimeout(press?.timer);
    win.clearTimeout(press?.still);
    press = null;
    if (!holding) unselectable(false);
  };
  button.addEventListener('touchstart', (event) => {
    forget();
    const touch = event.touches?.[0];
    if (open || !touch || event.touches.length !== 1 || !phone() || button.disabled || button.hasAttribute('data-idle') || busy()) return;
    const depth = read();
    if (!depth || depth.labels.length < 2) return;
    press = {
      x: touch.clientX, y: touch.clientY,
      still: win.setTimeout(() => unselectable(true), STILL_MS),
      timer: win.setTimeout(() => {
        press = null;
        holding = true;
        buzz(10);
        // (Words that are marked are let go of; a caret in the box stays.)
        const marked = win.getSelection?.();
        if (marked && !marked.isCollapsed) marked.removeAllRanges();
        raise(depth);
      }, HOLD_MS)
    };
  }, { passive: true });
  holdFinger(button, 'touchmove', (event) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    if (press && Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > TAP) forget();
    if (!holding) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    aim(levelAt(touch.clientX, touch.clientY));
  });
  const lifted = (event) => {
    forget();
    if (!holding) return;
    holding = false;
    unselectable(false);
    // (No press of the button comes of it: the column stays, or the level is taken.)
    if (event.cancelable) event.preventDefault();
    if (event.type === 'touchend' && open && open.aim !== null) take(open.aim);
  };
  button.addEventListener('touchend', lifted, { passive: false });
  button.addEventListener('touchcancel', lifted, { passive: true });
  button.addEventListener('contextmenu', (event) => { if (press || holding || open) event.preventDefault(); });
  return close;
}
