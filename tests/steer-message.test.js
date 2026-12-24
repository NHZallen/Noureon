// A message with files made ready on the page to be put into a reply that is being made (src/app/runtime/reply/steer-message.js), and the box it comes from and goes back to.
import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { filesOfParts } from '../src/app/runtime/messages/files-of-parts.js';
import { createPendingSteers } from '../src/app/ui/sandbox/steer-bubbles.js';
import { createSubmitInputPreparationLifecycle } from '../src/app/runtime/features/submit-input-preparation-lifecycle.js';
import { replyCut } from '../src/app/runtime/reply/reply-cut.js';
import { replySteering } from '../src/app/runtime/features/reply-steering.js';
import { steerMessageFor } from '../src/app/runtime/reply/steer-message.js';
import { MODELS, modelSupportsUploadedFile, modelSupportsVision } from '../src/app/runtime/shell/model-registry.js';

const base64 = (text) => Buffer.from(text).toString('base64');
const file = (mimeType, name, text) => ({ inlineData: { mimeType, name, size: text.length, data: base64(text) } });
const words = { text: 'look at these' };
const seesNoVideo = MODELS.find((model) => model.provider === 'openrouter' && !model.outputModality && modelSupportsVision(model) && !modelSupportsUploadedFile(model, { type: 'video/mp4' }));

function kit(more = {}) {
  const kept = [];
  const built = [];
  return {
    kept, built,
    options: {
      modelInfo: seesNoVideo, conversation: { messages: [] }, canLook: true,
      keepFile: async ({ mimeType, data }) => { kept.push(mimeType); return `user/${Buffer.from(data, 'base64').toString()}`; },
      buildRequestParts: async (parts) => { built.push(parts); return parts; },
      ...more
    }
  };
}

test('every file is kept in the cloud once and named where it stood; the numbers and names for the model are in what it is given only', async () => {
  const { kept, built, options } = kit({ canLook: false });
  const parts = [words, file('image/png', 'a.png', 'one'), file('application/pdf', 'b.pdf', 'two'), file('image/png', 'c.png', 'one')];
  const made = await steerMessageFor({ text: words.text, parts }, options);
  assert.equal(made.text, words.text);
  assert.deepEqual(kept.sort(), ['application/pdf', 'image/png'], 'the same bytes are kept once');
  assert.deepEqual(made.parts.slice(1).map((part) => [part.inlineData.name, part.inlineData.data.__astraCloudAsset.path]), [['a.png', 'user/one'], ['b.pdf', 'user/two'], ['c.png', 'user/one']]);
  assert.ok(!JSON.stringify(made).includes(base64('one')), 'no bytes in the request');
  assert.equal(parts[1].inlineData.data, base64('one'), 'the message itself is as it was');
  assert.equal(built.length, 1);
  assert.equal(made.given[2].inlineData.attachmentLabel, 'File 1 of 1 in this message: b.pdf');
  assert.equal(made.parts[2].inlineData.attachmentLabel, undefined);
});

test('a quote alone needs no cloud, and nothing is made ready for it', async () => {
  const { kept, built, options } = kit({ canLook: false });
  const parts = [{ text: 'about this passage', quoteContext: true }, { text: 'why?' }];
  assert.deepEqual(await steerMessageFor({ text: 'why?', parts }, options), { text: 'why?', parts });
  assert.deepEqual([kept, built], [[], []]);
});

