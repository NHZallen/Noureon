// When a page that was just opened can be shown to the model (NOU-246, 2026-12-23). A page is "loaded" as soon as its files are in; a site that draws its content by script (X, most web apps) is still empty
// then, so the model was given an empty page and spent a whole turn on browser_wait: 11 of the 12 pages of one task. Here the server waits for the content itself.
//
// It must not make an ordinary page slower: a page whose words are there at the first look, and are not growing, is given at once. Only a page that was seen empty or growing is waited for, until it
// has been quiet for a moment; a site that did so once is known to draw itself for the rest of the reply. What is compared is how much text there is, not which: a clock or a carousel never stops changing.

export const PAGE_READY = Object.freeze({
  // Between two readings of the text.
  everyMs: 350,
  // With this much text there is enough to go on with, whatever else is still coming.
  plentyChars: 3_500,
  // A page with fewer words than this is waited for longer: what is there may be only the frame around the content (the menu, the sign-in box).
  shortChars: 800,
  quietMs: 600,
  quietShortMs: 1_500,
  // An empty page that stays empty is given up on after this (the page may really have no text: a map, a canvas); one with a few words ("Loading…", or a page that has no more) after `quietShortMs`.
  emptyMs: 3_000,
  // The most a page is waited for.
  mostMs: 7_000
});

const sizeOf = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().length;
// (On a page with nearly no words a few more are news: a small sign-in form.)
const grew = (before, after) => after > before + (before < 80 ? 10 : Math.max(80, before * 0.1));
/** Nothing to act on and nearly no words: the content is not out yet. */
// (`content` has the words of frames and web components too, which are not in the plain text: such a page is not waited for as if it were empty.)
export const looksEmpty = (page) => (page?.elements?.length || 0) <= 1 && Math.max(sizeOf(page?.text), sizeOf(page?.content)) < 200;

/**
 * `stopped()` is true when the reply was stopped, or the person holds the browser. Times are counted by the clock and by what was slept, whichever is more.
 */
export function createPageReady({ stopped = () => false, sleep, now = Date.now, limits = PAGE_READY }) {
  const drawnSites = new Set();

  /**
   * After the first look (`page`) at a page of `site`: waits until its content is out. `read()` gives the text of the page now (null or a failure ends the wait).
   * { again: the page shows something else now than in that look, settled: false when it was still growing at the end }.
   */
  async function wait(site, page, read) {
    let size = sizeOf(page?.text);
    if (page?.truncated || size >= limits.plentyChars) return { again: false, settled: true };
    let empty = looksEmpty(page);
    // Waited for: a page that is empty, one of a site that draws itself, and (below) one that is seen growing.
    let drawn = empty || drawnSites.has(site);
    let again = false;
    let slept = 0;
    const startedAt = now();
    const passed = () => Math.max(slept, now() - startedAt);
    let grewAt = 0;
    for (;;) {
      if (stopped()) return { again, settled: true };
      // The first reading comes right after the look (which took its own time), the next ones after a pause.
      const text = await Promise.resolve(read()).catch(() => null);
      if (text === null || text === undefined) return { again, settled: true };
      const here = sizeOf(text);
      // (Much less than before is another page: a cover, or a page that sent the browser on.)
      if (grew(size, here) || here < size / 2) {
        again = true;
        drawn = true;
        empty = false;
        grewAt = passed();
        drawnSites.add(site);
        size = here;
      }
      if (!drawn || size >= limits.plentyChars) return { again, settled: true };
      const quietFor = empty && size === 0 ? limits.emptyMs : size < limits.shortChars ? limits.quietShortMs : limits.quietMs;
      // (An empty page is looked at once more at the end: fields and pictures are not in the text.)
      if (passed() - grewAt >= quietFor) return { again: again || empty, settled: true };
      if (passed() >= limits.mostMs) return { again, settled: false };
      await sleep(limits.everyMs);
      slept += limits.everyMs;
    }
  }

  return { wait };
}

// How long a page is given to finish by itself, and when it is not waited for any more. The host answers `navigate` when every file of the page is in, or after 15 s: one advertisement that never comes cost
// 15 s on each page of a site full of them, while the words were there after a moment (NOU-246). A page that is done within `leastMs` is opened exactly as before (its pictures are in, too).
export const PAGE_OPEN = Object.freeze({ everyMs: 350, leastMs: 3_000, shortChars: 800, quietMs: 1_000, quietShortMs: 3_000, mostMs: 20_000 });

/**
 * Opens a page: the answer of `navigate(left)`, or, when the page is still loading after a while but its words are out and quiet, what `read()` ({ url, title, text }) says of it. `left()` is true from then
 * on: a page that was left loading is not opened again when its loading fails. The page is the new one when its address is another than at the first reading; an address that does not change (the same page
 * opened again) is waited for as before.
 */
export async function openPage({ navigate, read, stopped = () => false, sleep, now = Date.now, limits = PAGE_OPEN }) {
  let left = false;
  let end = null;
  const going = Promise.resolve(navigate(() => left)).then((result) => ({ result, error: null }), (error) => ({ result: null, error })).then((value) => { end = value; return value; });
  const startedAt = now();
  let slept = 0;
  const passed = () => Math.max(slept, now() - startedAt);
  let from = null;
  let moved = false;
  let size = 0;
  let changedAt = 0;
  // (After `mostMs` only the answer of the host counts: it has a limit of its own.)
  while (!end && !stopped() && passed() < limits.mostMs) {
    // (A page that is just being replaced cannot be read: that is no failure, it is read again.)
    const here = await Promise.race([going.then(() => null), Promise.resolve(read()).catch(() => null)]);
    if (end || stopped()) break;
    if (here?.url) {
      from ??= here.url;
      const length = sizeOf(here.text);
      if (moved ? grew(size, length) || length < size / 2 : here.url !== from && /^https?:/i.test(here.url)) {
        moved = true;
        size = length;
        changedAt = passed();
      }
      if (moved && size > 0 && passed() >= limits.leastMs && passed() - changedAt >= (size < limits.shortChars ? limits.quietShortMs : limits.quietMs)) {
        left = true;
        return { ok: true, url: here.url, title: here.title || '' };
      }
    }
    await Promise.race([going, sleep(limits.everyMs)]);
    slept += limits.everyMs;
  }
  const { result, error } = await going;
  if (error) throw error;
  return result;
}
