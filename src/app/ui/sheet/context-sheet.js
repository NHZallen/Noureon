// The sheet of a long press on a phone (a chat, a Noura, a space), its title over its rows: closed by a tap outside or by pulling it down; a row's action runs once the sheet has slid away.
// Its looks are in styles/personalization.css (#mobile-context-menu).

const CLOSE_DISTANCE = 100;
const ACTION_DELAY_MS = 300;

/**
 * `markup`: the title (.menu-header) and the rows (.menu-item with data-action); `run(action, event)`; `onClose()` once, however it was closed.
 * Returns { element, close() }.
 */
export function openContextSheet({ document, markup, run, onClose = () => {}, requestAnimationFrame = (callback) => document.defaultView.requestAnimationFrame(callback), setTimeout = (callback, ms) => document.defaultView.setTimeout(callback, ms) }) {
  document.getElementById('mobile-context-menu-wrapper')?.remove();
  const wrapper = document.createElement('div');
  wrapper.id = 'mobile-context-menu-wrapper';
  const overlay = document.createElement('div');
  overlay.id = 'mobile-context-menu-overlay';
  const menu = document.createElement('div');
  menu.id = 'mobile-context-menu';
  menu.innerHTML = markup;
  wrapper.appendChild(overlay);
  wrapper.appendChild(menu);
  document.body.appendChild(wrapper);
  requestAnimationFrame(() => {
    overlay.classList.add('visible');
    menu.classList.add('visible');
  });
  let closed = false;
  const close = () => {
    overlay.classList.remove('visible');
    menu.classList.remove('visible');
    menu.addEventListener('transitionend', () => wrapper.remove(), { once: true });
    if (!closed) { closed = true; onClose(); }
  };
  // The finger that held the row is still down when the sheet comes up under it, and an iPhone can take its lifting for a press: on the dim part that put the sheet away at once, on a row it did
  // what the row says. Only a press that began on the sheet counts (a click from a key or a screen reader has no press before it: its `detail` is 0).
  let pressed = false;
  for (const type of ['pointerdown', 'touchstart']) wrapper.addEventListener(type, () => { pressed = true; }, { capture: true, passive: true });
  const meant = (event) => pressed || !event.detail;
  overlay.addEventListener('click', (event) => { if (meant(event)) close(); });
  let touchStartY = 0;
  let touchMoveY = 0;
  menu.addEventListener('touchstart', (event) => { touchStartY = event.touches[0].clientY; }, { passive: true });
  menu.addEventListener('touchmove', (event) => {
    touchMoveY = event.touches[0].clientY;
    const deltaY = touchMoveY - touchStartY;
    if (deltaY > 0) menu.style.transform = `translateY(${deltaY}px)`;
  }, { passive: true });
  menu.addEventListener('touchend', () => {
    if (touchMoveY - touchStartY > CLOSE_DISTANCE) close();
    else menu.style.transform = '';
    touchStartY = 0;
    touchMoveY = 0;
  });
  menu.addEventListener('click', (event) => {
    const row = event.target.closest('.menu-item');
    if (!row || !meant(event)) return;
    const { action } = row.dataset;
    close();
    setTimeout(() => run(action, event), ACTION_DELAY_MS);
  });
  return { element: menu, close };
}
