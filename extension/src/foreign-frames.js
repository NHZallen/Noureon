// Windows other extensions put into a page: the menu of a password manager beside a field, a bar of a translator. Chrome does not let one extension work a page that has a window of another one in it ("Cannot access
// a chrome-extension:// URL of different extension"): every look and every click was refused at once, and that on the pages with a login of all things (Allen's trial of 2027-01-03, with 1Password).
//
// So while the model works a page such a window is taken out of it, and it is put back where it was when the work is over, or when the person is asked to do something on the page themselves.

// Runs in the page (each frame of it), in the world of this extension.
function keepAway() {
  const kept = globalThis.noureonForeign;
  if (kept) { kept.look(document); return; }
  const own = chrome.runtime.getURL('');
  const taken = []; // { frame, mark }: the window, and what stands in its place
  const roots = new Set();
  const isForeign = (frame) => /^(chrome-)?extension:\/\//.test(frame.src || '') && !frame.src.startsWith(own);
  const take = (frame) => {
    if (!frame.isConnected || !isForeign(frame)) return;
    const mark = document.createComment('');
    frame.replaceWith(mark);
    taken.push({ frame, mark });
  };
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'attributes') { take(change.target); continue; }
      for (const node of change.addedNodes) {
        if (node.nodeType !== 1) continue;
        look(node);
        // (Put into the page first, and given its inside a moment later.)
        if (node.parentNode === document.body || node.parentNode === document.documentElement) for (const ms of [30, 200, 800]) setTimeout(() => { if (globalThis.noureonForeign) look(node); }, ms);
      }
    }
  });
  const watch = (root) => { if (roots.has(root)) return; roots.add(root); observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] }); };
  function look(top) {
    const all = [top, ...top.querySelectorAll('*')];
    for (const element of all) {
      if (element.localName === 'iframe') { take(element); continue; }
      // (The inside of an element of another extension is closed to the page, not to an extension.)
      const root = element instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(element) : null;
      if (root) { watch(root); look(root); }
    }
  }
  watch(document);
  look(document);
  // (A place that stood ready, and was empty and not to be told from any other element: it is filled when a field is pressed.)
  const again = () => { for (const ms of [0, 40, 120, 300, 700]) setTimeout(() => { if (globalThis.noureonForeign) for (const place of [...document.documentElement.children, ...(document.body?.children || [])]) look(place); }, ms); };
  addEventListener('focusin', again, true);
  globalThis.noureonForeign = {
    look,
    end() { observer.disconnect(); removeEventListener('focusin', again, true); delete globalThis.noureonForeign; for (const { frame, mark } of taken.reverse()) if (mark.isConnected) mark.replaceWith(frame); }
  };
}
const putBack = () => { globalThis.noureonForeign?.end(); };

export function createForeignFrames({ chrome }) {
  const tabs = new Set();
  const inject = (tabId, func) => chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func, injectImmediately: true }).catch(() => {});
  // A page that is loaded anew has none of this.
  chrome.tabs.onUpdated.addListener((tabId, change) => { if (tabs.has(tabId) && change.status) void inject(tabId, keepAway); });
  chrome.tabs.onRemoved.addListener((tabId) => tabs.delete(tabId));
  return {
    /** Out of the page, and kept out while it is worked. */
    async away(tabId) { tabs.add(tabId); await inject(tabId, keepAway); },
    /** Back where they were, in every page it was done in, and in those of `more` (the background page may have been started anew since). */
    async back(more = []) {
      const all = new Set([...tabs, ...more]);
      tabs.clear();
      await Promise.all([...all].map((tabId) => inject(tabId, putBack)));
    }
  };
}

/** What Chrome says when such a window came into the page, or was there before. */
export const isCutOff = (error) => /different extension|Detached while handling|Debugger is not attached/i.test(String(error?.message || error));
