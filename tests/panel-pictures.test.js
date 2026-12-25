import assert from 'node:assert/strict';
import test from 'node:test';

import fetchHandler from '../api/tinyfish-fetch.js';
import { createDecisionService } from '../src/app/runtime/decisions/decision-client.js';
import { createPictureFinder, inOrder, picturesOfPages, picturesOfTavily } from '../src/app/runtime/messages/panel-pictures.js';
import { createPictureChooser } from '../src/app/runtime/messages/picture-chooser.js';
import { buildPictureDecisionRequest, parsePictureDecisionResponse } from '../src/app/runtime/decisions/picture-decisions.js';
import { chosenIn } from '../src/app/runtime/messages/picture-judge.js';
import { startPanels } from '../src/app/runtime/messages/start-panels.js';
import { pictureOf, picturesLookedFor, withPanelState, withPicture } from '../src/shared/apps/app-state.js';
import { fits, isSign, namedAfter, wantsSign } from '../src/shared/apps/picture-choice.js';
import { createDom } from './behaviours/helpers/create-dom.js';

const entry = (url, more = {}) => ({ url, page: 'https://a.test/', title: 'A', ...more });
const picture = { link: '/v1/pictures/mark/address', width: 800, height: 600, page: 'https://a.test/', title: 'A' };
const numbered = (n) => ({ ...picture, link: `/v1/pictures/mark/address${n}`, title: `Page ${n}` });
/** The first that is found, as somebody who takes the first sheet. */
const firstOf = async (rounds) => (await rounds.next()).value?.pictures[0] ?? null;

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
  assert.deepEqual(await firstOf(find('red gate')), picture);
  const [search, look] = net.calls;
  assert.equal(search.key, 'Bearer tv');
  assert.deepEqual([search.body.query, search.body.include_images, search.body.safe_search, search.body.search_depth], ['red gate', true, true, 'basic']);
  assert.equal(look.key, undefined);
  assert.deepEqual(look.body, { words: 'red gate', candidates: [{ url: 'https://i.test/1.jpg', page: '', title: '' }, { page: 'https://p.test/', title: 'Gates' }], most: 3 });
  net.calls.length = 0;
  await firstOf(find('red gate', { look: true }));
  assert.deepEqual([net.calls[1].body.most, net.calls[1].body.sheet], [6, true], 'a sheet only when somebody can look at it');
  net.calls.length = 0;
  const rounds = find('red gate', { look: true });
  await rounds.next();
  await rounds.next();
  assert.deepEqual([net.calls.length, net.calls[2].body.without], [3, [picture.link]], 'none was right: the slower pages, without what was seen, and no second search');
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
  assert.equal(await firstOf(createPictureFinder({ getConfig: config, getApiKeyForProvider: keys({ tinyfish: 'tf' }), ...net })('red gate')), null, 'looked for, and there is none');
  assert.deepEqual(net.calls.map((call) => call.url.replace('https://server.test', '')), ['/api/tinyfish-search', '/v1/pictures', '/api/tinyfish-fetch', '/v1/pictures']);
  assert.deepEqual(net.calls[1].body.candidates.slice(0, 2), [{ page: 'https://0.test/', title: '' }, { page: 'https://1.test/', title: '' }]);
  assert.deepEqual(net.calls[2].body, { urls: ['https://0.test/', 'https://1.test/', 'https://2.test/', 'https://3.test/', 'https://4.test/', 'https://5.test/'], page_metadata: true });
  assert.deepEqual(await firstOf(createPictureFinder({ getConfig: config, getApiKeyForProvider: keys({ tinyfish: 'tf', tavily: 'tv' }), ...net })('red gate')), picture);
  answers['/v1/pictures'] = { picture };
  net.calls.length = 0;
  const rounds = createPictureFinder({ getConfig: config, getApiKeyForProvider: keys({ tinyfish: 'tf' }), ...net })('red gate');
  assert.deepEqual(await firstOf(rounds), picture);
  assert.equal(net.calls.length, 2, 'nothing is read by TinyFish when our server has found one');
  assert.deepEqual(await firstOf(rounds), picture);
  assert.equal(net.calls.length, 4, 'but when none of them was right');
  assert.equal((await rounds.next()).done, true);
});

