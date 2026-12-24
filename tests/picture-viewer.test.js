// A picture that is looked at by itself (src/app/ui/viewer/) and what is asked about it (src/app/runtime/messages/ask-about-picture.js).
import assert from 'node:assert/strict';
import test from 'node:test';

import { questionAbout, startAskingAboutPictures, whatIsTaken } from '../src/app/runtime/messages/ask-about-picture.js';
import { createSubmitInputPreparationLifecycle } from '../src/app/runtime/features/submit-input-preparation-lifecycle.js';
import { LARGE, overPlace, seenPart } from '../src/app/ui/viewer/viewer-motion.js';
import { getViewerWords } from '../src/app/ui/viewer/viewer-words.js';
import { createDom } from './behaviours/helpers/create-dom.js';

const wait = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const PICTURE = { src: 'https://server.test/v1/pictures/a/b', page: 'https://www.site.test/cats', from: 'site.test', title: 'Ragdoll', words: 'A cat', width: 900, height: 600 };

/** Where the numbers of `overPlace` put the large picture, and what of it is left uncut. */
const landed = (large, { transform, clipPath }) => {
  const [x, y, scale] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(transform).slice(1).map(Number);
  const [top, right, bottom, left, round] = clipPath.match(/[\d.]+(?=px)/g).map(Number);
  const [width, height] = [large.width * scale, large.height * scale];
  const [l, t] = [large.left + large.width / 2 + x - width / 2, large.top + large.height / 2 + y - height / 2];
  return { picture: [l, t, width, height].map(Math.round), seen: [l + left * scale, t + top * scale, l + width - right * scale, t + height - bottom * scale].map(Math.round), round: Math.round(round * scale) };
};

test('the large picture starts exactly over the small one: its crop, its corners, and only what a row that scrolls lets see of it', () => {
  const { document, cleanup } = createDom('<div id="row"><div id="place"><img></div></div>');
  try {
    const [row, place] = [document.getElementById('row'), document.getElementById('place')];
    const box = (left, top, width, height) => () => ({ left, top, width, height, right: left + width, bottom: top + height });
    place.getBoundingClientRect = box(40, 100, 300, 300);
    row.getBoundingClientRect = box(20, 0, 260, 900);
    const styles = new Map([[row, { overflowX: 'auto', overflowY: 'hidden' }], [place, { overflowX: 'hidden', overflowY: 'hidden', borderTopLeftRadius: '14px' }], [place.firstChild, { objectPosition: '50% 30%' }]]);
    const view = { innerWidth: 393, innerHeight: 852, getComputedStyle: (node) => ({ display: 'block', ...styles.get(node) }) };
    // A wide picture in a square place: cut at both sides, and by the end of the row at 280.
    const wide = { left: 0, top: 295, width: 393, height: 262 };
    assert.deepEqual(landed(wide, overPlace(wide, place, view)), { picture: [-35, 100, 450, 300], seen: [40, 100, 280, 400], round: 14 });
    // A tall one: cut above and below, more below (30% from the top).
    const tall = { left: 46, top: 200, width: 300, height: 450 };
    assert.deepEqual(landed(tall, overPlace(tall, place, view)), { picture: [40, 55, 300, 450], seen: [40, 100, 280, 400], round: 14 });
    assert.match(LARGE.clipPath, /^inset\(0px 0px 0px 0px round 0px\)$/, 'the same kind of shape at both ends, or it cannot be moved from one to the other');
    // Scrolled away, or not in the page any more: there is no place to go back to.
    row.getBoundingClientRect = box(400, 0, 260, 900);
    assert.equal(seenPart(place, view), null);
    row.getBoundingClientRect = box(20, 0, 260, 900);
    place.remove();
    assert.equal(overPlace(tall, place, view), null);
  } finally { cleanup(); }
});

test('what the "+" offers follows the model: pictures and videos, frames of a video, or nothing; in a council one member is enough', () => {
  assert.deepEqual(whatIsTaken({ model: 'gemini-4-neon' }), { pictures: true, videos: true });
  assert.deepEqual(whatIsTaken({ model: 'opencode-go/glm-5.3' }), { pictures: false, videos: false });
  assert.deepEqual(whatIsTaken({ model: 'no-such-model' }), { pictures: false, videos: false });
  assert.equal(whatIsTaken({ model: 'google/gemini-nano-banana-3' }).videos, false);
  assert.equal(whatIsTaken({ model: 'opencode-go/glm-5.3', council: { enabled: true, participantModelIds: ['opencode-go/glm-5.3', 'gemini-4-neon'] } }).pictures, true);
});