test('a video the model cannot watch is a note for it with the tool to look; the person\'s message keeps the video', async () => {
  const { options } = kit();
  const video = file('video/mp4', 'v.mp4', 'video');
  let asked = null;
  const prepareMedia = async (request) => {
    asked = request;
    return { entries: [{ id: 'chat-video:1', name: 'v.mp4', kind: 'video', kindText: 'video 0:05', size: 5, fileHash: 'h', mimeType: 'video/mp4', duration: 5, attached: false, bytes: () => {} }], withNotes: (parts) => parts.map((part) => (part === video ? { text: 'A video of 0:05.' } : part)) };
  };
  const made = await steerMessageFor({ text: words.text, parts: [words, video] }, { ...options, prepareMedia, conversation: { messages: [{ parts: [file('image/png', 'taken.png', 'x')] }] } });
  assert.deepEqual(asked.names, ['taken.png'], 'a name that was used before is not used again');
  assert.deepEqual(made.given, [words, { text: 'A video of 0:05.' }]);
  assert.equal(made.parts[1].inlineData.data.__astraCloudAsset.path, 'user/video');
  assert.deepEqual(made.media, [{ id: 'chat-video:1', name: 'v.mp4', kind: 'video', size: 5, fileHash: 'h', mimeType: 'video/mp4', duration: 5, attached: false }]);
});

test('an Office file is read by the server from the file; a file that cannot be kept ends it (the message then goes the other way)', async () => {
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const { built, options } = kit({ canLook: false, modelInfo: MODELS.find((model) => !model.outputModality && !modelSupportsUploadedFile(model, { inlineData: { mimeType: type, name: 't.xlsx' } })) });
  const sheet = file(type, 't.xlsx', 'sheet');
  const made = await steerMessageFor({ text: words.text, parts: [words, sheet] }, options);
  assert.deepEqual(built[0].map((part) => part.text), [words.text], 'it is not read here');
  assert.equal(made.given[1].inlineData.data.__astraCloudAsset.path, 'user/sheet');
  await assert.rejects(steerMessageFor({ text: '', parts: [file('image/png', 'a.png', 'one')] }, { ...options, keepFile: async () => '' }));
});

test('speech is written down first when the person turned that on', async () => {
  const { options } = kit({ canLook: false });
  const sound = file('audio/mpeg', 'a.mp3', 'sound');
  const done = [];
  await steerMessageFor({ text: '', parts: [sound] }, { ...options, transcription: { isEnabled: () => true, needs: (part) => part === sound, ensureParts: async (parts) => done.push(parts.length) } });
  assert.deepEqual(done, [1]);
});

test('the box is emptied by a press and has everything again when the message was not taken: the words, the files and the quote', () => {
  const window = new Window();
  const { document } = window;
  const before = { document: globalThis.document, CustomEvent: globalThis.CustomEvent };
  Object.assign(globalThis, { document, CustomEvent: window.CustomEvent });
  try {
    let files = [{ id: 'f', name: 'a.png', type: 'image/png', size: 3, base64: `data:image/png;base64,${base64('one')}` }];
    let quote = { text: 'a passage' };
    const conversation = { messages: [], unsentMessage: 'why?' };
    const messageInput = { value: ' why? ' };
    createSubmitInputPreparationLifecycle({
      elements: { messageInput }, getAbortController: () => ({}), setAbortController: () => {}, getUploadedFiles: () => files, setUploadedFiles: (next) => { files = next; }, getActiveConversation: () => conversation,
      showNotification: () => {}, isCouncilEnabled: () => false, adjustTextareaHeight: () => {}, renderFilePreviews: () => {}, getQuoteReference: () => quote,
      buildQuotedUserParts: ({ question, quoteReference }) => [{ text: `about ${quoteReference.text}`, quoteContext: true, quoteReference }, { text: question }], clearQuoteReference: () => { quote = null; }
    });
    const pushed = [];
    const run = { abort: () => {} };
    replySteering.configure({ getConfig: () => ({ replyInputMode: 'steer' }), getAbortController: () => run, isSteerable: () => true, submitChatForm: () => {}, fillDraft: (text) => { messageInput.value = text; } });
    let answer = null;
    const answered = new Promise((resolve) => { answer = resolve; });
    replySteering.attach({ push: async (message) => { pushed.push(message); return answered; } });
    document.addEventListener('noureon:quote-back', (event) => { quote = event.detail; });
    replySteering.setDraft(true);
    replySteering.press();
    return Promise.resolve().then(() => new Promise((resolve) => setTimeout(resolve, 5))).then(async () => {
      assert.deepEqual([messageInput.value, files, quote, conversation.unsentMessage], ['', [], null, 'why?'], 'the words stay the draft of the chat until the reply has them');
      assert.equal(pushed[0].text, 'why?');
      assert.deepEqual(pushed[0].parts.map((part) => (part.quoteContext ? 'quote' : part.inlineData ? part.inlineData.name : part.text)), ['quote', 'why?', 'a.png']);
      answer('stopped');
      await new Promise((resolve) => setTimeout(resolve, 5));
      assert.equal(messageInput.value, 'why?');
      assert.deepEqual(files.map(({ name, type, base64: data }) => [name, type, data]), [['a.png', 'image/png', `data:image/png;base64,${base64('one')}`]]);
      assert.deepEqual(quote, { text: 'a passage' });
    }).finally(() => { Object.assign(globalThis, before); replySteering.composeWith(null); window.happyDOM.abort(); });
  } catch (error) {
    Object.assign(globalThis, before);
    throw error;
  }
});