test('what could not be looked for is an error and no answer', async () => {
  const net = network({});
  await assert.rejects(createPictureFinder({ getConfig: () => ({}), getApiKeyForProvider: keys({ tavily: 'tv' }), ...net })('x').next(), /HTTP 500/);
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
  let n = 0;
  const another = () => numbered(n += 1);
  let state = withPicture(undefined, '  Red   Gate ', picture, 5);
  state = withPicture(state, 'blue gate', null, 6);
  assert.equal(pictureOf(state, 'red gate').link, picture.link);
  assert.equal(pictureOf(state, 'BLUE gate').link, undefined);
  assert.equal(pictureOf(state, 'green gate'), null);
  state = withPanelState(state, { code: 'a', kept: { n: 1 }, words: 'x', codes: ['a'] }, 7);
  assert.equal(pictureOf(state, 'red gate').link, picture.link, 'setting something does not lose them');
  for (let i = 0; i < 20; i += 1) state = withPicture(state, `n${i}`, another(), 8);
  assert.equal(picturesLookedFor(state).length, 12);
  // One sign for three sights, as it is in messages from before: none of them has a picture, so each is looked for anew.
  const old = { v: 1, at: 1, pictures: [{ find: '台北101', ...picture }, { find: '龍山寺', ...picture }, { find: '故宮', ...numbered(1) }, { find: 'x', looked: true }, { find: 'y', looked: true }] };
  assert.deepEqual(picturesLookedFor(old), ['故宮', 'x', 'y']);
  assert.equal(pictureOf(old, '龍山寺'), null);
});

test('what was kept before pictures were looked at is looked for once more when it is nothing or the sign of a site', () => {
  const at = (address) => ({ link: `/v1/pictures/mark/${Buffer.from(address).toString('base64url')}`, width: 800, height: 600, page: 'https://a.test/' });
  const sign = at('https://www.taiwan.net.tw/att/ogimg.jpg');
  const old = { v: 1, at: 1, pictures: [{ find: '台北101', ...sign }, { find: '士林夜市' }, { find: '龍山寺', ...at('https://a.test/temple.jpg?a=1') }, { find: 'logo of taiwan', ...at('https://b.test/logo.png') }] };
  assert.deepEqual(picturesLookedFor(old), ['龍山寺', 'logo of taiwan'], 'a photo stays, and so does a logo that was asked for');
  // Once is enough: what is found now stays, whatever it is called.
  const now = withPicture(withPicture(old, '台北101', sign), '士林夜市', null);
  assert.deepEqual(picturesLookedFor(now), ['龍山寺', 'logo of taiwan', '台北101', '士林夜市']);
});

/** A chat with one answer; `message: false` while it is still being written. */
function page({ key = 'tavily', found = (words) => [{ ...picture, link: `/v1/pictures/mark/${words.replace(/\W/g, '-')}` }], written = true } = {}) {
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
    loadFinder: async () => ({
      createPictureFinder: () => async function* look(words) { calls.looked.push(words); if (found instanceof Error) throw found; yield { pictures: found(words) }; },
      createPictureChooser: () => ({ canLook: () => false, bringing: (work) => work(), choose: async ({ found: { pictures } }) => pictures })
    }),
    setTimer: (run) => { timers.push(run); return timers.length; }, clearTimer: () => {}, now: () => 9, logger: {}
  });
  const ask = (find) => { const detail = { element, find, found: null }; dom.document.dispatchEvent(new CustomEvent('noureon:panel-picture', { detail })); return detail.found; };
  return { ...dom, element, message, calls, ask, finish, stop, rest: () => timers.splice(0).forEach((run) => run()) };
}

