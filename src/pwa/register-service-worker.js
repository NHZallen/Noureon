// The service worker (public/service-worker.js): the application opens without a connection. A new version says nothing (Allen, 2026-12-23): the next visit has it; only when an old page cannot load one of its
// pieces any more is the person asked to reload (stale-chunk-recovery.js).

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
