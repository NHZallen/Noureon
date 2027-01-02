// An action that goes on when Chrome takes the debugger off the page in the middle of it: the window of a password manager comes the moment a field is pressed (foreign-frames.js), and what was known of the page (its
// objects, its worlds) is gone with the debugger. The action is then done again from its start. What was pressed already is not pressed twice: a form would be sent twice.

import { runAction } from '../../browser-host/cdp-actions.mjs';
import { isCutOff } from './foreign-frames.js';
import { targetOf } from './own-browser.js';

const TIMES = 3;
/** What is said of a page whose debugger was away for a moment: it is not there, or what was known of it is not. */
export const isLost = (error) => isCutOff(error) || /Could not find object|Cannot find (default )?(execution )?context|No node with given id|Could not find node|Cannot attach to/i.test(String(error?.message || error));

export function createSteady({ chrome, browser, scope, run = runAction }) {
  return async function steady(action) {
    for (let time = 1; ; time += 1) {
      const pressed = browser.presses;
      try { return await run(action, browser); } catch (error) {
        if (!isLost(error) || browser.isLetGo || !scope.running) throw error;
        if (['click', 'press'].includes(action.type) && browser.presses !== pressed) {
          const tab = await chrome.tabs.get(scope.front).catch(() => null);
          return { ok: true, tabId: targetOf(scope.front), url: tab?.url || '', title: tab?.title || '' };
        }
        if (time >= TIMES) throw error;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
    }
  };
}
