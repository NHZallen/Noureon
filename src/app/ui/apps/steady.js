// While a number is being turned (a slider, a stepper, a field), the panel stands still: the program may leave out a line for some values and write it for others, and everything under that line would
// go up and down with every step (Allen's recording of 17:02, 25 December 2026: sixteen jumps in four pulls of a slider).
//   what goes       leaves its place, and comes back into it. A large one only as long as the finger is on the slider; a line for as long as only numbers are turned.
//   what gets lower (a text that needs one line less) keeps its height in the same way.
//   what is turned  stays under the finger: when something above it grows, the chat is scrolled by as much (with some room at its end when it cannot scroll so far). A `+` that was pushed away by
//                   the first press left the next ones to the words beside it.
// Anything else that is pressed (a choice, a button) means to change the panel: then nothing is held.

const TURNED = '.aa-slide, .aa-stepper, .aa-field';
const BLOCKS_IN_FLOW = ['.aa-body', '.aa-card', '.aa-stack'].map((one) => `:is(${one}) > :not(.aa-card, .aa-stack)`).join();
/** What is no higher than this (px) is a line or two: its place can stay empty without being seen. */
const LINE = 56;
/** So long after the last step (ms) the panel goes back up to where it was, when it had been held down. */
const REST = 900;

const scrollerOf = (node) => {
  let near = null; // (one that is not full yet: it scrolls once it has room at its end)
  for (let box = node.parentElement; box && box !== document.body; box = box.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    if (box.scrollHeight > box.clientHeight) return box;
    near ||= box;
  }
  return near || document.scrollingElement;
};

/** Empty room at the end of what scrolls, there until it is not seen any more or the messages change. */
function createRoom(list) {
  let [scroller, box, height, watch] = [null, null, 0, null];
  const end = () => {
    watch?.disconnect();
    scroller?.removeEventListener('scroll', look);
    box?.remove();
    [box, height] = [null, 0];
  };
  function look() { if (box && scroller.scrollHeight - height >= scroller.scrollTop + scroller.clientHeight) end(); }
  return (around, px) => {
    if (!box?.isConnected || scroller !== around) {
      end();
      scroller = around;
      box = document.createElement('div');
      box.setAttribute('aria-hidden', 'true');
      (scroller === document.scrollingElement ? document.body : scroller).append(box);
      scroller.addEventListener('scroll', look, { passive: true });
      if (list()) { watch = new MutationObserver(end); watch.observe(list(), { childList: true }); }
    }
    height += px;
    box.style.height = `${height}px`;
  };
}

export function createSteady(root) {
  let turned = null;
  const away = new Set();
  const floors = new Map(); // block → the height it is held at
  const addRoom = createRoom(() => root.closest('#message-list'));
  let lead = 0; // how far the panel is held down (px): what is above the control got lower, and the chat stands at its start
  let rest = 0;
  const isHeld = () => Boolean(turned?.querySelector('[data-held]'));
  const free = (node) => { floors.delete(node); node.style.minHeight = ''; };
  const leave = (node) => { away.delete(node); node.gone = true; node.dom.remove(); };

  const letGo = () => {
    for (const node of [...away]) if (node.listed || node.dom.offsetHeight > LINE) leave(node);
    for (const [node, height] of [...floors]) {
      node.style.minHeight = '';
      const less = height - node.offsetHeight;
      if (less > 0 && less <= LINE) node.style.minHeight = `${height}px`;
      else floors.delete(node);
    }
  };
  const setLead = (px, slowly = false) => {
    lead = px;
    root.style.transition = slowly ? 'padding-top var(--dur-modal) var(--ease-in-out)' : '';
    root.style.paddingTop = px ? `${px}px` : '';
  };
  const keepInPlace = (moved) => {
    const back = Math.min(lead, Math.max(0, moved));
    if (back) setLead(lead - back);
    const left = moved - back;
    const scroller = left && scrollerOf(root);
    if (!scroller) return;
    const before = scroller.scrollTop;
    scroller.scrollTop = before + left;
    const missing = Math.round(left - (scroller.scrollTop - before));
    if (missing > 0) { addRoom(scroller, before + left + scroller.clientHeight - scroller.scrollHeight); scroller.scrollTop += missing; }
    if (missing < 0) setLead(lead - missing);
  };
  const touch = (event) => { turned = event.target.closest?.(TURNED) || null; };
  for (const name of ['pointerdown', 'keydown', 'input']) root.addEventListener(name, touch, true);
  // (After the slider itself has heard of it.)
  for (const name of ['pointerup', 'pointercancel']) root.addEventListener(name, () => setTimeout(() => { if (!isHeld()) letGo(); }), true);
  // Pressing quickly is no double click that selects the words beside it.
  root.addEventListener('mousedown', (event) => { if (event.detail > 1 && event.target.closest?.('button, .aa-rail, .aa-touch')) event.preventDefault(); });

  return {
    /** Whether a block the program leaves out now leaves its place empty. (`listed`: one of a list that has become shorter, not a line that comes and goes.) */
    keeps: (node) => Boolean(turned) && node.dom instanceof HTMLElement && (isHeld() || (!node.listed && node.dom.offsetHeight <= LINE)),
    goes(node) { away.add(node); node.dom.classList.add('aa-away'); },
    comesBack(node) { away.delete(node); node.dom.classList.remove('aa-away'); },
    leave,
    isAway: (node) => away.has(node),
    /** Draws a new picture of the panel (`draw`). */
    during(draw) {
      if (!turned?.isConnected) { [...floors.keys()].forEach(free); if (lead) setLead(0, true); draw(); return; }
      if (isHeld()) for (const node of root.querySelectorAll(BLOCKS_IN_FLOW)) if (!node.classList.contains('aa-away')) floors.set(node, node.offsetHeight);
      const top = turned.getBoundingClientRect().top;
      for (const [node, height] of floors) if (node.isConnected) node.style.minHeight = `${height}px`; else floors.delete(node);
      draw();
      const moved = turned.isConnected ? Math.round(turned.getBoundingClientRect().top - top) : 0;
      if (moved) keepInPlace(moved);
      clearTimeout(rest);
      if (lead) rest = setTimeout(function up() { if (isHeld()) rest = setTimeout(up, REST); else setLead(0, true); }, REST);
    }
  };
}
