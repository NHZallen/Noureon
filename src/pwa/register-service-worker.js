// The service worker (public/service-worker.js): the application opens without a connection. A new version says nothing (Allen, 2026-12-23): the next visit has it; only when an old page cannot load one of its
// pieces any more is the person asked to reload (stale-chunk-recovery.js).

const LOOK_EVERY_MS = 15 * 60_000;
// (Someone who comes back to the page: the question is one small file, and a reload right after a new version then finds everything here.)
const LOOK_AGAIN_MS = 60_000;

/** Looks for a new version when the person comes back to the page (at most once a minute) and every quarter of an hour: the worker then fetches its files behind the page, and the next visit has them. Nothing is said or changed here. */
export function lookForNewVersions(registration, { windowTarget = globalThis.window, now = Date.now } = {}) {
  const page = windowTarget?.document;
  if (typeof registration?.update !== 'function' || typeof page?.addEventListener !== 'function') return;
  let looked = now();
  const look = () => {
    if (page.visibilityState === 'hidden' || now() - looked < LOOK_AGAIN_MS) return;
    looked = now();
    Promise.resolve(registration.update()).catch(() => {});
  };
  page.addEventListener('visibilitychange', look);
  windowTarget.setInterval?.(look, LOOK_EVERY_MS);
}

export function registerServiceWorker({
  windowTarget = globalThis.window,
  navigatorTarget = globalThis.navigator,
  development = import.meta.env?.DEV === true,
  logger = console
} = {}) {
  if (!navigatorTarget || !('serviceWorker' in navigatorTarget) || development) {
    return;
  }

  const install = () => navigatorTarget.serviceWorker.register('/service-worker.js')
      .then((registration) => {
        logger.log('Service Worker registered:', registration);
        lookForNewVersions(registration, { windowTarget });
        return registration;
      })
      .catch((error) => {
        logger.warn('Service Worker registration failed:', error);
        return null;
      });
  if (windowTarget?.document?.readyState === 'complete') {
    void install();
  } else {
    windowTarget?.addEventListener('load', install, { once: true });
  }

  // What this page has loaded (the files of its language, the pieces it opened) goes into the worker's cache too, so it opens without a connection the next time. They come out of the browser's own cache:
  // nothing is downloaded twice.
  void navigatorTarget.serviceWorker.ready?.then((registration) => {
    const send = () => {
      const urls = (windowTarget?.performance?.getEntriesByType?.('resource') || []).map((entry) => entry.name).filter((name) => /\/assets\/[^?]+\.(?:js|css)$/.test(name));
      registration.active?.postMessage({ type: 'KEEP_ASSETS', urls: [...new Set(urls)] });
    };
    (windowTarget?.setTimeout || setTimeout)(send, 8000);
  }).catch(() => {});
}