test('a model that sees pictures is given the picture first and told which one it is; another one is told in words, and the message says so', async () => {
  const read = async (file, { name }) => ({ name, base64: `data:image/jpeg;base64,${file}` });
  const added = { name: 'mine.jpg' };
  const seen = await questionAbout({ text: 'Which kind?', files: [added], picture: { ...PICTURE, file: { blob: 'xx', name: 'A cat.jpg' } } }, read);
  assert.deepEqual([seen.userMessage, seen.uploadedFiles.map((one) => one.name), seen.quoteReference], ['Which kind?', ['A cat.jpg', 'mine.jpg'], null]);
  assert.match(seen.context, /“A cat”, title: Ragdoll, from site\.test/);
  assert.ok(!seen.context.includes('://'), 'an address in a message is a page to be read');
  const told = await questionAbout({ text: 'Which kind?', files: [], picture: { ...PICTURE, file: null } }, read);
  assert.deepEqual([told.uploadedFiles, told.quoteReference.text], [[], 'A cat · site.test']);
  assert.match(told.context, /You cannot see it/);
  const broken = await questionAbout({ text: 'x', files: [], picture: { ...PICTURE, file: { blob: 'xx', name: 'n' } } }, async () => { throw new Error('unreadable'); });
  assert.equal(broken.quoteReference.text, 'A cat · site.test');
});

test('what the model is told about the picture goes with the message and is not seen in it', async () => {
  const conversation = { id: 'c', messages: [], isTemporary: false };
  const lifecycle = createSubmitInputPreparationLifecycle({
    elements: { messageInput: { value: 'a draft' } }, getAbortController: () => null, setAbortController() {}, createAbortController: () => ({ signal: { aborted: false } }), getUploadedFiles: () => [], setUploadedFiles() { assert.fail('the files of the draft stay'); },
    getActiveConversation: () => conversation, updateSubmitButtonState() {}, getCouncilValidation: () => ({ ok: true }), showNotification() {}, renderCouncilControls() {}, isCouncilEnabled: () => false, getCouncilRuntimeTexts: () => ({}),
    addMessageToUI: () => ({ querySelector: () => ({}), scrollIntoView() {} }), renderHistorySidebar() {}, getAutoNaming: () => false, generateTitleAndSummary() {}, saveAppData: async () => {}, getAutoWebSearchEnabled: () => false, getAutoSearchNotice: () => '', renderInputIndicators() {}, adjustTextareaHeight() {}, renderFilePreviews() {}, requestFrame() {}
  });
  const { userParts } = await lifecycle.prepareSubmitResponse({ userMessage: 'Which kind?', uploadedFiles: [{ name: 'A cat.jpg', type: 'image/jpeg', size: 1, base64: 'data:image/jpeg;base64,eHg=' }], quoteReference: null, context: '[about it]', preserveComposer: true });
  assert.deepEqual([userParts[0], userParts[1].text, userParts[2].inlineData.name], [{ text: '[about it]', quoteContext: true }, 'Which kind?', 'A cat.jpg']);
});

