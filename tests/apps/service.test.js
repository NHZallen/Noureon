import assert from 'node:assert/strict';
import test from 'node:test';

import { createRoomClient } from '../../src/app/ui/apps/room/room-client.js';
import { createPageWorker } from '../../src/app/ui/apps/room/room-in-page.js';
import { createRoomService } from '../../src/app/ui/apps/room/room-service.js';
import { find, loadEngine } from './helpers.js';

/** The worker and the page's side of it in one place, with a clock the test turns. */
function together({ silent = false, logger = console } = {}) {
  let time = 0;
  const timers = new Map();
  let count = 0;
  const clock = {
    setTimer: (fn, ms) => { count += 1; timers.set(count, { fn, at: time + ms }); return count; },
    clearTimer: (id) => timers.delete(id),
    now: () => time
  };
  const pass = async (ms) => {
    const end = time + ms;
    for (;;) {
      const next = [...timers.entries()].filter(([, one]) => one.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      time = Math.max(time, next[1].at);
      timers.delete(next[0]);
      next[1].fn();
      await new Promise((resolve) => setImmediate(resolve));
    }
    time = end;
  };
  const workers = [];
  const inPage = [];
  const client = createRoomClient({
    createInPage: () => {
      const rooms = createPageWorker({ load: async () => ({ startRooms: (post) => createRoomService({ loadEngine, post, setTimer: clock.setTimer, clearTimer: clock.clearTimer, now: clock.now }) }) });
      inPage.push(rooms);
      return rooms;
    },
    createWorker: () => {
      const worker = { stopped: false, terminate() { this.stopped = true; } };
      // Only the clocks of the apps are the test's; the engine's own limit of time is the real one.
      const service = createRoomService({ loadEngine, post: (message) => { if (!worker.stopped && !silent) queueMicrotask(() => worker.onmessage({ data: structuredClone(message) })); }, setTimer: clock.setTimer, clearTimer: clock.clearTimer, now: clock.now });
      worker.postMessage = (message) => { if (!worker.stopped && !worker.dead) void service.take(structuredClone(message)); };
      workers.push(worker);
      return worker;
    },
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    now: clock.now,
    logger
  });
  /** The phone is put away: nothing runs, and the clock stands somewhere else when it wakes up. */
  const sleep = (ms) => { time += ms; };
  return { client, pass, sleep, workers, inPage };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('an app is opened, pressed and closed', async () => {
  const { client } = together();
  let tree = null;
  const app = await client.open('const [n, setN] = useState(1);\n<Card><Big value={n} /><Button onClick={() => { setN(n + 1); sound(440, 100); }}>+</Button></Card>', { language: 'en', onDraw: (next) => { tree = next; } });
  assert.equal(app.ok, true);
  assert.deepEqual(app.makes, ['n', 'setN']);
  const wishes = [];
  await app.room.press(find(app.tree, 'Button').p.onClick);
  assert.equal(find(tree, 'Big').p.value, 2);
  assert.deepEqual(wishes, []);
  // Two presses at once: the second waits for the first and counts on from it.
  await Promise.all([app.room.press(find(tree, 'Button').p.onClick), app.room.press(find(tree, 'Button').p.onClick)]);
  assert.equal(find(tree, 'Big').p.value, 4);
  app.room.close();
  assert.equal(client.size, 0);
  await app.room.press(find(tree, 'Button').p.onClick); // nothing happens, and nothing hangs
});

test('of a finger that moves only the last place is sent', async () => {
  const { client } = together();
  const seen = [];
  const app = await client.open('const [n, setN] = useState(0);\n<Slider value={n} onChange={setN} />', { onDraw: (tree) => seen.push(find(tree, 'Slider').p.value) });
  const to = find(app.tree, 'Slider').p.onChange;
  await Promise.all([1, 2, 3, 4, 5].map((value) => app.room.follow(to, value)));
  assert.deepEqual(seen, [1, 5]);
});

test('time passes, slower when the app is out of sight, and the program is told how long it was', async () => {
  const { client, pass } = together();
  const seen = [];
  const app = await client.open('const [ms, setMs] = useState(0);\nuseTick((passed) => setMs(ms + passed), ms < 5000 ? 100 : null);\n<Big value={Math.round(ms)} />', { onDraw: (tree) => seen.push(find(tree, 'Big').p.value) });
  await pass(1000);
  await settle();
  assert.ok(seen.length >= 9 && seen.at(-1) >= 900, `${seen.length} pictures, ${seen.at(-1)}`);
  app.room.pace(true);
  const before = seen.length;
  await pass(3000);
  await settle();
  assert.ok(seen.length - before <= 4, 'about once a second');
  assert.ok(seen.at(-1) >= 3000);
  await pass(5000);
  await settle();
  const last = seen.length;
  await pass(5000);
  assert.equal(seen.length, last, 'a clock that was stopped stays still');
});

test('wishes reach the page, only from a press', async () => {
  const { client } = together();
  const wishes = [];
  const app = await client.open('sound(100);\nask("now");\n<Button onClick={() => { sound(440, 100, 5); say("bonjour", "fr-FR"); copy("x"); ask("is this right?"); }}>go</Button>', { onWish: (wish) => wishes.push(wish) });
  await app.room.press(find(app.tree, 'Button').p.onClick);
  assert.deepEqual(wishes, [{ sound: [440, 100, 5] }, { say: ['bonjour', 'fr-FR'] }, { copy: 'x' }, { ask: 'is this right?' }]);
});

test('nothing is said in the name of the person unless they pressed', async () => {
  const { client, pass } = together();
  const wishes = [];
  const app = await client.open('const [n, setN] = useState(0);\nuseTick(() => { ask("from a clock"); copy("from a clock"); sound(300); }, 100);\n<Card><Slider value={n} onChange={(v) => { setN(v); ask("from a slider"); }} /><Button onClick={() => { ask("one"); ask("two"); }}>go</Button></Card>', { onWish: (wish) => wishes.push(wish) });
  await pass(250);
  await settle();
  await app.room.follow(find(app.tree, 'Slider').p.onChange, 5);
  assert.ok(wishes.length > 0 && wishes.every((wish) => wish.sound), JSON.stringify(wishes));
  wishes.length = 0;
  await app.room.press(find(app.tree, 'Button').p.onClick);
  assert.deepEqual(wishes, [{ ask: 'one' }]);
});

test('an app that cannot be shown says what was wrong', async () => {
  const { client } = together();
  const tell = async (code) => { const { ok, step, empty, needs, makes } = await client.open(code); return { ok, step, empty, needs, makes }; };
  assert.deepEqual(await tell('const x = ;'), { ok: false, step: 'compile', empty: false, needs: [], makes: [] });
  assert.deepEqual(await tell('const y = 1;\n<Text>{x + y}</Text>'), { ok: false, step: 'names', empty: false, needs: ['x'], makes: ['y'] });
  assert.equal((await tell('const words = ["a"];')).empty, true, 'the beginning of an app that was given up');
  assert.equal((await tell('<Card><Button onClick={() => { throw new Error("no"); }}>x</Button></Card>')).step, 'press Button');
});

test('a step that breaks is taken back, and the app goes on', async () => {
  const { client } = together();
  const told = [];
  let tree = null;
  // Breaks only after more presses than the check makes, half way through changing two things.
  const app = await client.open('const [n, setN] = useState(0);\nconst [m, setM] = useState(0);\n<Card><Big value={n} /><Button onClick={() => { setN(n + 1); if (n === 200) throw new Error("no"); }}>+</Button><Big value={m} /><Button onClick={() => setM(m + 1)}>other</Button></Card>', { onDraw: (next) => { tree = next; }, onBreak: (lost) => told.push(lost ? 'lost' : 'broke') });
  tree = app.tree;
  for (let i = 0; i < 200; i += 1) await app.room.press(find(tree, 'Button').p.onClick);
  assert.deepEqual(told, []);
  await app.room.press(find(tree, 'Button').p.onClick);
  assert.deepEqual(told, ['broke']);
  assert.equal(find(tree, 'Big').p.value, 200, 'what was changed before it broke is taken back');
  await app.room.press(find(tree, 'Button', 1).p.onClick);
  assert.deepEqual([find(tree, 'Big').p.value, find(tree, 'Big', 1).p.value], [200, 1]);
});

test('a picture the page cannot draw does not hold up the app', async () => {
  const said = [];
  const { client } = together({ logger: { error: (...words) => said.push(words[0]) } });
  let draws = 0;
  const app = await client.open('const [n, setN] = useState(0);\n<Card><Big value={n} /><Button onClick={() => setN(n + 1)}>+</Button></Card>', { onDraw: () => { draws += 1; throw new TypeError('an older browser'); } });
  const to = find(app.tree, 'Button').p.onClick;
  await app.room.press(to);
  await app.room.press(to);
  assert.equal(draws, 2);
  assert.equal(said.length, 2);
});

test('a worker that never says a word is stopped, and the next app has its room in the page', async () => {
  const quiet = together({ silent: true });
  const opening = quiet.client.open('<Text>x</Text>');
  await quiet.pass(60_000);
  assert.equal((await opening).ok, false);
  assert.equal(quiet.workers[0].stopped, true);
  void quiet.client.open('<Text>y</Text>');
  assert.deepEqual([quiet.workers.length, quiet.inPage.length], [1, 1]);
});

test('a phone that was put away for an hour does not lose its apps', async () => {
  const quiet = together({ silent: true });
  void quiet.client.open('<Text>x</Text>');
  quiet.sleep(3_600_000);
  await quiet.pass(1000);
  assert.equal(quiet.workers[0].stopped, false, 'the worker slept as well and gets its time once more');
  await quiet.pass(60_000);
  assert.equal(quiet.workers[0].stopped, true);
});

test('a panel gives what was set in it, and opens with it again; what does not fit any more is left out', async () => {
  const { client } = together();
  const code = 'const [n, setN] = useState(1);\n<Card><Big value={n.toFixed(0)} /><Button onClick={() => setN(n + 1)}>+</Button></Card>';
  const app = await client.open(code, { language: 'en' });
  await app.room.press(find(app.tree, 'Button').p.onClick);
  const [kept, same] = await Promise.all([app.room.keep(), app.room.keep()]);
  assert.deepEqual(kept.cells, { '': { 0: 2 } });
  assert.deepEqual(same, kept);
  const later = await client.open(code, { language: 'en', kept });
  assert.equal(find(later.tree, 'Big').p.value, '2');
  const other = await client.open(code, { language: 'en', kept: { clock: 0, cells: { '': { 0: 'four' } } } });
  assert.equal(other.ok, true);
  assert.equal(find(other.tree, 'Big').p.value, '1', 'it begins as it was written');
  later.room.close();
  assert.equal(await later.room.keep(), null);
});

const counting = 'const [n, setN] = useState(1);\n<Card><Big value={n} /><Button onClick={() => setN(n + 1)}>+</Button></Card>';

test('a worker the phone has stopped without a word is noticed at the first press, not after a long silence', async () => {
  const page = together();
  const broke = [];
  const app = await page.client.open(counting, { onBreak: (lost) => broke.push(lost) });
  await settle();
  page.workers[0].dead = true;
  let answer = null;
  void app.room.press(find(app.tree, 'Button').p.onClick).then((value) => { answer = value; });
  await page.pass(900);
  assert.equal(answer, null);
  await page.pass(300);
  assert.equal(answer, false, 'the press had no answer');
  assert.deepEqual(broke, [true]);
  assert.equal(page.workers[0].stopped, true);
  assert.equal(await app.room.press(find(app.tree, 'Button').p.onClick), false, 'and so has every later one in the room that is gone');
});

test('a page that is come back to asks the worker whether it is still there', async () => {
  const page = together();
  const broke = [];
  await page.client.open(counting, { onBreak: (lost) => broke.push(lost) });
  page.client.ping();
  await page.pass(1000); // the worker is still busy with the first app at this look
  await settle();
  await page.pass(4000);
  assert.deepEqual(broke, [], 'it is');
  await settle();
  page.workers[0].dead = true;
  page.client.ping();
  await page.pass(1200);
  assert.deepEqual(broke, [true]);
});

test('a page that stood still itself does not take its worker for gone', async () => {
  const page = together();
  const app = await page.client.open(counting);
  await settle();
  const pressed = app.room.press(find(app.tree, 'Button').p.onClick);
  page.sleep(8000); // the page was busy: its timer comes before the words of the worker that are waiting
  await page.pass(500);
  assert.equal(await pressed, true);
  assert.equal(page.workers[0].stopped, false);
});

test('after a worker the phone has stopped the rooms are in the page; after one a program has stopped there is another worker', async () => {
  const page = together();
  const first = await page.client.open(counting);
  await settle();
  // It hears the press and does not come back from it.
  page.workers[0].postMessage = () => page.workers[0].onmessage({ data: { type: 'heard' } });
  void first.room.press(find(first.tree, 'Button').p.onClick);
  await page.pass(8000);
  assert.equal(page.workers[0].stopped, false, 'it may be at work');
  await page.pass(6000);
  assert.equal(page.workers[0].stopped, true);
  const second = await page.client.open(counting);
  assert.deepEqual([page.workers.length, page.inPage.length], [2, 0]);

  await settle();
  page.workers[1].dead = true;
  void second.room.press(find(second.tree, 'Button').p.onClick);
  await page.pass(1200);
  let tree = null;
  const app = await page.client.open(counting, { kept: { cells: { '': { 0: 6 } } }, onDraw: (next) => { tree = next; } });
  assert.deepEqual([page.workers.length, page.inPage.length], [2, 1]);
  assert.equal(find(app.tree, 'Big').p.value, 6);
  assert.equal(await app.room.press(find(app.tree, 'Button').p.onClick), true);
  assert.equal(find(tree, 'Big').p.value, 7);
  page.client.stop();
});

test('an engine that cannot be loaded is told apart from a program that does not work', async () => {
  const out = [];
  const service = createRoomService({ loadEngine: async () => { throw new Error('offline'); }, post: (message) => out.push(message) });
  await service.take({ type: 'open', key: 'a', text: counting, language: 'en' });
  assert.deepEqual(out.map((one) => one.type), ['heard', 'failed', 'done']);
  assert.equal(out[1].step, 'load');
});

test('what was pressed is found again in the picture of a new room, when it is the same picture', async () => {
  const { sameCallback } = await import('../../src/app/ui/apps/room/room-replay.js');
  const picture = (n, turn) => [{ t: 'Card', p: {}, c: [{ t: 'Button', p: { onClick: { call: 0, turn } }, c: [String(n)] }, { t: 'Button', p: { onClick: { call: 1, turn } }, c: ['x'] }] }];
  assert.deepEqual(sameCallback({ call: 1, turn: 9 }, picture(6, 9), picture(6, 1)), { call: 1, turn: 1 });
  assert.equal(sameCallback({ call: 1, turn: 9 }, picture(6, 9), picture(4, 1)), null);
  assert.equal(sameCallback(undefined, picture(6, 9), picture(6, 1)), null);
});
