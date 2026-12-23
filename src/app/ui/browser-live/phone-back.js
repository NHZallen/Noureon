// The "back" of a phone (the button or the swipe from the edge) puts the big screen of the browser agent back to the card, instead of leaving the conversation (Linear NOU-245). While the screen is open the
// history has one entry more, of the same address; going back takes it and closes the screen, and a screen that is closed another way takes the entry back itself.

// For each window: `mine` (our entry is on top of the history), `skip` (the next "back" is our own), `leave` (what to do when the person goes back).
const states = new WeakMap();
function stateOf(view) {
  let state = states.get(view);
  if (state) return state;
  state = { mine: false, skip: false, leave: null };
  states.set(view, state);
  view.addEventListener('popstate', () => {
    if (state.skip) { state.skip = false; return; }
    if (!state.mine) return;
    state.mine = false;
    const close = state.leave;
    state.leave = null;
    close?.();
  });
  return state;
}

/** The screen is open: `onBack` closes it. */
export function holdBack(view, onBack) {
  if (!view?.history?.pushState) return;
  const state = stateOf(view);
  state.leave = onBack;
  if (state.mine) return;
  try {
    view.history.pushState({ ...(view.history.state || {}), browserScreen: true }, '');
    state.mine = true;
  } catch { /* an address that cannot be kept: "back" leaves as it always did */ }
}

/** The screen is closed. The entry goes a moment later, so that a screen that opens again at once (the stream came back) keeps it. */
export function releaseBack(view) {
  const state = states.get(view);
  if (!state) return;
  state.leave = null;
  if (!state.mine) return;
  setTimeout(() => {
    if (state.leave || !state.mine) return;
    state.mine = false;
    if (!view.history.state?.browserScreen) return;
    state.skip = true;
    view.history.back();
  }, 0);
}
