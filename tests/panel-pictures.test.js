import assert from 'node:assert/strict';
import test from 'node:test';

import fetchHandler from '../api/tinyfish-fetch.js';
import { createPictureFinder, inOrder, picturesOfPages, picturesOfTavily } from '../src/app/runtime/messages/panel-pictures.js';
import { startPanels } from '../src/app/runtime/messages/start-panels.js';
import { pictureOf, picturesLookedFor, withPanelState, withPicture } from '../src/shared/apps/app-state.js';
import { createDom } from './behaviours/helpers/create-dom.js';

const entry = (url, more = {}) => ({ url, page: 'https://a.test/', title: 'A', ...more });
const picture = { link: '/v1/pictures/mark/address', width: 800, height: 600, page: 'https://a.test/', title: 'A' };

test('of what was found the likely pictures come first; a logo, a title card and an address that ends tomorrow come last', () => {
  const list = inOrder([
    entry('https://a.test/og/title.png'), entry('https://a.test/logo.png'), entry('https://a.test/cat.jpg?X-Amz-Expires=300&X-Amz-Signature=1'),
    entry('https://a.test/cat.jpg'), entry('https://a.test/cat.jpg'), entry('https://a.test/cat.svg'), entry('data:image/png;base64,xx'), entry(''),
    entry('https://www.instagram.com/p/1.jpg'), entry('https://media.gettyimages.com/id/1/cat.jpg')
  ]).map((one) => one.url);
  assert.deepEqual(list, ['https://a.test/cat.jpg', 'https://media.gettyimages.com/id/1/cat.jpg', 'https://a.test/og/title.png', 'https://a.test/logo.png', 'https://a.test/cat.jpg?X-Amz-Expires=300&X-Amz-Signature=1']);
  assert.equal(inOrder(Array.from({ length: 40 }, (_one, i) => entry(`https://a.test/${i}.jpg`))).length, 12);
});

test('Tavily: its own pictures with the page they are on when it says so, then those of the pages', () => {
  const found = picturesOfTavily({
    images: [{ url: 'https://i.test/1.jpg', description: 'A red gate' }, 'https://i.test/2.jpg'],
    results: [{ url: 'https://p.test/', title: 'Gates', images: ['https://i.test/2.jpg', { url: 'https://i.test/3.jpg' }, 'https://i.test/4.jpg'] }]
  });
  assert.deepEqual(found.map((one) => one.url), ['https://i.test/1.jpg', 'https://i.test/2.jpg', 'https://i.test/2.jpg', 'https://i.test/3.jpg']);
  assert.deepEqual([found[0].page, found[0].title], ['', 'A red gate']);
  assert.deepEqual([found[1].page, found[1].title], ['https://p.test/', 'Gates']);
  assert.deepEqual(picturesOfTavily({ error: 'x' }), []);
});

test('TinyFish: the picture a page names as its own, in the order of the search, and what is named after the words', () => {
  const page = (url, og, links = []) => ({ url, final_url: `${url}end`, title: url, page_metadata: { og: og ? { image: [og] } : {} }, image_links: links });
  const data = { results: [page('https://b.test/', 'https://b.test/b.jpg'), page('https://a.test/', '', ['https://a.test/plant_logo.png', 'https://a.test/Zamioculcas_zamiifolia_2.jpg', 'https://a.test/Zamioculcas.gif', 'https://a.test/3.jpg'])] };
  const found = inOrder(picturesOfPages(data, [{ url: 'https://a.test/' }, { url: 'https://b.test/' }], 'Zamioculcas zamiifolia potted plant'));
  assert.deepEqual(found.map((one) => [one.url, one.page]), [['https://a.test/Zamioculcas_zamiifolia_2.jpg', 'https://a.test/end'], ['https://b.test/b.jpg', 'https://b.test/end']]);
  assert.deepEqual(inOrder(picturesOfPages({ results: [page('https://a.test/', '', ['https://a.test/1.jpg'])] }, [], '九份老街')), []);
});

/** A network that answers as told, and what it was asked. */
function network(answers) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, key: init.headers.Authorization });
    const answer = answers[url.replace('https://server.test', '')];
    if (answer === undefined) return { ok: false, status: 500 };
    return { ok: true, status: 200, json: async () => (typeof answer === 'function' ? answer(body) : answer) };
  };
  return { calls, fetchImpl, serverUrl: 'https://server.test' };
}
const keys = (given) => (provider) => given[provider] || '';

