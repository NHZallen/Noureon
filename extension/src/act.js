// One action of the model in the person's own browser: the actions of browser-host/cdp-actions.mjs, with what is different here around them.

import { runAction } from '../../browser-host/cdp-actions.mjs';
import { isStart, tabOf, targetOf } from './own-browser.js';

const LIMIT_MS = 50_000;
// What is not in this list is refused, whoever asks: a code and a card come only from the person, in the panel (filler.js); from the server only a login they saved.
const ALLOWED = new Set(['fill-login', 'fill-held', 'upload', 'download', 'navigate', 'wait', 'snapshot', 'screenshot', 'text', 'click', 'hover', 'type', 'press', 'scroll', 'back', 'tabs']);
const TAB_OPS = new Set(['list', 'new', 'activate', 'close', 'reload']);

export function createActor({ chrome, browser, scope, filler }) {
  // (A picture and the reading of a page go together: the dots stay until the last look is done.)
  let looking = 0;
  /** Opens an address without taking the page the person was on away from them: that one is only left when the model itself opened it, or when there is nothing on it yet. */
  async function placeFor(action) {
    if (action.type === 'download' && action.url) return { ...action, tabId: targetOf((await scope.create({ url: 'about:blank', background: true })).id) };
    if (action.type !== 'navigate' || action.tabId) return action;
    const front = scope.front === null ? null : await chrome.tabs.get(scope.front).catch(() => null);
    if (front && (scope.isOwn(front.id) || isStart(front.url))) return action;
    const made = await scope.create({ url: 'about:blank' });
    return { ...action, tabId: targetOf(made.id) };
  }
  return async function act(action) {
    if (!ALLOWED.has(action?.type) || (action.type === 'tabs' && !TAB_OPS.has(action.op))) return { ok: false, error: 'not possible in the browser of the person' };
    if (!scope.running) return { ok: false, error: 'the task is over', code: 'gone' };
    // (The server refuses these as well; here it holds whoever asks.)
    const at = action.type === 'navigate' || (action.type === 'download' && action.url) ? action.url : action.type === 'tabs' || action.type === 'back' ? '' : (await chrome.tabs.get(tabOf(action.tabId) ?? scope.front).catch(() => null))?.url;
    if (at && scope.isBlocked(at)) return { ok: false, error: 'the user does not want this site to be worked on' };
    // A tab the person had open is theirs: the model does not close it.
    if (action.type === 'tabs' && action.op === 'close' && !scope.isOwn(Number(String(action.tabId || '').slice(1)))) return { ok: false, error: 'this tab was opened by the user, so it stays open' };
    if (['click', 'press', 'type'].includes(action.type)) scope.clicked();
    if (action.type === 'tabs' && action.op === 'close') browser.closing = tabOf(action.tabId);
    if (action.type === 'fill-held') return filler.fillHeld();
    const looks = action.type === 'snapshot' || action.type === 'screenshot';
    if (looks) looking += 1;
    let placedAt = null;
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false, error: 'the action took more than 50 s' }), LIMIT_MS); });
    try {
      return await Promise.race([placeFor(action).then((placed) => { placedAt = tabOf(placed.tabId); return runAction(placed, browser); }), late]);
    } catch (error) {
      return { ok: false, error: String(error?.message || error).slice(0, 300) };
    } finally {
      clearTimeout(timer);
      // (A file by its address is fetched in a tab of its own, which then has nothing to show.)
      if (action.type === 'download' && action.url && placedAt !== null) await chrome.tabs.remove(placedAt).catch(() => {});
      if (action.type === 'fill-login' || (looks && (looking -= 1) === 0)) await browser.uncover(tabOf(action.tabId) ?? scope.front);
    }
  };
}
