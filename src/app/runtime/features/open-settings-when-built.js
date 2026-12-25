// Opening the settings page: the page is built first (setup), then shown. The first open builds a part of it only after a module has
// loaded; the opener waits for that a moment, so the page is not rebuilt while it slides in (which made it flicker), and no longer than
// `waitMs` so a slow network never leaves a tap with nothing happening.

/**
 * Builds the page ahead, when the page is idle a few seconds after it opened, so the first open finds it built (on a phone the module of
 * the account part may take longer than the opener is willing to wait, and what is built while the page is on screen shows as a white flash).
 */
/** Returns a function that builds it now, if it is not built yet. */
export function prepareWhenIdle({ setup, delayMs = 4000, schedule = (callback, ms) => setTimeout(callback, ms), requestIdle = globalThis.requestIdleCallback?.bind(globalThis) }) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    try {
      Promise.resolve(setup()).catch(() => {});
    } catch {
      // The page is built when it is opened, as before.
    }
  };
  schedule(() => {
    if (typeof requestIdle === 'function') requestIdle(run, { timeout: 8000 });
    else run();
  }, delayMs);
  return run;
}

export async function openWhenBuilt({ setup, show, waitMs = 500, schedule = (callback, ms) => setTimeout(callback, ms) }) {
  // (Whatever goes wrong while it is built, a press on the button opens it.)
  try {
    const built = setup();
    if (built && typeof built.then === 'function') {
      await Promise.race([built, new Promise((resolve) => schedule(resolve, waitMs))]);
    }
  } catch (error) {
    console.error('The settings could not be built in full:', error);
  }
  show();
}

/**
 * Both together, for the app: what the settings are made from is loaded soon after the page is there; the page itself is built when nothing else is done, or behind the left menu once that has come in
 * (their button is in it). Once a person has opened them they are not built ahead any more: that put new fields in the place of the one that is typed in.
 */
export function createSettingsOpener({ setup, show, schedule = (callback, ms) => setTimeout(callback, ms), idle = prepareWhenIdle }) {
  let opened = false;
  const build = idle({ setup: () => (opened ? null : setup({ keepOpen: true })) });
  schedule(() => { if (!opened) setup({ loadOnly: true }); }, 700);
  return {
    menuOpens: () => { schedule(build, 380); },
    open: (shown = show) => {
      opened = true;
      return openWhenBuilt({ setup, show: shown });
    }
  };
}