/** The page with one picture in it, opened. `chat`: there is a message box here. */
async function opened(look, { chat = true, model = 'gemini-4-neon', inside = '' } = {}) {
  const { window, document, cleanup } = createDom(`${chat ? '<form id="chat-form"><div id="message-input"></div></form>' : ''}<div class="${inside}"><div id="place"><img></div></div>`);
  const before = Object.fromEntries(['getComputedStyle', 'ResizeObserver', 'fetch', 'innerWidth', 'innerHeight'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  Object.assign(globalThis, { getComputedStyle: window.getComputedStyle.bind(window), ResizeObserver: class { observe() {} disconnect() {} }, fetch: async () => { throw new Error('no net'); }, innerWidth: 393, innerHeight: 852 });
  const done = { finished: Promise.resolve(), cancel() {} };
  window.Element.prototype.animate = () => done;
  window.Element.prototype.getAnimations = () => [];
  window.Element.prototype.scrollTo = () => {};
  window.HTMLImageElement.prototype.decode = async () => {};
  const sent = [];
  document.addEventListener('noureon:send-message', ({ detail }) => sent.push(detail));
  const stop = startAskingAboutPictures({ document, getActiveConversation: () => ({ id: 'c', model }), read: async (file) => ({ name: file.name }) });
  try {
    const { openPictures } = await import('../src/app/ui/viewer/picture-viewer.js');
    await openPictures({ pictures: [{ ...PICTURE, place: document.getElementById('place') }], language: 'en' });
    await look({ document, sent, view: document.querySelector('.pv'), place: document.getElementById('place') });
  } finally {
    stop();
    for (const [name, had] of Object.entries(before)) { if (had) Object.defineProperty(globalThis, name, had); else delete globalThis[name]; }
    cleanup();
  }
}

test('the viewer: the site above opens the page, the picture has left its place; a question goes out in the conversation and the viewer is gone', async () => {
  await opened(async ({ document, sent, view, place }) => {
    const about = view.querySelector('.pv-about');
    assert.deepEqual([about.href, about.target, about.rel, view.querySelector('.pv-site').textContent, view.querySelector('.pv-title').textContent], [PICTURE.page, '_blank', 'noopener noreferrer', 'site.test', 'Ragdoll']);
    assert.equal(view.querySelector('.pv-save').getAttribute('aria-label'), 'Download');
    assert.equal(place.style.visibility, 'hidden');
    assert.deepEqual([...view.querySelectorAll('.pv-way')].map((one) => one.textContent), ['Picture', 'Video']);
    const [text, form] = [view.querySelector('.pv-text'), view.querySelector('.pv-ask')];
    assert.equal(view.querySelector('.pv-send').disabled, true, 'nothing to send yet');
    text.value = 'Which kind?';
    text.oninput();
    form.onsubmit({ preventDefault() {} });
    await wait(20);
    assert.deepEqual(sent.map((one) => [one.userMessage, one.quoteReference.text]), [['Which kind?', 'A cat · site.test']], 'the picture could not be read here: it is named');
    assert.equal(document.querySelector('.pv'), null);
    assert.equal(place.style.visibility, '');
  });
});

test('no "+" for a model that takes neither; no box on a shared page or in the conversation of someone else', async () => {
  await opened(async ({ view }) => { assert.ok(view.querySelector('.pv-text')); assert.equal(view.querySelector('.pv-add'), null); }, { model: 'opencode-go/glm-5.3' });
  await opened(async ({ view }) => { assert.equal(view.querySelector('.pv-ask'), null); view.querySelector('.pv-close').click(); await wait(); }, { chat: false });
  await opened(async ({ view }) => { assert.equal(view.querySelector('.pv-ask'), null); }, { inside: 'psh-viewer' });
});

test('a computer with a camera is offered it, one without is not; what it takes lies in the box, and why it could not is said there', async () => {
  const { window, document, cleanup } = createDom('<form id="chat-form"><div id="message-input"></div></form>');
  try {
    window.matchMedia = (query) => ({ matches: /pointer: fine/.test(query) });
    const ask = async (kinds) => {
      Object.defineProperty(window.navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { throw new Error('denied'); }, enumerateDevices: async () => kinds.map((kind) => ({ kind })) } });
      const stop = startAskingAboutPictures({ document, getActiveConversation: () => ({ id: 'c', model: 'gemini-4-neon' }) });
      await wait();
      const event = new CustomEvent('noureon:viewer-asks', { detail: { place: document.body } });
      document.dispatchEvent(event);
      stop();
      return event.detail.asking.camera;
    };
    assert.equal(await ask(['audioinput']), null);
    assert.equal(typeof await ask(['audioinput', 'videoinput']), 'function');

    const { createAskBox } = await import('../src/app/ui/viewer/viewer-ask.js');
    const words = getViewerWords('zh-TW');
    const box = (camera, takes = { pictures: true, videos: true }) => createAskBox({ takes, read: async () => ({}), camera, send: async () => {}, words }).dom;
    const names = (dom) => [...dom.querySelectorAll('.pv-way')].map((one) => one.textContent);
    assert.deepEqual(names(box(null)), ['圖片', '影片']);
    assert.deepEqual(names(box(() => {}, { pictures: false, videos: false })), []);
    const dom = box(({ take, fail }) => { fail('no camera'); take(new File(['x'], 'photo.jpg', { type: 'image/jpeg' })); });
    assert.deepEqual(names(dom), ['相機', '圖片', '影片']);
    dom.querySelector('.pv-way').click();
    assert.equal(dom.querySelector('.pv-note').textContent, 'no camera');
    assert.equal(dom.querySelectorAll('.pv-file img').length, 1);
    assert.equal(dom.querySelector('.pv-send').disabled, false);
  } finally { cleanup(); }
});

test('its words are there in the five languages', () => {
  const names = Object.keys(getViewerWords('zh-TW'));
  for (const language of ['en', 'fr', 'ru', 'es']) {
    assert.deepEqual(Object.keys(getViewerWords(language)), names);
    assert.notEqual(getViewerWords(language).ask, getViewerWords('zh-TW').ask);
  }
});
