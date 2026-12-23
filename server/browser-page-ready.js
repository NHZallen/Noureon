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
export const looksEmpty = (page) => (page?.elements?.length || 0) <= 1 && sizeOf(page?.text) < 200;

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
