import assert from 'node:assert/strict';
import test from 'node:test';

import { PAGE_OPEN, openPage } from '../../server/browser-page-ready.js';

const OLD = 'https://old.example/';
const NEW = 'https://ads.example/trends';

/** The new page is there from `commit` ms on with `chars(ms)` characters; `load` is when navigate answers (null: never), `fail` the error it ends with. */
function world({ commit = 200, chars = () => 1_200, load = null, fail = null, from = OLD, to = NEW, unreadable = () => false }) {
  let clock = 0;
  const timers = [];
  const at = (ms) => new Promise((resolve) => { timers.push({ ms, resolve }); });
  const tick = (ms) => { clock += ms; for (const timer of timers.splice(0)) { if (timer.ms <= clock) timer.resolve(); else timers.push(timer); } };
  const seen = { left: null, reads: 0 };
  return {
    seen,
    get clock() { return clock; },
    open: (extra = {}) => openPage({
      now: () => clock,
      sleep: async (ms) => { tick(ms); },
      read: async () => { seen.reads += 1; if (unreadable(clock)) throw new Error('context was destroyed'); const there = clock >= commit; return { url: there ? to : from, title: there ? 'New' : 'Old', text: 'x'.repeat(there ? chars(clock) : 5_000) }; },
      navigate: async (left) => { seen.left = left; await at(load ?? Infinity); if (fail) throw fail; return { ok: true, tabId: 'T1', url: to, title: 'Loaded' }; },
      ...extra
    })
  };
}

test('a page that loads within a moment is opened as before: the answer is that of the host', async () => {
  for (const load of [350, 1_400, 2_800]) {
    const page = world({ load });
    assert.deepEqual(await page.open(), { ok: true, tabId: 'T1', url: NEW, title: 'Loaded' });
    assert.ok(page.clock <= load + PAGE_OPEN.everyMs);
    assert.equal(page.seen.left(), false);
  }
});

test('one file that never comes is not waited for once the words are out and quiet', async () => {
  const page = world({});
  assert.deepEqual(await page.open(), { ok: true, url: NEW, title: 'New' });
  assert.ok(page.clock >= PAGE_OPEN.leastMs && page.clock < PAGE_OPEN.leastMs + 500, `${page.clock}`);
  assert.equal(page.seen.left(), true, 'its loading is not started again if it fails later');
});

test('words that are still coming are waited for, a page of few words longer', async () => {
  const growing = world({ chars: (ms) => (ms < 4_000 ? 900 : 2_000) });
  await growing.open();
  assert.ok(growing.clock < 4_000, 'enough and quiet for a while: given');
  const slow = world({ chars: (ms) => 900 + Math.floor(ms / 700) * 300, load: 6_000 });
  await slow.open();
  assert.ok(slow.clock >= 5_900, 'growing all the time: the host decides');
  const frame = world({ commit: 1_000, chars: () => 120 });
  await frame.open();
  assert.ok(frame.clock >= 1_000 + PAGE_OPEN.quietShortMs);
});

test('the old page is never taken for the new one, and an empty new one is not given', async () => {
  const waiting = world({ commit: 9_000, load: 9_000 });
  assert.equal((await waiting.open()).title, 'Loaded');
  const same = world({ from: NEW, load: 5_000 });
  assert.equal((await same.open()).title, 'Loaded', 'the same address opened again: it cannot be told from the old one');
  const empty = world({ chars: () => 0, load: 8_000 });
  assert.equal((await empty.open()).title, 'Loaded');
  const broken = world({ to: 'chrome-error://chromewebdata/', load: 7_000, fail: new Error('could not open the page') });
  await assert.rejects(broken.open(), /could not open the page/);
});

test('a failure of the page is told, a reading that fails while the page is replaced is not one', async () => {
  await assert.rejects(world({ load: 700, fail: new Error('net::ERR_NAME_NOT_RESOLVED') }).open(), /NAME_NOT_RESOLVED/);
  const page = world({ unreadable: (ms) => ms > 100 && ms < 900 });
  assert.equal((await page.open()).url, NEW);
});

test('a page that never comes is not read for ever: after a while only the answer of the host counts', async () => {
  const page = world({ commit: Infinity });
  void page.open();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const { reads } = page.seen;
  assert.ok(reads <= PAGE_OPEN.mostMs / PAGE_OPEN.everyMs + 1, `${reads}`);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(page.seen.reads, reads);
});

test('when the person takes the browser or the reply is stopped, the page is not read any more', async () => {
  const page = world({ load: 2_000 });
  let calls = 0;
  const opened = page.open({ stopped: () => { calls += 1; return calls > 2; }, sleep: async () => {} });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(page.seen.reads <= 2);
  void opened;
});