test('the finder asks the chosen source with the key of the person, shows our server only addresses, and never the key', async () => {
  const net = network({ '/api/tavily-search': { images: ['https://i.test/1.jpg'], results: [{ url: 'https://p.test/', title: 'Gates' }] }, '/v1/pictures': { picture } });
  const find = createPictureFinder({ getConfig: () => ({}), getApiKeyForProvider: keys({ tavily: 'tv' }), ...net });
  assert.deepEqual(await find('red gate'), picture);
  const [search, look] = net.calls;
  assert.equal(search.key, 'Bearer tv');
  assert.deepEqual([search.body.query, search.body.include_images, search.body.safe_search, search.body.search_depth], ['red gate', true, true, 'basic']);
  assert.equal(look.key, undefined);
  assert.deepEqual(look.body, { words: 'red gate', candidates: [{ url: 'https://i.test/1.jpg', page: '', title: '' }, { page: 'https://p.test/', title: 'Gates' }] });
});

test('with TinyFish the pages are searched and our server looks in them; only when it finds nothing they are read by TinyFish, and then the other source is asked, if there is a key', async () => {
  const answers = {
    '/api/tinyfish-search': { results: [{ url: 'https://www.pinterest.com/1' }, ...Array.from({ length: 9 }, (_one, i) => ({ url: `https://${i}.test/` }))] },
    '/api/tinyfish-fetch': ({ urls }) => ({ results: urls.map((url) => ({ url, page_metadata: { og: { image: [`${url}1.jpg`] } } })) }),
    '/api/tavily-search': { images: ['https://i.test/t.jpg'] },
    '/v1/pictures': ({ candidates }) => ({ picture: candidates[0].url?.includes('/t.jpg') ? picture : null })
  };
  const net = network(answers);
  const config = () => ({ searchProvider: 'tinyfish' });
  assert.equal(await createPictureFinder({ getConfig: config, getApiKeyForProvider: keys({ tinyfish: 'tf' }), ...net })('red gate'), null, 'looked for, and there is none');
  assert.deepEqual(net.calls.map((call) => call.url.replace('https://server.test', '')), ['/api/tinyfish-search', '/v1/pictures', '/api/tinyfish-fetch', '/v1/pictures']);
  assert.deepEqual(net.calls[1].body.candidates.slice(0, 2), [{ page: 'https://0.test/', title: '' }, { page: 'https://1.test/', title: '' }]);
  assert.deepEqual(net.calls[2].body, { urls: ['https://0.test/', 'https://1.test/', 'https://2.test/', 'https://3.test/', 'https://4.test/', 'https://5.test/'], page_metadata: true });
  assert.deepEqual(await createPictureFinder({ getConfig: config, getApiKeyForProvider: keys({ tinyfish: 'tf', tavily: 'tv' }), ...net })('red gate'), picture);
  answers['/v1/pictures'] = { picture };
  net.calls.length = 0;
  assert.deepEqual(await createPictureFinder({ getConfig: config, getApiKeyForProvider: keys({ tinyfish: 'tf' }), ...net })('red gate'), picture);
  assert.equal(net.calls.length, 2, 'nothing is read by TinyFish when our server has found one');
});

test('what could not be looked for is an error and no answer', async () => {
  const net = network({});
  await assert.rejects(createPictureFinder({ getConfig: () => ({}), getApiKeyForProvider: keys({ tavily: 'tv' }), ...net })('x'), /HTTP 500/);
});

test('the way to TinyFish: with page_metadata only what a page says of itself comes back, never its text', async () => {
  const real = globalThis.fetch;
  let sent = null;
  globalThis.fetch = async (_url, init) => { sent = JSON.parse(init.body); return { ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ results: [{ url: 'https://a.test/', final_url: 'https://a.test/', title: 'A', text: 'long', page_metadata: { og: { image: ['https://a.test/1.jpg'] }, other: { x: 1 } }, image_links: Array.from({ length: 200 }, (_one, i) => `https://a.test/${i}.jpg`) }] }) }; };
  const response = { statusCode: 0, body: '', status(code) { this.statusCode = code; return this; }, setHeader() {}, end(text) { this.body = text; }, json(value) { this.body = JSON.stringify(value); } };
  try { await fetchHandler({ method: 'POST', headers: { authorization: 'Bearer k' }, body: { urls: ['https://a.test/'], page_metadata: true } }, response); } finally { globalThis.fetch = real; }
  assert.deepEqual([sent.page_metadata, sent.image_links, sent.per_url_timeout_ms], [true, true, 6000]);
  const [page] = JSON.parse(response.body).results;
  assert.deepEqual(Object.keys(page), ['url', 'final_url', 'title', 'page_metadata', 'image_links']);
  assert.deepEqual(page.page_metadata, { og: { image: ['https://a.test/1.jpg'] } });
  assert.equal(page.image_links.length, 60);
});

