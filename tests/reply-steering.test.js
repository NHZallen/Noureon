import assert from 'node:assert/strict';
import test from 'node:test';

import { REPLY_INPUT_MODES, normalizeReplyInputMode, replySteering } from '../src/app/runtime/features/reply-steering.js';
import { replySteeringText } from '../src/app/runtime/features/reply-steering-texts.js';

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

/** A page with a reply running (`controller`), the setting, and what the page was asked to do (`log`). */
function setup({ mode = 'steer', steerable = true, running = true, box = null } = {}) {
  const log = [];
  // What the box holds (`box`: { text, parts }), taken out of it by a press.
  replySteering.composeWith(box ? {
    take: () => { log.push('take'); return { ...box, taken: () => log.push('taken') }; },
    putBack: ({ parts }) => log.push(`files:${(parts || []).filter((part) => part.inlineData).length}`),
    compose: () => null
  } : null);
  let controller = running ? { abort: () => { log.push('abort'); controller = null; } } : null;
  replySteering.configure({
    getConfig: () => ({ replyInputMode: mode }),
    getAbortController: () => controller,
    submitChatForm: () => log.push('submit'),
    isSteerable: () => steerable,
    onChange: () => log.push('change'),
    fillDraft: (text) => log.push(`fill:${text}`)
  });
  return { log, finishReply: () => { controller = null; } };
}

test('the setting is one of three, and anything else is steer', () => {
  assert.deepEqual([...REPLY_INPUT_MODES], ['steer', 'queue', 'send-now']);
  assert.equal(normalizeReplyInputMode('queue'), 'queue');
  assert.equal(normalizeReplyInputMode('send-now'), 'send-now');
  assert.equal(normalizeReplyInputMode('whatever'), 'steer');
  assert.equal(normalizeReplyInputMode(undefined), 'steer');
});

test('with nothing in the box, or with no reply running, the press is not taken (the page stops the reply, or sends as ever)', () => {
  const { log } = setup();
  replySteering.setDraft(false);
  assert.equal(replySteering.press(), false);
  const idle = setup({ running: false });
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), false);
  assert.deepEqual([...log, ...idle.log], []);
});

test('send now stops the reply, waits until it is over, and sends what is in the box', async () => {
  const { log } = setup({ mode: 'send-now' });
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), true);
  await tick(120);
  assert.deepEqual(log, ['abort', 'submit']);
});

test('steer does the same as send now for a reply that can be steered, until the server takes steering, and queues where nothing may be stopped by accident', async () => {
  const stops = setup({ mode: 'steer', steerable: true });
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), true);
  await tick(120);
  assert.deepEqual(stops.log, ['abort', 'submit']);
  const queues = setup({ mode: 'steer', steerable: false });
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), true);
  assert.equal(replySteering.isQueued(), true);
  assert.deepEqual(queues.log, ['change'], 'nothing was stopped');
});

test('a queued message waits in the box and goes when the reply ends; pressing again does nothing more', async () => {
  const { log, finishReply } = setup({ mode: 'queue' });
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), true);
  assert.equal(replySteering.isQueued(), true);
  assert.equal(replySteering.press(), true, 'taken, and not queued twice');
  assert.deepEqual(log, ['change']);
  finishReply();
  replySteering.onReplyEnded();
  await tick();
  assert.deepEqual(log, ['change', 'change', 'submit']);
  assert.equal(replySteering.isQueued(), false);
});

test('a message that was taken out of the queue, or whose box was emptied, or whose reply was stopped by the person, does not go', async () => {
  let { log } = setup({ mode: 'queue' });
  replySteering.setDraft(true);
  replySteering.press();
  replySteering.cancelQueue();
  replySteering.onReplyEnded();
  await tick();
  assert.equal(log.includes('submit'), false, 'cancelled');
  ({ log } = setup({ mode: 'queue' }));
  replySteering.setDraft(true);
  replySteering.press();
  replySteering.setDraft(false);
  assert.equal(replySteering.isQueued(), false, 'an emptied box takes it out');
  replySteering.onReplyEnded();
  await tick();
  assert.equal(log.includes('submit'), false, 'emptied');
});

test('every word of the choice is in the five languages', () => {
  for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) {
    for (const key of ['setting', 'hint', 'steer', 'queue', 'sendNow', 'queued', 'cancelQueue']) {
      assert.ok(replySteeringText(language, key).trim() && replySteeringText(language, key) !== key, `${language} ${key}`);
    }
  }
  assert.notEqual(replySteeringText('fr', 'queue'), replySteeringText('en', 'queue'));
});

// The page: the box and the button as the composer binds them.
import { Window } from 'happy-dom';
import { bindComposerInput } from '../src/app/runtime/features/composer-input-bindings.js';

