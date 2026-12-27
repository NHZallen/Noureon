// The person presses Stop: the screen and the button stop at the press, whatever the reply was doing (Allen, 2026-12-25: it took long to pause).

import assert from 'node:assert/strict';
import test from 'node:test';

import { replySteering } from '../src/app/runtime/features/reply-steering.js';
import { replyUnderWay } from '../src/app/runtime/features/reply-stop.js';
import { createReplyLiveView } from '../src/app/runtime/reply/single-model-reply-live-view.js';
import { untilStopped } from '../src/app/runtime/reply/until-stopped.js';
import { cutToShown } from '../server/stop-cut.js';
import { formatSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';
import { Window } from 'happy-dom';

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

test('what a reply waits for is not waited for any longer once it is stopped', async () => {
  assert.equal(await untilStopped(Promise.resolve(3), new AbortController().signal), 3);
  assert.equal(await untilStopped(4, null), 4);
  await assert.rejects(() => untilStopped(Promise.reject(new Error('broken')), new AbortController().signal), /broken/);
  const controller = new AbortController();
  let done = false;
  const work = tick(30).then(() => { done = true; });
  const waiting = untilStopped(work, controller.signal);
  controller.abort();
  await assert.rejects(waiting, (error) => error.name === 'AbortError');
  assert.equal(done, false);
  await assert.rejects(() => untilStopped(work, controller.signal), (error) => error.name === 'AbortError', 'pressed before the wait began');
  // Work that fails after the press is nobody's unhandled rejection.
  const late = new AbortController();
  const failing = untilStopped(tick(5).then(() => { throw new Error('later'); }), late.signal);
  late.abort();
  await assert.rejects(failing, (error) => error.name === 'AbortError');
  await tick(10);
});

test('while a stopped reply is written down, a press sends what is in the box right after, once, and an empty box asks for nothing', async () => {
  const log = [];
  const controller = new AbortController();
  let current = controller;
  replySteering.composeWith(null);
  replySteering.configure({ getConfig: () => ({ replyInputMode: 'steer' }), getAbortController: () => current, submitChatForm: () => log.push('submit'), isSteerable: () => true, onChange: () => {}, fillDraft: () => {} });
  replySteering.setDraft(false);
  assert.equal(replySteering.press(), false, 'a running reply: the page stops it');
  assert.equal(replyUnderWay(controller), true);
  controller.abort();
  assert.equal(replyUnderWay(controller), false);
  assert.equal(replyUnderWay(null), false);
  assert.equal(replySteering.press(), true, 'nothing more to stop');
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), true);
  assert.equal(replySteering.press(), true);
  await tick(70);
  assert.deepEqual(log, [], 'the reply is still being written down');
  current = null;
  await tick(80);
  assert.deepEqual(log, ['submit']);
  replySteering.configure({ getConfig: () => ({}), getAbortController: () => null, submitChatForm() {}, isSteerable: () => true });
});

test('the step list stops at the press: its line is over, and what still comes is not drawn', () => {
  const window = new Window({ url: 'https://noureon.com/' });
  const { document } = window;
  document.body.innerHTML = '<div class="message-item"><div class="message-bubble"><div class="message-content"></div></div></div>';
  let clock = 1000;
  const view = createReplyLiveView({ targetElement: document.querySelector('.message-content'), getDocument: () => document, getConfig: () => ({ processOpen: true }), language: 'en', now: () => clock, serverReply: null, serverRun: null, madeHere: false, getRunStartedAt: () => 1000, onStepsShown() {} });
  view.event({ type: 'round', label: 'Thinking about it' });
  view.showThinking('First I look at the numbers.');
  assert.ok(document.querySelector('.is-running'), 'something runs');
  clock += 4000;
  view.freeze();
  assert.equal(document.querySelector('.is-running'), null, 'nothing runs any more');
  const seen = document.body.textContent;
  assert.match(seen, /4/);
  view.showThinking(' And then more.');
  view.event({ type: 'round', label: 'Another round' });
  view.freeze();
  assert.equal(document.body.textContent, seen);
  assert.equal(view.thoughtRecord().thought, 'First I look at the numbers.');
  view.close();
});

test('the message ends with the last word that was on the screen; a reply with files, a count that does not fit and no count leave it whole', () => {
  const run = formatSandboxRunBlock({ status: 'stopped', steps: [], thought: 'hm', thoughtKind: 'raw', thoughtMs: 5 });
  const whole = [{ text: `${run}Inflation is a rise in prices.` }];
  const written = 'Inflation is a rise in prices.';
  assert.deepEqual(cutToShown(whole, written, 9), [{ text: `${run}Inflation` }]);
  assert.equal(cutToShown(whole, written, 0), whole, 'stopped before the first word was seen: not made into an empty message');
  assert.equal(cutToShown(whole, written, 500), whole);
  assert.equal(cutToShown(whole, written, null), whole);
  assert.equal(cutToShown(whole, written, -1), whole);
  assert.equal(cutToShown(whole, 'Something else was sent', 9), whole, 'not the text the page counted in');
  const files = [whole[0], { sandboxFile: { name: 'a.csv' } }];
  assert.equal(cutToShown(files, written, 9), files);
});