test('a picture that was found goes into the message; asked for again it is looked for once', async () => {
  const chat = page({ found: () => [picture] });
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
  const chat = page({ written: false, found: () => [picture] });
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

test('in one answer no two things get the same picture: the second gets the next that fits, or none', async () => {
  const chat = page({ key: 'tinyfish', found: (words) => (words === 'gate' ? [picture, numbered(1)] : words === 'market' ? [picture, numbered(2)] : [picture]) });
  try {
    const got = await Promise.all([chat.ask('gate'), chat.ask('market'), chat.ask('tower')]);
    assert.deepEqual(got.map((one) => one?.link ?? null), [picture.link, numbered(2).link, null]);
    assert.deepEqual(chat.message.metadata.uiState.pictures.map((one) => one.link), [picture.link, numbered(2).link, undefined]);
  } finally { chat.stop(); chat.cleanup(); }
});

test('what a sign is called, and how much of what is looked for a text speaks of', () => {
  for (const name of ['ogimg.jpg', 'SocialShare.png', 'FBsharelogo.jpg', 'og-image.png', 'x/og/a.webp', 'Taipei_101_logo.svg.png', 'opengraph.png', 'banner.png', 'FB-Large-Gold.png', 'no-image/default.jpg']) assert.equal(isSign(`https://a.test/i/${name}`), true, name);
  for (const name of ['catalogo/uno.jpg', 'photograph.jpg', 'dogs.jpg', 'iconic-tower.jpg', 'blogimg/7.jpg', 'shared/7.jpg', 'images/pic_93_7.jpg', 'media/large/7.jpg']) assert.equal(isSign(`https://logo.test/${name}`), false, name);
  assert.ok(fits('龍山寺 台北', '臺北龍山寺') > 0.9);
  assert.ok(fits('龍山寺 台北 古蹟', '台北車站') < 0.4);
  assert.ok(fits('九份老街夜景', '九份老街') >= 0.4);
  assert.ok(fits('Longshan Temple Taipei', 'Taipei Main Station') < 0.4);
  assert.equal(fits('', 'x'), 0);
  assert.deepEqual(namedAfter('士林夜市', [{ url: 'https://a.test/1.jpg', alt: '參拜民眾' }, { url: `https://a.test/${encodeURIComponent('士林夜市')}.jpg` }, { url: 'https://a.test/logo.png', alt: '士林夜市' }]), [`https://a.test/${encodeURIComponent('士林夜市')}.jpg`]);
  assert.deepEqual(['Nike logo', '法國國旗', 'флаг Франции'].map(wantsSign), [true, true, true]);
  assert.deepEqual(['Ragdoll cat', '龍山寺 台北', 'Flagstaff'].map(wantsSign), [false, false, false]);
});

const three = [1, 2, 3].map(numbered);
const shown = { pictures: three, sheet: 'c2hlZXQ=' };
const answers = (shows, best) => ({ answers: { ...Object.fromEntries(shows.map((noul, i) => [`shows_${i + 1}`, { type: 'noul', noul }])), best: { type: 'choice', choice: `picture_${best.indexOf(Math.max(...best)) + 1}`, probabilities: Object.fromEntries(best.map((much, i) => [`picture_${i + 1}`, much])) } } });

test('the question to the decision model: the sheet as a picture, whether each shows it, which is best; the form of each provider', async () => {
  const request = buildPictureDecisionRequest({ find: '龍山寺 台北', titles: ['a', '', 'c', 'd'], sheet: 'c2hlZXQ=', model: 'typesafe/jev-1.16' });
  assert.deepEqual(request.state[1], { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,c2hlZXQ=' } });
  assert.deepEqual(Object.keys(request.questions), ['shows_1', 'shows_2', 'shows_3', 'shows_4', 'best']);
  assert.match(request.questions.shows_4.instructions, /number 4 in its corner \(lower row, left\)/);
  assert.deepEqual(Object.keys(request.questions.best.criteria), ['picture_1', 'picture_2', 'picture_3', 'picture_4']);
  assert.equal(buildPictureDecisionRequest({ find: 'x', titles: [], sheet: 'x' }), null);
  assert.deepEqual(Object.keys(buildPictureDecisionRequest({ find: 'x', titles: ['a'], sheet: 'x' }).questions), ['shows_1'], 'one picture is no choice');
  assert.deepEqual(parsePictureDecisionResponse(answers([0.2, 0.8, 0.9], [0.1, 0.6, 0.3])), { fit: [1, 2] });
  assert.deepEqual(parsePictureDecisionResponse(answers([0.2, 0.1, 0.4], [0.1, 0.6, 0.3])), { fit: [] });
  for (const none of [null, {}, { answers: {} }, { answers: { best: { choice: 'picture_1' } } }]) assert.equal(parsePictureDecisionResponse(none), null);
  const sent = [];
  const service = createDecisionService({ getApiKey: (provider) => `${provider}-key`, getModel: () => 'gemini-decision-2', fetchImpl: async (url, init) => { sent.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok: true, json: async () => answers([0.9], [1]) }; } });
  assert.deepEqual(await service.ask(buildPictureDecisionRequest, parsePictureDecisionResponse, { find: 'x', titles: ['a'], sheet: 'c2hlZXQ=' }), { fit: [0] });
  assert.equal(sent[0].headers['x-goog-api-key'], 'gemini-key');
  assert.deepEqual(sent[0].body.input[1], { type: 'image', data: 'c2hlZXQ=', mime_type: 'image/jpeg' });
  assert.equal(sent[0].body.input[0].type, 'text');
});

/** A chooser with the keys given, a model that sees or not, and what was asked of whom. */
function chooser({ decision = null, reply = '{}', provider = 'gemini', given = {} } = {}) {
  const asked = { decisions: 0, model: [] };
  const timers = [];
  let time = 1000;
  const made = createPictureChooser({
    getConfig: () => ({}), getApiKeyForProvider: keys(given), now: () => time, setTimer: (run) => timers.push(run), clearTimer: () => {},
    fetchImpl: async () => { asked.decisions += 1; if (!decision) return { ok: false, status: 500 }; return { ok: true, json: async () => decision }; },
    streamApiCall: async (parts, onChunk, _signal, _search, options) => { asked.model.push({ parts, options }); if (reply instanceof Error) throw reply; onChunk(reply); }
  });
  return { ...made, asked, modelInfo: { id: 'm', provider }, later: (ms) => { time += ms; }, rest: () => timers.splice(0).forEach((run) => run()) };
}

test('the decision model chooses when there is a key for it; the model of the answer when not, and only when it sees pictures; else the order of the server stands', async () => {
  const both = chooser({ given: { openrouter: 'or' }, decision: answers([0.1, 0.7, 0.9], [0.1, 0.2, 0.7]) });
  assert.deepEqual(await both.choose({ find: 'gate', found: shown, modelInfo: both.modelInfo }), [three[2], three[1]]);
  assert.deepEqual([both.asked.decisions, both.asked.model.length], [1, 0]);

  const seeing = chooser({ reply: 'Here: {"1":[2,9,2],"2":[]}' });
  assert.equal(seeing.canLook(seeing.modelInfo), true);
  let open;
  const other = seeing.bringing(() => new Promise((resolve) => { open = resolve; }));
  const [first, second] = [seeing.choose({ find: 'gate', found: shown, modelInfo: seeing.modelInfo, question: 'Q' }), seeing.choose({ find: 'tower', found: shown, modelInfo: seeing.modelInfo, question: 'Q' })];
  assert.equal(seeing.asked.model.length, 0, 'another sheet is on its way');
  open();
  await other;
  seeing.rest();
  assert.deepEqual([await first, await second], [[three[1]], []]);
  assert.equal(seeing.asked.model.length, 1, 'one question for both');
  assert.equal(seeing.asked.model[0].parts.filter((part) => part.inlineData).length, 2);
  assert.match(seeing.asked.model[0].parts[0].text, /The person asked: Q/);

  const blind = chooser({ provider: 'nvidia' });
  assert.equal(blind.canLook(blind.modelInfo), false);
  assert.deepEqual(await blind.choose({ find: 'gate', found: shown, modelInfo: blind.modelInfo }), three);
  assert.equal(blind.asked.model.length, 0);
});

test('whoever fails is passed over, and is not asked again for a while', async () => {
  const chat = chooser({ given: { openrouter: 'or' }, reply: new Error('no pictures here') });
  assert.deepEqual(await chat.choose({ find: 'gate', found: shown, modelInfo: chat.modelInfo }), three, 'the order of the server');
  assert.deepEqual([chat.asked.decisions, chat.asked.model.length], [1, 1]);
  await chat.choose({ find: 'gate', found: shown, modelInfo: chat.modelInfo });
  assert.deepEqual([chat.asked.decisions, chat.asked.model.length], [2, 1]);
  assert.equal(chat.canLook(chat.modelInfo), false, 'neither now');
  chat.later(11 * 60_000);
  assert.equal(chat.canLook(chat.modelInfo), true);
});

test('the answer of a model that writes is read whatever stands around it; one that cannot be read is no answer', () => {
  const rows = [{ titles: ['a', 'b', 'c'] }, { titles: ['a'] }, { titles: ['a'] }];
  assert.deepEqual(chosenIn('<think>{"1":[1]}</think>```json\n{"1":[3,1],"2":1}\n```', rows), [[2, 0], [0], null]);
  assert.equal(chosenIn('Picture two.', rows), null);
});