function page({ mode, running = true, steerable = true }) {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = '<div class="input-wrapper"><textarea id="m"></textarea></div><button id="s" type="button"></button>';
  const messageInput = document.getElementById('m');
  const submitButton = document.getElementById('s');
  const log = [];
  let controller = running ? { abort: () => { log.push('abort'); controller = null; } } : null;
  bindComposerInput({
    window, document, elements: { messageInput, submitButton, inputIndicatorContainer: null }, setSendConfirmed: () => {}, updateInputState: () => {}, adjustTextareaHeight: () => {},
    submitChatForm: () => log.push('submit'), getActiveConversation: () => ({}), getAbortController: () => controller, scheduleAnimationFrame: () => {}, scheduleTimeout: () => {},
    getConfig: () => ({ replyInputMode: mode }), isSteerable: () => steerable, renderInputIndicators: () => log.push('indicators')
  });
  const press = (key) => messageInput.dispatchEvent(new window.KeyboardEvent('keydown', { key, cancelable: true }));
  return { log, submitButton, press, finish: () => { controller = null; } };
}

test('in the page: with something in the box the button and Enter go to the choice, with nothing the button stops the reply and Enter does nothing', async () => {
  const empty = page({ mode: 'queue' });
  replySteering.setDraft(false);
  empty.submitButton.click();
  assert.deepEqual(empty.log, ['abort']);
  const idleEnter = page({ mode: 'queue' });
  replySteering.setDraft(false);
  idleEnter.press('Enter');
  assert.deepEqual(idleEnter.log, [], 'Enter with nothing in the box neither stops nor sends');

  const queue = page({ mode: 'queue' });
  replySteering.setDraft(true);
  queue.press('Enter');
  assert.equal(replySteering.isQueued(), true);
  assert.deepEqual(queue.log, ['indicators']);
  queue.finish();
  replySteering.onReplyEnded();
  await tick();
  assert.deepEqual(queue.log, ['indicators', 'indicators', 'submit']);

  const now = page({ mode: 'send-now' });
  replySteering.setDraft(true);
  now.submitButton.click();
  await tick(120);
  assert.deepEqual(now.log, ['abort', 'submit']);

  // The person stops a reply that has a message waiting: the message stays in the box and does not go.
  const stopped = page({ mode: 'queue' });
  replySteering.setDraft(true);
  stopped.press('Enter');
  replySteering.setDraft(false);
  stopped.submitButton.click();
  stopped.finish();
  replySteering.onReplyEnded();
  await tick();
  assert.equal(stopped.log.includes('submit'), false);
});

const words = { text: 'use a table', parts: [{ text: 'use a table' }] };
const withFile = { text: 'what is this?', parts: [{ text: 'what is this?' }, { inlineData: { mimeType: 'image/png', name: 'a.png', data: 'AA==' } }] };

test('steer takes the message out of the box, with its files, shows it as one that waits and puts it into the reply', async () => {
  for (const box of [words, withFile]) {
    const { log } = setup({ mode: 'steer', box });
    const sink = { show: () => log.push('shown'), push: async (message) => { log.push(['pushed', message.text, message.parts.length]); return true; } };
    replySteering.attach(sink);
    replySteering.setDraft(true);
    assert.equal(replySteering.press(), true);
    await tick(20);
    assert.deepEqual(log, ['take', 'change', 'shown', ['pushed', box.text, box.parts.length], 'taken'], 'the reply was not stopped and nothing was sent');
    replySteering.detach(sink);
  }
});

test('when the reply does not take it the message is in the box again, with its files, and is sent as ever; when the person stopped the reply it stays in the box', async () => {
  for (const push of [async () => false, async () => { throw new Error('offline'); }]) {
    const { log } = setup({ mode: 'steer', box: withFile });
    replySteering.attach({ push });
    replySteering.setDraft(true);
    assert.equal(replySteering.press(), true);
    await tick(120);
    assert.deepEqual(log, ['take', 'change', 'fill:what is this?', 'files:1', 'change', 'abort', 'submit']);
  }
  const none = setup({ mode: 'steer', box: words });
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), true);
  await tick(120);
  assert.deepEqual(none.log, ['abort', 'submit'], 'no reply is taking messages: the box is sent as it is');

  const stopped = setup({ mode: 'steer', box: words });
  replySteering.attach({ push: async () => 'stopped' });
  replySteering.setDraft(true);
  replySteering.press();
  await tick(120);
  assert.deepEqual(stopped.log, ['take', 'change', 'fill:use a table', 'files:0', 'change']);

  const elsewhere = setup({ mode: 'steer', box: { ...words, isOpen: () => false } });
  replySteering.attach({ push: async () => false });
  replySteering.setDraft(true);
  replySteering.press();
  await tick(120);
  assert.deepEqual(elsewhere.log, ['take', 'change'], 'another chat is open: nothing is put in its box, nothing is sent');
});