test('only files whose bytes are on this page go back to the box', () => {
  assert.deepEqual(filesOfParts([words, file('image/png', 'a.png', 'one'), { inlineData: { mimeType: 'image/png', data: { __astraCloudAsset: {} } } }]).map(({ name, size }) => [name, size]), [['a.png', 3]]);
  assert.deepEqual(filesOfParts(null), []);
});

test('the bubble of a message with files is drawn as the chat draws it; after the cut the message has the files written here, or those of the cloud when it was written elsewhere', async () => {
  const window = new Window();
  const { document } = window;
  try {
    const list = document.createElement('div');
    const reply = document.createElement('div');
    list.append(reply);
    const parts = [words, file('image/png', 'a.png', 'one')];
    const conversation = { messages: [] };
    const draw = (message, index, save) => {
      const element = document.createElement('div');
      element.className = 'message-item';
      element.dataset.messageIndex = String(index);
      element.textContent = message.parts.map((part) => part.inlineData?.name || part.text).join('|');
      if (save) conversation.messages.push(message);
      return element;
    };
    replyCut.configure({ document, addMessageToUI: draw });
    replyCut.bringFilesWith(async (named) => named.map((part) => (part.inlineData ? { inlineData: { ...part.inlineData, data: 'BYTES' } } : part)));
    replyCut.pending.setPlace(() => reply);
    const bubble = replyCut.pending.add({ id: 'here', text: words.text, parts });
    assert.equal(bubble.textContent, 'look at these|a.png');
    assert.ok(bubble.classList.contains('is-pending'));
    assert.equal(bubble.dataset.messageIndex, undefined, 'it is not a message of the chat yet');
    const named = [words, { inlineData: { mimeType: 'image/png', name: 'a.png', data: { __astraCloudAsset: { path: 'u/h' } } } }];
    assert.deepEqual((await replyCut.leftWithFiles([{ id: 'here', text: 'x', parts: named }, { id: 'there', text: 'y', parts: named }, { id: 'z', text: 'words' }])).map((item) => item.parts.map((part) => part.inlineData?.data || part.text)), [[words.text, base64('one')], [words.text, 'BYTES'], ['words']]);
    await replyCut.continueAfterCut({ conversation, cut: { next: 'n', users: [{ id: 'here', text: words.text, parts: named }, { id: 'there', text: words.text, parts: named }] }, serverRun: { inMessage: () => ({}) }, continueReply: async () => true });
    assert.deepEqual(conversation.messages.map((message) => message.parts[1].inlineData.data), [base64('one'), 'BYTES']);
    assert.equal(list.children.length, 1, 'the bubble is gone');
    assert.equal(createPendingSteers({ document, place: () => reply }).add({ id: 'q', text: 'w', parts: [{ text: 'w' }] }).querySelector('.message-content').textContent, 'w', 'one of words alone needs nobody to draw it');
  } finally {
    replyCut.bringFilesWith(null);
    window.happyDOM.abort();
  }
});
