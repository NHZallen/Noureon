// What the person types in a panel of the side panel (a login, a code, a card) goes into the page from here: from the panel to this background page and into the field, on this computer. The server hears only which
// fields were filled (server/browser-ask.js), and nothing of it is kept: only a login whose page asks for the user name first is held, until the page with the password is there.

import { checkCard } from '../../browser-host/cdp-actions.mjs';

const HELD_MS = 5 * 60_000;
const ACTIONS = {
  login: ({ username, password }) => ({ type: 'fill-login', username, password }),
  code: ({ code }) => ({ type: 'fill-code', code }),
  card: ({ card }) => { const checked = checkCard(card); return checked && { type: 'fill-card', card: checked }; }
};
const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };

export function createFiller({ chrome, browser, scope, runAction, now = Date.now }) {
  const held = new Map(); // the site -> { username, password, until }
  const siteInFront = async () => originOf((scope.front === null ? null : await chrome.tabs.get(scope.front).catch(() => null))?.url);
  async function put(action, origin) {
    const tabId = scope.front;
    try { return await runAction({ ...action, origins: [origin] }, browser); } finally { await browser.uncover(tabId); }
  }
  /** What was typed for a page that had no password field yet goes into the next one of the same site, once. */
  function keep(origin, { username, password }, filled) {
    if (filled?.includes('password')) held.delete(origin); else held.set(origin, { username, password, until: now() + HELD_MS });
  }
  return {
    /** `what`: { kind, origin, … } of the panel. Only into the site the question was about, while it is the page of the work. */
    async fill({ kind, origin, ...typed }) {
      if (!scope.running || !Object.hasOwn(ACTIONS, kind) || !origin || scope.isBlocked(origin) || await siteInFront() !== origin) return { ok: false };
      const action = ACTIONS[kind](typed);
      if (!action) return { ok: false };
      try {
        const { filled = [], missing = [] } = await put(action, origin);
        if (kind === 'login') keep(origin, typed, filled);
        return { ok: true, filled, missing };
      } catch { return { ok: false }; }
    },
    /** The same login again, for the page after the one that asked for the user name only: { ok, filled } (nothing held: nothing filled). */
    async fillHeld() {
      const origin = await siteInFront();
      const login = held.get(origin);
      if (!login || login.until < now()) { held.delete(origin); return { ok: true, filled: [] }; }
      const { filled = [] } = await put(ACTIONS.login(login), origin).catch(() => ({}));
      keep(origin, login, filled);
      return { ok: true, filled };
    },
    forget: () => held.clear()
  };
}