test('messages arrive in the order they were written, also when the first one is still on its way with its files', async () => {
  const box = { text: 'one', parts: [] };
  setup({ mode: 'steer', box });
  const arrived = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  replySteering.attach({ push: async ({ text }) => { if (text === 'one') await gate; arrived.push(text); return true; } });
  replySteering.setDraft(true);
  replySteering.press();
  box.text = 'two';
  replySteering.setDraft(true);
  assert.equal(replySteering.press(), true);
  await tick(20);
  assert.deepEqual(arrived, []);
  release();
  await tick(20);
  assert.deepEqual(arrived, ['one', 'two']);
});

test('a double press does not stop the reply (the box is empty by the second one), and the setting queue or send now never uses the reply', async () => {
  const { log } = setup({ mode: 'steer', box: words });
  replySteering.attach({ push: async () => true });
  replySteering.setDraft(true);
  replySteering.press();
  replySteering.setDraft(false);
  assert.equal(replySteering.press(), true, 'taken: nothing is stopped');
  await tick(650);
  assert.equal(replySteering.press(), false, 'later it is a wish to stop');
  assert.equal(log.includes('abort'), false);

  const queue = setup({ mode: 'queue', box: words });
  const never = { push: async () => { queue.log.push('pushed'); return true; } };
  replySteering.attach(never);
  replySteering.setDraft(true);
  replySteering.press();
  assert.equal(replySteering.isQueued(), true);
  assert.deepEqual(queue.log, ['change']);
  replySteering.detach(never);
});

test('messages the reply never took go as the next message when the box is empty and the reply was not stopped', async () => {
  const { log } = setup({ mode: 'steer' });
  replySteering.setDraft(false);
  replySteering.hold([{ text: 'one' }, { text: ' two ' }, { text: '' }], { stopped: false });
  replySteering.onReplyEnded();
  await tick(20);
  assert.deepEqual(log, ['fill:one\n\ntwo', 'change', 'submit']);
  replySteering.onReplyEnded();
  await tick(20);
  assert.deepEqual(log, ['fill:one\n\ntwo', 'change', 'submit'], 'only once');
});

test('messages the reply never took are put back in the box, not sent, when the person stopped the reply or already has something in the box', async () => {
  const stopped = setup({ mode: 'steer' });
  replySteering.setDraft(false);
  replySteering.hold([{ text: 'one' }], { stopped: true });
  replySteering.onReplyEnded();
  await tick(20);
  assert.deepEqual(stopped.log, ['fill:one', 'change']);

  const typing = setup({ mode: 'steer' });
  replySteering.setDraft(true);
  replySteering.hold([{ text: 'one' }]);
  replySteering.onReplyEnded();
  await tick(20);
  assert.deepEqual(typing.log, ['fill:one', 'change']);
});

test('files the reply never took come back with their words, and a message of files alone goes too', async () => {
  const { log } = setup({ mode: 'steer', box: words });
  replySteering.setDraft(false);
  replySteering.hold([{ text: '', parts: withFile.parts.slice(1) }]);
  replySteering.onReplyEnded();
  await tick(20);
  assert.deepEqual(log, ['files:1', 'change', 'submit']);
});

test('a queued message and the messages the reply never took go together, once', async () => {
  const { log } = setup({ mode: 'queue' });
  replySteering.setDraft(true);
  replySteering.press();
  replySteering.hold([{ text: 'one' }]);
  replySteering.onReplyEnded();
  await tick(20);
  assert.deepEqual(log, ['change', 'fill:one', 'change', 'change', 'submit']);
});

