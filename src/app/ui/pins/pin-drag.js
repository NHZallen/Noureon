// Putting the pinned things in another order by hand (pins.js): a row within its kind, or a whole kind by its name. With a mouse it is dragged at once; with a finger it is held for a moment first, so that the list
// still scrolls, and held longer without moving it opens its menu as everywhere in the left menu.

const HOLD_MS = 260;
const SLOP = 7;
const MOVE = { duration: 170, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
const EDGE = 44;

/** deps: document, keep(order), read() (the order as it stands on the page). Returns { holding }. */
export function startPinDrag({ document, keep, read }) {
  const win = document.defaultView;
  const state = { holding: false };
  let hand = null;

  const boxOf = (target) => {
    const kind = target.closest?.('.pins-kind');
    if (kind) return kind.parentElement;
    return target.closest?.('.pins-item') || null;
  };
  const scroller = () => document.getElementById('pins-section')?.closest('.scroll-area') || null;

  /** It leaves its place and follows the hand. */
  const lift = () => {
    const { node } = hand;
    const area = scroller();
    hand.held = true;
    state.holding = true;
    hand.area = area;
    hand.scrolled = area?.scrollTop || 0;
    // (What is held is not to scroll the list too: the list has nothing to scroll by hand meanwhile. A listener that may stop the finger did that before, and with one the phone asks the page before it scrolls
    // and the list stood still while the page was busy.)
    if (hand.touch && area) area.style.overflowY = 'hidden';
    hand.all = [...node.parentElement.children].filter((one) => one.classList.contains(node.classList[0]));
    hand.boxes = hand.all.map((one) => { const { top, height } = one.getBoundingClientRect(); return { top, height }; });
    hand.from = hand.at = hand.all.indexOf(node);
    node.classList.add('is-held');
    document.documentElement.classList.add('is-arranging-pins');
  };
  const move = () => {
    if (!hand?.held) return;
    const { node, all, boxes, from, area } = hand;
    const by = hand.y - hand.start + ((area?.scrollTop || 0) - hand.scrolled);
    const own = boxes[from];
    const first = boxes[0].top - own.top;
    const last = boxes.at(-1).top + boxes.at(-1).height - own.top - own.height;
    const shift = Math.min(Math.max(by, first - 10), last + 10);
    node.style.transform = `translateY(${shift}px)`;
    const [top, bottom] = [own.top + shift, own.top + own.height + shift];
    // (It takes the place of those it covers by more than a half.)
    let at = from;
    boxes.forEach((box, index) => { const half = box.top + box.height / 2; if (index < from && top < half) at = Math.min(at, index); if (index > from && bottom > half) at = Math.max(at, index); });
    hand.at = at;
    const gap = boxes.length > 1 ? Math.max(0, boxes[1].top - boxes[0].top - boxes[0].height) : 0;
    all.forEach((one, index) => {
      if (one === node) return;
      const away = index > from && index <= at ? -(own.height + gap) : index < from && index >= at ? own.height + gap : 0;
      one.style.transform = away ? `translateY(${away}px)` : '';
    });
  };
  const roll = () => {
    if (!hand?.held) return;
    const box = hand.area?.getBoundingClientRect();
    if (box) {
      const over = hand.y < box.top + EDGE ? hand.y - box.top - EDGE : hand.y > box.bottom - EDGE ? hand.y - box.bottom + EDGE : 0;
      if (over) { hand.area.scrollTop += Math.max(-12, Math.min(12, over / 3)); move(); }
    }
    hand.frame = win.requestAnimationFrame(roll);
  };

  const end = (cancelled = false) => {
    if (!hand) return;
    const done = hand;
    hand = null;
    win.clearTimeout(done.timer);
    win.cancelAnimationFrame(done.frame || 0);
    if (!done.held) return;
    const { node, all, from } = done;
    if (done.touch && done.area) done.area.style.overflowY = '';
    const at = cancelled || !done.moved ? from : done.at;
    const tops = new Map(all.map((one) => [one, one.getBoundingClientRect().top]));
    for (const one of all) one.style.transform = '';
    if (at !== from) { if (at > from) all[at].after(node); else all[at].before(node); }
    node.classList.remove('is-held');
    document.documentElement.classList.remove('is-arranging-pins');
    if (done.moved) {
      // (From where each was seen to where it is now.)
      for (const one of all) { const gap = tops.get(one) - one.getBoundingClientRect().top; if (Math.abs(gap) > 0.5) one.animate?.([{ transform: `translateY(${gap}px)` }, { transform: 'none' }], MOVE); }
      // The click that ends the drag is not a press on the row.
      const swallow = (event) => { event.stopPropagation(); event.preventDefault(); };
      win.addEventListener('click', swallow, { capture: true, once: true });
      win.setTimeout(() => win.removeEventListener('click', swallow, true), 60);
    }
    state.holding = false;
    if (at !== from) win.setTimeout(() => keep(read()), MOVE.duration);
  };

  document.addEventListener('pointerdown', (event) => {
    if (event.button || hand || event.target.closest?.('button.chat-options-btn, .astras-options-btn, .folder-options-btn, .sp-side-more')) return;
    const node = event.target.closest?.('#pins-list') && boxOf(event.target);
    if (!node) return;
    hand = { node, id: event.pointerId, x: event.clientX, start: event.clientY, y: event.clientY, touch: event.pointerType !== 'mouse', held: false, moved: false, timer: null, frame: 0 };
    if (hand.touch) hand.timer = win.setTimeout(() => { if (hand && node.parentElement.children.length > 1) lift(); }, HOLD_MS);
  }, { passive: true });
  const follow = (x, y) => {
    hand.y = y;
    const far = Math.hypot(x - hand.x, y - hand.start) > SLOP;
    if (!hand.held) {
      if (!far) return;
      if (hand.touch || hand.node.parentElement.children.length < 2) { end(); return; }
      lift();
    }
    if (far && !hand.moved) { hand.moved = true; hand.frame = win.requestAnimationFrame(roll); }
    if (hand.moved) move();
  };
  // (A finger is followed by its touches: a browser that takes a move for a scroll tells no more of the pointer, `pointercancel`, but goes on telling of the touch.)
  const isOf = (event) => hand && hand.id === event.pointerId && !(hand.touch && hand.held);
  document.addEventListener('pointermove', (event) => { if (isOf(event)) follow(event.clientX, event.clientY); }, { passive: true });
  document.addEventListener('pointerup', (event) => { if (isOf(event)) end(); }, { passive: true });
  document.addEventListener('pointercancel', (event) => { if (isOf(event)) end(true); }, { passive: true });
  const touchHeld = () => Boolean(hand?.touch && hand.held);
  document.addEventListener('touchmove', (event) => { const [touch] = event.touches; if (touchHeld() && touch) follow(touch.clientX, touch.clientY); }, { passive: true });
  document.addEventListener('touchend', () => { if (touchHeld()) end(); }, { passive: true });
  document.addEventListener('touchcancel', () => { if (touchHeld()) end(true); }, { passive: true });
  // (A menu that opened over it while it was only held: it is let go of.)
  document.addEventListener('contextmenu', () => { if (hand && !hand.moved) end(true); });
  return state;
}