test('pictures are kept beside what was set, twelve at most, and "there is none" is kept too', () => {
  let state = withPicture(undefined, '  Red   Gate ', picture, 5);
  state = withPicture(state, 'blue gate', null, 6);
  assert.equal(pictureOf(state, 'red gate').link, picture.link);
  assert.equal(pictureOf(state, 'BLUE gate').link, undefined);
  assert.equal(pictureOf(state, 'green gate'), null);
  state = withPanelState(state, { code: 'a', kept: { n: 1 }, words: 'x', codes: ['a'] }, 7);
  assert.equal(pictureOf(state, 'red gate').link, picture.link, 'setting something does not lose them');
  for (let i = 0; i < 20; i += 1) state = withPicture(state, `n${i}`, picture, 8);
  assert.equal(picturesLookedFor(state).length, 12);
});

/** A chat with one answer; `message: false` while it is still being written. */
function page({ key = 'tavily', found = picture, written = true } = {}) {
  const dom = createDom('<div id="message"></div>');
  const calls = { saved: 0, looked: [] };
  const message = { id: 'm1', role: 'model', parts: [{ text: 'x' }] };
  const conversation = { id: 'c1', messages: [] };
  const element = dom.document.getElementById('message');
  const finish = () => { conversation.messages.push(message); element.__astraRenderedMessage = message; };
  if (written) finish();
  const timers = [];
  const stop = startPanels({
    document: dom.document, dataStore: { getConversations: () => [conversation] }, getActiveConversation: () => conversation, saveAppData: async () => { calls.saved += 1; },
    streamApiCall: async () => {}, normalizeConversationModel: () => ({}), getConfig: () => ({ searchProvider: key }), getApiKeyForProvider: (name) => (name === key ? 'k' : ''),
    loadFinder: async () => ({ createPictureFinder: () => async (words) => { calls.looked.push(words); if (found instanceof Error) throw found; return found; } }),
    setTimer: (run) => { timers.push(run); return timers.length; }, clearTimer: () => {}, now: () => 9, logger: {}
  });
  const ask = (find) => { const detail = { element, find, found: null }; dom.document.dispatchEvent(new CustomEvent('noureon:panel-picture', { detail })); return detail.found; };
  return { ...dom, element, message, calls, ask, finish, stop, rest: () => timers.splice(0).forEach((run) => run()) };
}

test('a picture that was found goes into the message; asked for again it is looked for once', async () => {
  const chat = page();
  try {
    const [one, two] = await Promise.all([chat.ask('Red gate'), chat.ask(' red  gate ')]);
    assert.deepEqual([one, two], [picture, picture]);
    assert.deepEqual(chat.calls.looked, ['Red gate']);
    assert.equal(pictureOf(chat.message.metadata.uiState, 'red gate').link, picture.link);
    chat.rest();
    assert.ok(chat.calls.saved > 0);
  } finally { chat.stop(); chat.cleanup(); }
});

test('found while the answer is still being written, it is kept when that has become a message', async () => {
  const chat = page({ written: false });
  try {
    await chat.ask('red gate');
    assert.equal(chat.message.metadata, undefined);
    chat.finish();
    chat.element.dispatchEvent(new CustomEvent('noureon:reply-settled', { bubbles: true }));
    assert.equal(pictureOf(chat.message.metadata.uiState, 'red gate').link, picture.link);
  } finally { chat.stop(); chat.cleanup(); }
});

test('no key, no picture; six at most with Tavily, whose searches cost, twelve with TinyFish; what failed may be tried again', async () => {
  for (const [key, most] of [['none', 0], ['tavily', 6], ['tinyfish', 12]]) {
    const chat = page({ key });
    try {
      const asked = Array.from({ length: 15 }, (_one, i) => chat.ask(`thing ${i}`));
      assert.equal(asked.filter(Boolean).length, most, key);
      await Promise.all(asked);
      assert.equal(chat.calls.looked.length, most);
    } finally { chat.stop(); chat.cleanup(); }
  }
  const chat = page({ found: new Error('offline') });
  try {
    assert.equal(await chat.ask('red gate'), null);
    assert.equal(chat.message.metadata, undefined, 'that is no answer to keep');
    await chat.ask('red gate');
    assert.equal(chat.calls.looked.length, 2);
  } finally { chat.stop(); chat.cleanup(); }
});
