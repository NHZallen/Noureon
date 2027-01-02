// One action of the model in the person's own browser: the actions of browser-host/cdp-actions.mjs, with what is different here around them.

import { runAction } from '../../browser-host/cdp-actions.mjs';
import { tabOf, targetOf } from './own-browser.js';

const LIMIT_MS = 50_000;
// The model never types a secret into a page here: the person does that themselves. (What is not in this list is refused, whoever asks.)
const ALLOWED = new Set(['upload', 'download', 'navigate', 'wait', 'snapshot', 'screenshot', 'text', 'click', 'hover', 'type', 'press', 'scroll', 'back', 'tabs']);
const TAB_OPS = new Set(['list', 'new', 'activate', 'close', 'reload']);
const EMPTY = /^(about:blank|chrome:\/\/(newtab|new-tab-page(-third-party)?)\/?.*)?$/;

export function createActor({ chrome, browser, scope }) {
  // (A picture and the reading of a page go together: the dots stay until the last look is done.)
  let looking = 0;
  /** Opens an address without taking the page the person was on away from them: that one is only left when the model itself opened it, or when it is empty. */
  async function placeFor(action) {
    if (action.type === 'download' && action.url) return { ...action, tabId: targetOf((await scope.create({ url: 'about:blank', background: true })).id) };
    if (action.type !== 'navigate' || action.tabId) return action;
    const front = scope.front === null ? null : await chrome.tabs.get(scope.front).catch(() => null);
    if (front && (scope.isOwn(front.id) || EMPTY.test(front.url || ''))) return action;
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
      if (looks && (looking -= 1) === 0) await browser.uncover(tabOf(action.tabId) ?? scope.front);
    }
  };
}
