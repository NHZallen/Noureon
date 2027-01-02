// The person's own Chrome, spoken to like the browser of the server (design: docs/superpowers/specs/2027-01-02-browser-extension-design.md §4). The actions of browser-host/cdp-actions.mjs talk to a browser
// over DevTools; here the same calls are answered with what an extension has: `chrome.debugger` for one tab at a time, `chrome.tabs` for the tabs themselves. So how a page is read, clicked and typed into is the
// same code in both places.
//
// Only the tabs of the task are there for the model (`scope`): the one the person was on when they asked, and those the model opened. The others are not listed, read or touched.

import { createForeignFrames, isCutOff } from './foreign-frames.js';
import { createHands } from './hands.js';
import { resize } from './pictures.js';
import { createPointer } from './pointer.js';

const PROTOCOL = '1.3';
const NEW_TAB = /^(chrome:\/\/(newtab|new-tab-page(-third-party)?)\/?.*|about:blank)?$/;
// A tab somebody opened to go somewhere: a new one, or the front page of a search engine with nothing asked yet. The model goes on in it and opens no other beside it (Allen, 2027-01-03).
const START = /^https?:\/\/((www\.)?google\.[a-z.]{2,6}\/(webhp)?|(www\.)?bing\.com\/|(www\.)?duckduckgo\.com\/|search\.brave\.com\/|(www\.)?ecosia\.org\/|(www\.)?startpage\.com\/)(#.*)?$/;
const asked = (url) => { try { return new URL(url).searchParams.has('q'); } catch { return false; } };
export const isStart = (url = '') => NEW_TAB.test(url) || (START.test(url.replace(/\?[^#]*/, '')) && !asked(url));
const KEPT_EVENTS = 400;
// Where the marked fields are in the window (browser-host/cdp-actions.mjs marks them), also in frames of the same site, with how wide the window is and how fine its dots.
const SECRET_PLACES = `(() => {
  const places = [];
  const walk = (doc, left, top, depth) => {
    for (const field of doc.querySelectorAll('[data-nb-secret]')) { const box = field.getBoundingClientRect(); if (field.value && box.width && box.height) places.push([box.left + left, box.top + top, box.width, box.height].map(Math.round)); }
    if (depth < 5) for (const frame of doc.querySelectorAll('iframe')) { try { const box = frame.getBoundingClientRect(); if (frame.contentDocument) walk(frame.contentDocument, left + box.left + frame.clientLeft, top + box.top + frame.clientTop, depth + 1); } catch { /* another site */ } }
  };
  walk(document, 0, 0, 0);
  return JSON.stringify({ places, across: innerWidth, dots: devicePixelRatio });
})()`;
const WIDEST = 1440;

export const targetOf = (tabId) => `t${tabId}`;
export const tabOf = (targetId) => { const found = /^t(\d+)$/.exec(String(targetId || '')); return found ? Number(found[1]) : null; };

/**
 * `scope` (tab-scope.js) says which tabs belong to the task and which one the model is in. `onDetached(tabId, reason)` hears that Chrome let a tab go: the person pressed Cancel in the bar ("canceled_by_user"),
 * opened the developer tools on it, or closed it.
 */
export function createOwnBrowser({ chrome, scope, onDetached = () => {}, mayHold = () => true }) {
  const attached = new Map(); // tab -> the promise of its attachment
  const frames = new Map(); // the session of a frame of another site -> its tab and what Chrome said of it
  const listeners = new Set();
  let closing = null;
  let letGo = false; // the work is over, or the person took the browser away: nothing is attached again until the next work
  const foreign = createForeignFrames({ chrome });
  // The bar Chrome shows while a tab is worked pushes the page down, and the page comes up again when it goes. It is there as long as anything is attached, so this background page itself is, from the first action
  // to the end of the work: a tab that is let go and taken again in between (a window of another extension, the person's turn) does not move the page (Allen, 2027-01-03).
  let holding = null; // the promise of it: { targetId } or null
  let heldNow = false;
  let presses = 0; // of the mouse and of single keys, so far
  const hold = () => (mayHold() ? holding ||= (async () => {
    const own = (await chrome.debugger.getTargets()).find((target) => target.type === 'worker' && target.url.startsWith(chrome.runtime.getURL('')));
    if (!own) return null;
    await chrome.debugger.attach({ targetId: own.id }, PROTOCOL);
    heldNow = true;
    return { targetId: own.id };
  })().catch(() => null) : null);
  async function unhold() {
    const held = holding;
    holding = null;
    const own = await held;
    if (own) await chrome.debugger.detach(own).catch(() => {});
    heldNow = false;
  }
  const othersBack = async () => foreign.back((await scope.tabs()).map((tab) => tab.id));

  const sourceOf = (sessionId) => {
    const tabId = tabOf(sessionId);
    if (tabId !== null) return { tabId };
    const frame = frames.get(sessionId);
    if (!frame) throw new Error('that part of the page is gone');
    return { tabId: frame.tabId, sessionId };
  };
  // A window of another extension that comes into the page in the middle of an action takes the debugger off it: it is put away, and the command given again.
  async function raw(source, method, params = {}) {
    const before = attached.get(source.tabId);
    try { return await chrome.debugger.sendCommand(source, method, params); } catch (error) {
      if (source.sessionId || letGo || !isCutOff(error)) throw error;
      // (Chrome says why a tab was let go a moment after the command failed: with Cancel, it stays let go.)
      await new Promise((resolve) => setTimeout(resolve, 60));
      if (letGo || !scope.running) throw error;
      if (attached.get(source.tabId) === before) attached.delete(source.tabId);
      await attach(source.tabId);
      await chrome.debugger.sendCommand(source, 'Page.enable').catch(() => {});
      // (What was loading when the tab was let go is not told of any more: nobody is to wait for it.)
      for (const listener of listeners) listener({ method: 'Page.frameStoppedLoading', params: {}, sessionId: targetOf(source.tabId) });
      return chrome.debugger.sendCommand(source, method, params);
    }
  }
  const pointer = createPointer({ run: (tabId, method, params) => raw({ tabId }, method, params), inject: (tabId, func) => chrome.scripting.executeScript({ target: { tabId }, func }) });
  const isSeen = async (tabId) => (await chrome.tabs.get(tabId)).active;
  const hands = createHands({ raw: (tabId, method, params, sessionId) => raw(sessionId ? { tabId, sessionId } : { tabId }, method, params), draw: pointer.draw, isSeen });
  /** The tab of a session, and the session itself when it is that of a frame in it. */
  const placeOf = (sessionId) => { const source = sourceOf(sessionId); return [source.tabId, source.sessionId]; };
  // A picture as large as the window is on the screen, not twice that: a screen with fine dots would make it four times as heavy for the model, with nothing more to be read in it. It is made smaller here,
  // after it was taken: asked for smaller (`clip` with a scale), Chrome draws the page itself at that size for a moment, in front of the person (Allen's recording of 2027-01-02, a screen of 125%).
  // The fields with a secret are covered in the picture, and not on the page: drawn as dots there, they blinked before the eyes of the person at every look (Allen, 2027-01-03). Where they are is asked before
  // and after, as a page may move meanwhile; when it cannot be asked there is no picture.
  async function takePicture(source, params) {
    const measure = async () => {
      const { result } = await raw(source, 'Runtime.evaluate', { expression: SECRET_PLACES, returnByValue: true });
      const told = JSON.parse(result?.value || 'null');
      if (!told) throw new Error('the page could not be measured');
      return told;
    };
    const before = await measure();
    const scale = before.across ? Math.min(1, WIDEST / before.across) / before.dots : 1;
    const taken = await raw(source, 'Page.captureScreenshot', params.format === 'jpeg' ? { ...params, quality: 92 } : params);
    const covers = [...before.places, ...(await measure()).places];
    return scale < 0.99 || covers.length ? { ...taken, data: await resize(taken.data, { type: `image/${params.format || 'png'}`, scale: Math.min(1, scale), quality: (params.quality || 80) / 100, covers, across: before.across }) } : taken;
  }

  chrome.debugger.onEvent.addListener((source, method, params = {}) => {
    if (!attached.has(source.tabId)) return;
    const sessionId = source.sessionId || targetOf(source.tabId);
    const message = { method, params, sessionId };
    if (method === 'Target.attachedToTarget') frames.set(params.sessionId, { tabId: source.tabId, message });
    if (method === 'Target.detachedFromTarget') frames.delete(params.sessionId);
    if (method === 'Page.windowOpen') scope.pageOpens(source.tabId);
    for (const listener of listeners) listener(message);
  });
  const detached = (source, reason) => {
    if (source.sessionId) { frames.delete(source.sessionId); return; }
    if (source.targetId && !source.tabId) { holding = null; heldNow = false; if (reason === 'canceled_by_user') { letGo = true; onDetached(null, reason); } return; }
    // (Also for a tab this page does not know it is attached to: the background page may have been started anew meanwhile.)
    if (!attached.delete(source.tabId) && !scope.has(source.tabId)) return;
    if (reason === 'canceled_by_user') letGo = true;
    pointer.gone(source.tabId);
    hands.forget(source.tabId);
    for (const [id, frame] of frames) if (frame.tabId === source.tabId) frames.delete(id);
    onDetached(source.tabId, reason);
  };
  chrome.debugger.onDetach.addListener(detached);

  async function attach(tabId) {
    if (!attached.has(tabId)) {
      void hold();
      const making = (async () => {
        const tab = await chrome.tabs.get(tabId);
        // An empty new tab is a page of Chrome, which no extension may reach: it becomes an empty page first.
        if (tab.url !== 'about:blank' && NEW_TAB.test(tab.url || tab.pendingUrl || '')) await toBlank(tabId);
        await foreign.away(tabId);
        // (One that came back in between: once more.)
        await chrome.debugger.attach({ tabId }, PROTOCOL).catch(async (error) => { if (!isCutOff(error)) throw error; await foreign.away(tabId); await chrome.debugger.attach({ tabId }, PROTOCOL); });
        // A tab that is not in front draws nothing and many sites then load nothing: told that it is seen, it goes on while the person reads another tab.
        await raw({ tabId }, 'Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
      })();
      attached.set(tabId, making);
      making.catch(() => attached.delete(tabId));
    }
    await attached.get(tabId);
    return targetOf(tabId);
  }
  function toBlank(tabId) {
    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(heard); resolve(); };
      const heard = (id, change, tab) => { if (id === tabId && change.status === 'complete' && tab.url === 'about:blank') done(); };
      const timer = setTimeout(done, 3000);
      chrome.tabs.onUpdated.addListener(heard);
      chrome.tabs.update(tabId, { url: 'about:blank' }).catch(done);
    });
  }
  const infoOf = (tab) => ({
    targetId: targetOf(tab.id), type: 'page', url: tab.url || tab.pendingUrl || '', title: tab.title || '', attached: attached.has(tab.id),
    ...(tab.openerTabId && scope.has(tab.openerTabId) ? { openerId: targetOf(tab.openerTabId) } : {})
  });
  const inScope = (targetId) => {
    const tabId = tabOf(targetId);
    if (tabId === null || !scope.has(tabId)) throw new Error('no such tab');
    return tabId;
  };

  // What DevTools answers for the browser as a whole.
  const BROWSER = {
    'Target.getTargets': async () => ({ targetInfos: (await scope.tabs()).map(infoOf) }),
    'Target.createTarget': async ({ url = 'about:blank', background = false }) => {
      const front = background || url === 'about:blank' || scope.front === null ? null : await chrome.tabs.get(scope.front).catch(() => null);
      if (front && isStart(front.url)) { await chrome.tabs.update(front.id, { url }); return { targetId: targetOf(front.id) }; }
      return { targetId: targetOf((await scope.create({ url, background })).id) };
    },
    'Target.attachToTarget': async ({ targetId }) => ({ sessionId: await attach(inScope(targetId)) }),
    'Target.activateTarget': async ({ targetId }) => { await scope.goTo(inScope(targetId)); return {}; },
    // (Going back from a tab that has no page before it goes to the tab it came from; this one stays for the person. Only `closing` closes.)
    'Target.closeTarget': async ({ targetId }) => { const tabId = inScope(targetId); if (tabId === closing) await chrome.tabs.remove(tabId); return { success: true }; },
    'Target.detachFromTarget': async () => ({})
  };

  async function connect({ onDialog = null, onEvent = null } = {}) {
    const events = [];
    const send = async (method, params = {}, sessionId = undefined, limitMs = 20_000) => {
      if (!sessionId) {
        const own = BROWSER[method];
        if (!own) throw new Error(`${method}: not possible in the person's own browser`);
        return own(params);
      }
      if (params.type === 'mousePressed' || (method === 'Input.dispatchKeyEvent' && /eyDown$/.test(params.type))) presses += 1;
      if (method === 'Input.dispatchMouseEvent') await hands.mouse(sourceOf(sessionId).tabId, params);
      if (method === 'Input.insertText') { const [tabId, frame] = placeOf(sessionId); await hands.type(tabId, params.text, frame); return {}; }
      let timer;
      const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${method} took more than ${limitMs / 1000} s`)), limitMs); });
      try {
        const answer = await Promise.race([(method === 'Page.captureScreenshot' && !params.clip ? takePicture(sourceOf(sessionId), params) : raw(sourceOf(sessionId), method, params)).catch((error) => { throw new Error(`${method}: ${plain(error)}`); }), late]);
        // A tab stays attached between two actions, so Chrome tells of the frames in it only once: who asks later is told again.
        if (method === 'Target.setAutoAttach') for (const { message } of frames.values()) if (message.sessionId === sessionId && !events.includes(message)) events.push(message);
        return answer || {};
      } finally { clearTimeout(timer); }
    };
    const listener = (message) => {
      if (onEvent?.(message) !== false) { events.push(message); if (events.length > KEPT_EVENTS) events.shift(); }
      if (message.method === 'Page.javascriptDialogOpening') onDialog?.(message, send);
    };
    listeners.add(listener);
    return {
      send, events, devtools: null, covers: true, close: () => listeners.delete(listener),
      // (What the actions do for an eye that follows them: cdp-actions.mjs asks for these where there is one.)
      show: (sessionId, objectId) => { const [tabId, frame] = placeOf(sessionId); return hands.show(tabId, objectId, frame); },
      reach: (sessionId, objectId, point) => { const [tabId, frame] = placeOf(sessionId); return hands.reach(tabId, objectId, frame, point); },
      slides: (sessionId) => isSeen(sourceOf(sessionId).tabId).catch(() => false),
      front: async (pages) => pages.find((page) => tabOf(page.targetId) === scope.front) || pages[0]
    };
  }

  return {
    connect,
    /** A work begins. */
    begin() { letGo = false; },
    /** The person is asked to do something on the page: what other extensions show there is theirs again (the next action puts it away). */
    toPerson: () => othersBack(),
    /** Chrome let go of a tab (also called by the tests: the bar of Chrome cannot be pressed there). */
    detached,
    /** The one tab that may be closed now (null: none). */
    set closing(tabId) { closing = tabId; },
    get attached() { return [...attached.keys()]; },
    get presses() { return presses; },
    get isLetGo() { return letGo; },
    get closing() { return closing; },
    /** Whether this background page is attached itself (the bar of Chrome stays as long as it is). */
    get holds() { return Boolean(heldNow); },
    /**
     * Before every look the fields with a secret (a card, a code, a login) are drawn as dots, so that the model never gets them in a picture (browser-host/cdp-actions.mjs). Here the person types in those
     * fields themselves: when the look is over they are as they were.
     */
    async uncover(tabId) {
      if (!attached.has(tabId)) return;
      const expression = "document.documentElement.setAttribute('data-nb-reveal', '')";
      const parts = [{ tabId }, ...[...frames].filter(([, frame]) => frame.tabId === tabId).map(([sessionId]) => ({ tabId, sessionId }))];
      await Promise.all(parts.map((part) => raw(part, 'Runtime.evaluate', { expression }).catch(() => {})));
    },
    /** Nothing keeps the bar of Chrome there any more but a tab that is being worked. */
    unhold,
    /** Nobody is going to do anything for now (the person is waited for, with the panel closed): every tab is let go, and the next action takes it again. */
    async rest() {
      const tabs = [...attached.keys()];
      attached.clear(); frames.clear();
      await Promise.all(tabs.map((tabId) => chrome.debugger.detach({ tabId }).catch(() => {})));
      await unhold();
    },
    /** Lets every tab go: the bar of Chrome disappears. */
    async release() {
      letGo = true;
      const tabs = [...attached.keys()];
      attached.clear(); frames.clear();
      await Promise.all(tabs.map(async (tabId) => { pointer.gone(tabId); await chrome.debugger.detach({ tabId }).catch(() => {}); }));
      await unhold();
      // (And whatever is left from a background page that was started anew in between: nobody else's can be let go from here.)
      const left = (await chrome.debugger.getTargets().catch(() => [])).filter((target) => target.attached);
      await Promise.all(left.map((target) => chrome.debugger.detach(target.tabId ? { tabId: target.tabId } : { targetId: target.id }).catch(() => {})));
      void othersBack();
    }
  };
}

const plain = (error) => { const text = String(error?.message || error); try { return JSON.parse(text).message || text; } catch { return text; } };
