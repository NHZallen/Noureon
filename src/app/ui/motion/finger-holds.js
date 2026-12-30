// Listeners that may stop a finger (`passive: false`). A phone asks the page before it scrolls anything when one of them is at that point of the screen, and waits for the answer as long as the page is busy; and it
// looks at every element there, also one that lies UNDER what is seen. The message box of the chat has such listeners (holding it to speak), and the lists of the side panels lie over it: they stood still for a
// moment before they followed the finger (NOU-283). So these listeners are off while a panel lies over the chat.
//
// Rule: a listener for `touchstart` or `touchmove` that may stop the finger goes on the smallest element, through here when a panel can lie over it, and never on the document or on anything as large as the screen.

const PANELS = '#sidebar, #history-sidebar';
const watched = new WeakMap();

const isOver = (doc) => {
  const menu = doc.getElementById('sidebar');
  const side = doc.getElementById('history-sidebar');
  return Boolean((menu?.classList.contains('open') && doc.defaultView.innerWidth < 1024) || (side?.classList.contains('visible') && !side.closest('main')?.classList.contains('history-docked')));
};

const watch = (doc) => {
  const state = { over: isOver(doc), holds: new Set() };
  watched.set(doc, state);
  const Observer = doc.defaultView.MutationObserver;
  const panels = [...doc.querySelectorAll(PANELS)];
  if (typeof Observer !== 'function' || !panels.length) return state;
  const observer = new Observer(() => {
    const over = isOver(doc);
    if (over === state.over) return;
    state.over = over;
    for (const hold of state.holds) hold(!over);
  });
  for (const panel of panels) observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
  return state;
};

/** `run` hears `type` ('touchstart', 'touchmove') on `element` and may stop the finger (`preventDefault`), as long as no side panel lies over the chat. */
export function holdFinger(element, type, run) {
  const doc = element.ownerDocument;
  const state = watched.get(doc) || watch(doc);
  const hold = (on) => {
    if (on) element.addEventListener(type, run, { passive: false });
    else element.removeEventListener(type, run);
  };
  state.holds.add(hold);
  if (!state.over) hold(true);
}
