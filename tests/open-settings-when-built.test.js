import assert from 'node:assert/strict';
import test from 'node:test';

import { openWhenBuilt } from '../src/app/runtime/features/open-settings-when-built.js';

test('a page that is built at once is shown at once, in the same tick', () => {
  const calls = [];
  const opened = openWhenBuilt({ setup: () => { calls.push('setup'); }, show: () => calls.push('show') });
  assert.deepEqual(calls, ['setup', 'show'], 'nothing waits when there is nothing to wait for');
  return opened;
});

test('the page waits for the part that is built after a module has loaded, then is shown', async () => {
  const calls = [];
  let finish;
  const built = new Promise((resolve) => { finish = resolve; });
  const opened = openWhenBuilt({ setup: () => { calls.push('setup'); return built; }, show: () => calls.push('show'), schedule: () => {} });
  await Promise.resolve();
  assert.deepEqual(calls, ['setup'], 'not shown while it is still being built');
  finish(null);
  await opened;
  assert.deepEqual(calls, ['setup', 'show']);
});

test('it never waits longer than the time given: a slow network does not leave a tap with nothing happening', async () => {
  const calls = [];
  const timers = [];
  const opened = openWhenBuilt({ setup: () => new Promise(() => {}), show: () => calls.push('show'), waitMs: 250, schedule: (callback, ms) => timers.push({ callback, ms }) });
  await Promise.resolve();
  assert.deepEqual(calls, []);
  assert.equal(timers[0].ms, 250);
  timers[0].callback();
  await opened;
  assert.deepEqual(calls, ['show']);
});

test('a setup that fails is told of, and the page is shown all the same: a press on the button always opens it', async (t) => {
  const calls = [];
  t.mock.method(console, 'error', () => {});
  await openWhenBuilt({ setup: () => { throw new Error('broken'); }, show: () => calls.push('show') });
  await openWhenBuilt({ setup: () => Promise.reject(new Error('offline')), show: () => calls.push('show') });
  assert.deepEqual(calls, ['show', 'show']);
  assert.equal(console.error.mock.callCount(), 2);
});

test('the wait is long enough for a phone\'s network (the page was rebuilt while it was shown, and flashed, when the wait ran out first)', async () => {
  const timers = [];
  const opened = openWhenBuilt({ setup: () => new Promise(() => {}), show: () => {}, schedule: (callback, ms) => timers.push(ms) });
  await Promise.resolve();
  assert.equal(timers[0], 500);
  void opened;
});

test('the page is built ahead when the page is idle, not at once', async () => {
  const { prepareWhenIdle } = await import('../src/app/runtime/features/open-settings-when-built.js');
  const calls = [];
  const timers = [];
  prepareWhenIdle({ setup: () => { calls.push('setup'); return Promise.reject(new Error('offline')); }, schedule: (callback, ms) => timers.push({ callback, ms }), requestIdle: (run, options) => { calls.push(['idle', options.timeout]); run(); } });
  assert.deepEqual(calls, [], 'nothing happens at once');
  assert.equal(timers[0].ms, 4000);
  timers[0].callback();
  await Promise.resolve();
  assert.deepEqual(calls, [['idle', 8000], 'setup'], 'built when the browser is idle; a failure is not an error');
  const noIdle = [];
  prepareWhenIdle({ setup: () => { noIdle.push('setup'); throw new Error('boom'); }, schedule: (callback) => callback(), requestIdle: null });
  assert.deepEqual(noIdle, ['setup'], 'without idle callbacks it is built at the time, and a throw is swallowed');
});

test('it can be built at once, and is built only once', async () => {
  const { prepareWhenIdle } = await import('../src/app/runtime/features/open-settings-when-built.js');
  const timers = [];
  let built = 0;
  const now = prepareWhenIdle({ setup: () => { built += 1; }, schedule: (callback) => timers.push(callback), requestIdle: (run) => run() });
  now();
  timers[0]();
  now();
  assert.equal(built, 1);
});

test('the app: loaded soon, opened at a press, and never built ahead again behind a person who has opened it', async () => {
  const { createSettingsOpener } = await import('../src/app/runtime/features/open-settings-when-built.js');
  const make = (phone = false) => {
    const calls = [];
    const timers = [];
    const listening = new Set();
    const modal = { dataset: {}, classList: { contains: () => false }, addEventListener: (type, listener) => listening.add(listener), removeEventListener: (type, listener) => listening.delete(listener) };
    let ahead;
    const opener = createSettingsOpener({
      setup: (options) => { calls.push(options ? Object.keys(options)[0] : 'setup'); },
      show: () => calls.push('show'),
      modal,
      isPhone: () => phone,
      schedule: (callback, ms) => timers.push({ callback, ms }),
      idle: ({ setup }) => { ahead = setup; }
    });
    return { calls, timers, opener, ahead: () => ahead(), press: () => [...listening].forEach((listener) => listener()), listening };
  };
  const calm = make();
  assert.equal(calm.timers[0].ms, 700);
  calm.timers[0].callback();
  calm.ahead();
  await calm.opener.open();
  assert.deepEqual(calm.calls, ['loadOnly', 'keepOpen', 'setup', 'show']);
  const quick = make();
  await quick.opener.open(() => quick.calls.push('a section'));
  quick.timers.forEach((timer) => timer.callback());
  quick.ahead();
  assert.deepEqual(quick.calls, ['setup', 'a section']);

  // On a phone: the list in the press itself, and what stands behind it once the page has come in, or as a section is pressed; once.
  const phone = make(true);
  phone.opener.open();
  assert.deepEqual(phone.calls, ['listOnly', 'show']);
  phone.press();
  assert.deepEqual(phone.calls, ['listOnly', 'show', 'keepOpen']);
  phone.timers.at(-1).callback();
  assert.deepEqual([phone.calls.length, phone.listening.size], [3, 0]);
  // One that opens at a section has it built first.
  const section = make(true);
  await section.opener.open(() => section.calls.push('a section'));
  assert.deepEqual(section.calls, ['setup', 'a section']);
});

test('while the left menu of a phone is open the settings stand in their place, painted and not seen, and step back when it goes', async () => {
  const { Window } = await import('happy-dom');
  const { createSettingsOpener } = await import('../src/app/runtime/features/open-settings-when-built.js');
  const window = new Window();
  const { document } = window;
  document.body.innerHTML = '<div id="sidebar"></div><div id="settings" class="hidden"></div>';
  const menu = document.getElementById('sidebar');
  const modal = document.getElementById('settings');
  const risen = [];
  const opener = createSettingsOpener({ setup: () => null, show: () => { modal.classList.remove('hidden'); modal.classList.add('visible'); }, modal, menu, isPhone: () => true, rise: (painted) => risen.push(painted), schedule: () => {}, idle: () => {} });
  const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const place = () => [modal.dataset.ready !== undefined, modal.inert === true, modal.classList.contains('hidden')];
  menu.classList.add('open');
  await later(40);
  assert.deepEqual(place(), [false, false, true], 'not while the menu comes in');
  await later(520);
  assert.deepEqual(place(), [true, true, false]);
  menu.classList.remove('open');
  await later(20);
  assert.deepEqual(place(), [false, false, true]);

  menu.classList.add('open');
  await later(560);
  opener.open();
  assert.deepEqual([risen, ...place()], [[true], false, false, false], 'a press only has to move them');
  window.close();
});