test('a message written somewhere else than in the box follows the same choice: into the reply, after it, or the reply is stopped (which its own sending does)', async () => {
  const sent = [];
  const message = (name, more = {}) => ({ text: name, send: () => { sent.push(name); }, ...more });
  setup({ running: false });
  await replySteering.offer(message('no reply'));
  assert.deepEqual(sent.splice(0), ['no reply']);

  setup({ mode: 'steer' });
  const taken = [];
  replySteering.attach({ push: async (given) => { taken.push(given.parts.length); return true; } });
  await replySteering.offer(message('words', { message: () => words }));
  await replySteering.offer(message('with a file', { message: () => withFile }));
  assert.deepEqual([taken, sent.splice(0)], [[1, 2], []], 'with its files');
  replySteering.attach({ push: async () => false });
  await replySteering.offer(message('refused', { message: () => words }));
  assert.deepEqual(sent.splice(0), ['refused'], 'a reply that takes none (no tools)');

  for (const mode of [{ mode: 'queue' }, { mode: 'steer', steerable: false }]) {
    const { log, finishReply } = setup(mode);
    replySteering.setDraft(false);
    await replySteering.offer(message('one'));
    await replySteering.offer(message('two'));
    assert.equal(replySteering.isQueued(), true, 'the line over the box says that a message waits');
    assert.deepEqual([sent.length, log.includes('abort')], [0, false]);
    finishReply();
    replySteering.onReplyEnded();
    await tick();
    assert.deepEqual(sent, ['one'], 'one at a time');
    replySteering.onReplyEnded();
    await tick();
    assert.deepEqual(sent.splice(0), ['one', 'two']);
    assert.equal(replySteering.isQueued(), false);
  }

  const { log } = setup({ mode: 'queue' });
  await replySteering.offer(message('changed my mind'));
  replySteering.cancelQueue();
  replySteering.onReplyEnded();
  await tick();
  assert.deepEqual([sent, log.filter((one) => one !== 'change')], [[], ['fill:changed my mind']], 'taken out of the queue it is in the box, not lost');
});

test('a message that was written on another device goes from there; this page sends it only when it does not come', async () => {
  const page = (messages) => {
    const log = [];
    const chat = { id: 'c', messages };
    replySteering.composeWith(null);
    replySteering.configure({ getConfig: () => ({}), getAbortController: () => null, submitChatForm: () => log.push('submit'), isSteerable: () => true, onChange: () => {}, fillDraft: (text) => log.push(`fill:${text}`), getActiveConversation: () => chat, elsewhereMs: 20 });
    replySteering.hold([], { elsewhere: [{ text: 'and Paris?' }], conversation: chat });
    replySteering.onReplyEnded();
    return { log, chat };
  };
  const answer = { role: 'model', parts: [{ text: 'London.' }] };
  const sent = page([{ role: 'user', parts: [{ text: 'and Paris?' }] }, answer]);
  sent.chat.messages.push({ role: 'user', parts: [{ text: 'and Paris?' }] });
  await tick(40);
  assert.deepEqual(sent.log, [], 'the other device sent it');
  const gone = page([{ role: 'user', parts: [{ text: 'and Paris?' }] }, answer]);
  assert.deepEqual(gone.log, []);
  await tick(40);
  assert.deepEqual(gone.log, ['fill:and Paris?', 'submit'], 'nobody did (the same words from before the reply do not count)');
});

test('send now under the waiting messages: the reply is stopped, they go at once as one message with their files, and what is said to be left is not put back nor sent again', async () => {
  const { log, finishReply } = setup({ mode: 'steer' });
  const sent = [];
  replySteering.setDraft(true);
  const going = replySteering.sendWaitingNow([{ id: 'a', text: 'one' }, { id: 'b', text: 'two', parts: [{ text: 'two' }, { inlineData: { mimeType: 'image/png', name: 'p.png', data: 'AA' } }] }], (message) => sent.push(message));
  // The reply ends as a stopped one does: the server says it took neither.
  replySteering.hold([{ id: 'a', text: 'one' }, { id: 'b', text: 'two' }], { stopped: true });
  replySteering.onReplyEnded();
  finishReply();
  await going;
  assert.deepEqual(log, ['abort'], 'nothing put into the box, nothing of the box sent');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].userMessage, 'one\n\ntwo');
  assert.equal(sent[0].keepDraft, true, 'what is being written stays');
  assert.deepEqual(sent[0].uploadedFiles.map((file) => file.name), ['p.png']);
});

test('send now does not send again what the reply took just before it stopped', async () => {
  const { finishReply } = setup({ mode: 'steer' });
  const chat = { messages: [] };
  replySteering.configure({ getConfig: () => ({}), getAbortController: (() => { let live = { abort: () => { live = null; chat.messages.push({ id: 'a' }); } }; return () => live; })(), submitChatForm: () => {}, isSteerable: () => true, onChange: () => {}, fillDraft: () => {}, getActiveConversation: () => chat });
  const sent = [];
  await replySteering.sendWaitingNow([{ id: 'a', text: 'one' }], (message) => sent.push(message));
  finishReply();
  assert.deepEqual(sent, []);
});

test('send now on the line of a queued message stops the reply and sends what is in the box', async () => {
  const { log } = setup({ mode: 'queue' });
  replySteering.setDraft(true);
  replySteering.press();
  assert.equal(replySteering.isQueued(), true);
  replySteering.sendQueuedNow();
  assert.equal(replySteering.isQueued(), false);
  await tick(120);
  assert.deepEqual(log, ['change', 'change', 'abort', 'submit']);
});
