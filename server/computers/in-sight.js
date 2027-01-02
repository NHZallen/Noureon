// In the person's own browser what is read is read there, where they can follow it (Allen, 2027-01-03: the model said that it would look at a story, and nothing was to be seen: the server read it behind their back,
// or the address was opened and nothing was clicked). Once the browser is at work in a reply, a page is not read another way; and on a site the model is on already it goes by what is on the page: an address of that
// site is opened only when it was asked for twice, or given by the person.

export const READ_IT_THERE = 'Not done: you are working in the browser of the user, and what you read is read there, where they can follow it. Click its headline or its link on the page you are on (scroll to find it), or, when it is on another site, open it with browser_open. Then read it, and come back with browser_back.';
export const CLICK_IT_THERE = 'Not done: you are on this site already. Go there the way the user would: click the headline, the link or the menu on the page (scroll to find it, or use the search field of the site). Only when it cannot be found on the page, call browser_open with the same address again.';
const READERS = new Set(['open_page', 'find_in_page']);
// (A model that does not listen is not held up for ever.)
const MOST_READS = 6;
const MOST_OPENS = 3;

const siteOf = (url) => { try { return new URL(String(url)).hostname.replace(/^www\./, ''); } catch { return ''; } };
const isFront = (url) => { try { const { pathname, search } = new URL(String(url)); return pathname === '/' && !search; } catch { return true; } };

/** `said`: the words of the person. `held(calls, { at, atWork })`: call -> what the model is told instead; `at` is the address of the page the model is on, `atWork` whether the browser was used in this reply and is there. */
export function createInSight({ said = '' } = {}) {
  const asked = new Set();
  let reads = 0;
  let opens = 0;
  return {
    held(calls, { at = '', atWork = false } = {}) {
      const held = new Map();
      const readers = atWork && reads < MOST_READS ? calls.filter((call) => READERS.has(call?.name)) : [];
      if (readers.length) reads += 1;
      for (const call of readers) held.set(call, READ_IT_THERE);
      const site = siteOf(at);
      const isHeld = (call) => { const url = String(call?.args?.url || ''); return call?.name === 'browser_open' && site && siteOf(url) === site && !isFront(url) && !asked.has(url) && !said.includes(url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')); };
      const openers = opens < MOST_OPENS ? calls.filter(isHeld) : [];
      if (openers.length) opens += 1;
      for (const call of openers) { asked.add(String(call.args.url)); held.set(call, CLICK_IT_THERE); }
      return held;
    }
  };
}
