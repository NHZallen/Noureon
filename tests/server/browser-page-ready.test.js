import assert from 'node:assert/strict';
import test from 'node:test';

import { PAGE_READY, createPageReady, looksEmpty } from '../../server/browser-page-ready.js';

const words = (length) => 'x'.repeat(length);
const page = (length, elements = 5) => ({ text: words(length), elements: Array.from({ length: elements }, (_, ref) => ({ ref })) });

// Longer at every reading, and never enough to go on with.
const growing = (n) => Math.round(n <= 9 ? n * 90 : 810 * 1.12 ** (n - 9));

/** A page whose text has the length `at(ms)`; the clock moves by what is slept and by 40 ms for each reading. */
function world(at, { stopped } = {}) {
  let clock = 0;
  let reads = 0;
  const ready = createPageReady({ sleep: async (ms) => { clock += ms; }, now: () => clock, ...(stopped ? { stopped: () => stopped(clock) } : {}) });
  const read = async () => { reads += 1; clock += 40; const length = at(clock); return length === null ? null : words(length); };
  return { wait: (site, first) => ready.wait(site, first, read), get clock() { return clock; }, get reads() { return reads; }, restart() { clock = 0; reads = 0; } };
}

test('a page whose words are there is given at once: one reading, no pause; a long one is not even read', async () => {
  const ordinary = world(() => 600);
  assert.deepEqual(await ordinary.wait('a.example', page(600)), { again: false, settled: true });
  assert.equal(ordinary.clock, 40);
  const long = world(() => 9_000);
  assert.deepEqual(await long.wait('a.example', page(PAGE_READY.plentyChars)), { again: false, settled: true });
  assert.deepEqual(await long.wait('a.example', { ...page(50), truncated: true }), { again: false, settled: true });
  assert.equal(long.reads, 0);
  const signIn = world(() => 7);
  await signIn.wait('a.example', page(7, 3));
  assert.equal(signIn.clock, 40, 'a small page with fields to fill is not empty');
});

test('text that changes but does not grow (a clock, a carousel) is not waited for', async () => {
  const clock = world((ms) => 600 + (ms % 7));
  assert.deepEqual(await clock.wait('a.example', page(600)), { again: false, settled: true });
  assert.equal(clock.reads, 1);
});

test('an empty page is waited for until its content is out and quiet: the frame first, then the posts', async () => {
  const app = world((ms) => (ms < 700 ? 0 : ms < 1_900 ? 60 : ms < 2_300 ? 600 : 1_800));
  assert.deepEqual(await app.wait('x.example', page(0, 0)), { again: true, settled: true });
  assert.ok(app.clock >= 2_300 + PAGE_READY.quietMs && app.clock < 3_600, `${app.clock}`);
});

test('a page that has enough is given while more is still coming', async () => {
  const feed = world((ms) => ms * 4);
  assert.deepEqual(await feed.wait('x.example', page(0, 0)), { again: true, settled: true });
  assert.ok(feed.clock < 1_500, `${feed.clock}`);
});

test('a site that drew itself once is watched for a moment on its next pages, also when the first look has words', async () => {
  const app = world((ms) => (ms < 500 ? 0 : 1_000));
  await app.wait('x.example', page(0, 0));
  app.restart();
  const next = world((ms) => (ms < 400 ? 300 : 1_500));
  assert.equal((await next.wait('x.example', page(300))).again, false, 'not known yet to this one: given at once');
  const known = world((ms) => (ms < 500 ? 0 : 1_000));
  await known.wait('x.example', page(0, 0));
  const start = known.clock;
  await known.wait('x.example', page(1_000));
  assert.ok(known.clock - start >= PAGE_READY.quietMs, 'known: watched until it is quiet');
  const other = known.clock;
  await known.wait('other.example', page(1_000));
  assert.equal(known.clock - other, 40, 'another site is not');
});

test('a page that stays empty is given up on, and looked at once more (fields and pictures are not in the text)', async () => {
  const canvas = world(() => 0);
  assert.deepEqual(await canvas.wait('map.example', page(0, 0)), { again: true, settled: true });
  assert.ok(canvas.clock >= PAGE_READY.emptyMs && canvas.clock < PAGE_READY.emptyMs + 500);
  const word = world(() => 11);
  await word.wait('b.example', page(11, 0));
  assert.ok(word.clock < PAGE_READY.quietShortMs + 500, 'a page of a few words is not waited for as long');
});

test('it never takes longer than the most, and says when the page was still growing', async () => {
  const slow = world((ms) => growing(Math.floor(ms / 390)));
  assert.deepEqual(await slow.wait('slow.example', page(0, 0)), { again: true, settled: false });
  assert.ok(slow.clock >= PAGE_READY.mostMs && slow.clock < PAGE_READY.mostMs + 500);
});

test('the wait ends when the reply is stopped, when the person takes the browser, and when the page cannot be read', async () => {
  const stopped = world(() => 0, { stopped: (ms) => ms > 600 });
  await stopped.wait('x.example', page(0, 0));
  assert.ok(stopped.clock < 1_100);
  const gone = world(() => null);
  assert.deepEqual(await gone.wait('x.example', page(0, 0)), { again: false, settled: true });
  const failing = createPageReady({ sleep: async () => {} });
  assert.deepEqual(await failing.wait('x.example', page(0, 0), async () => { throw new Error('gone'); }), { again: false, settled: true });
});

test('another, smaller page in its place is news too (a cover that goes, a page that sends the browser on)', async () => {
  const cover = world((ms) => (ms < 300 ? 500 : 90));
  await cover.wait('x.example', page(500));
  const redirected = world(() => 90);
  assert.equal((await redirected.wait('x.example', page(500))).again, true);
});

test('empty is: nearly no words and nothing to act on', () => {
  assert.equal(looksEmpty(page(0, 0)), true);
  assert.equal(looksEmpty(page(150, 1)), true);
  assert.equal(looksEmpty(page(20, 3)), false);
  assert.equal(looksEmpty(page(400, 0)), false);
});

test('a page whose words are in a frame or a web component is not waited for as if it were empty', () => {
  assert.equal(looksEmpty({ elements: [], text: '' }), true);
  assert.equal(looksEmpty({ elements: [], text: '', content: 'words '.repeat(60) }), false);
});
