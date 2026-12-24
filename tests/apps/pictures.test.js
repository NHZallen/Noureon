import assert from 'node:assert/strict';
import test from 'node:test';

import { createDom } from '../behaviours/helpers/create-dom.js';
import { withPicture } from '../../src/shared/apps/app-state.js';
import { find, openApp } from './helpers.js';

const picture = { src: 'https://server.test/v1/pictures/a/b', page: 'https://site.test/gates', from: 'site.test', title: 'Gates', width: 500, height: 350 };
const wait = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

/** What a program looks like on a page that has these pictures (`null`: none, or no key; a promise: being looked for). Pictures come from the net when `come` says so. */
async function drawn(code, has, look) {
  const { document, cleanup } = createDom('<div id="here"></div>');
  try {
    globalThis.ResizeObserver ||= class { observe() {} };
    const { createTreeView } = await import('../../src/app/ui/apps/app-view.js');
    const images = [];
    const make = document.createElement.bind(document);
    document.createElement = (name, ...more) => { const node = make(name, ...more); if (name === 'img') images.push(node); return node; };
    const room = await openApp(code);
    const root = document.getElementById('here');
    const pressed = [];
    const view = createTreeView(root, { press: (call) => { if (call) pressed.push(call); }, follow: async () => {}, words: { source: 'Source' }, language: 'en', picture: has });
    view.show(room.draw());
    const states = () => [...root.querySelectorAll('.aa-photo')].map((node) => node.dataset.state);
    await look({ root, pressed, states, come: (how = 'onload') => images.splice(0).forEach((image) => image[how]()), all: (selector) => [...root.querySelectorAll(selector)] });
    room.end();
  } finally { cleanup(); }
}

test('a photo waits in its place, then shows the picture, its name and where it is from', async () => {
  let give;
  await drawn('<Photo find="red gate" label="The gate" ratio="wide" />', () => new Promise((resolve) => { give = resolve; }), async ({ root, states, come }) => {
    assert.deepEqual(states(), ['waiting']);
    assert.equal(root.querySelector('.aa-photo-from').hidden, true);
    give(picture);
    await wait();
    assert.deepEqual(states(), ['waiting'], 'it is known, but not here yet');
    come();
    assert.deepEqual(states(), ['there']);
    const from = root.querySelector('.aa-photo-from');
    assert.deepEqual([from.textContent, from.href, from.target, from.rel], ['site.test', picture.page, '_blank', 'noopener noreferrer']);
    assert.equal(root.querySelector('.aa-photo-words').textContent, 'The gate');
  });
});

test('a picture alone comes near to its own form, so that a tall one keeps its head', async () => {
  await drawn('<Photo find="bird" ratio="wide" />', () => ({ ...picture, width: 600, height: 800 }), async ({ root, come }) => {
    come();
    const { style } = root.querySelector('.aa-photo');
    assert.deepEqual(['asked', 'near', 'own'].map((name) => Number(style.getPropertyValue(`--${name}`))), [1.6, 1.143, 0.75]);
  });
});

test('without a picture (none found, no key, or it cannot be loaded) there is no empty frame; the words and what can be pressed stay', async () => {
  const program = `<Card>
    <Photo find="a" label="Alone" />
    <Photo find="b" label="Pressed" onClick={() => {}} />
    <Media find="c" title="Title" note="Note" />
    <Compare items={[{ name: 'One', find: 'd' }, { name: 'Two', find: 'e' }]} rows={[['Size', 1, 2]]} />
    <Timeline items={[{ time: '09:00', title: 'Stop', find: 'f' }]} />
  </Card>`;
  const check = ({ states, all, root }) => {
    assert.deepEqual([...new Set(states())], ['none']);
    assert.ok(all('.aa-photo').every((node) => node.hidden));
    assert.deepEqual(all('.aa-photo-place').map((node) => node.hidden), [true, false]);
    assert.equal(all('.aa-tile').find((node) => !node.hidden).textContent, 'Pressed');
    assert.equal(all('[data-pictured]').length, 0);
    for (const words of ['Title', 'Note', 'One', 'Two', 'Size', 'Stop']) assert.ok(root.textContent.includes(words), words);
  };
  await drawn(program, () => null, async (page) => check(page));
  await drawn(program, async () => null, async (page) => { await wait(); check(page); });
  await drawn(program, () => picture, async (page) => { page.come('onerror'); check(page); });
});

test('a picture that can be pressed is pressed; the chosen one is marked', async () => {
  await drawn('const [n, setN] = useState(0);\n<Gallery>{["a", "b"].map((one, i) => <Photo key={one} find={one} label={one} onClick={() => setN(i)} selected={n === i} />)}</Gallery>', () => picture, async ({ all, come, pressed }) => {
    come();
    assert.deepEqual(all('.aa-photo').map((node) => Boolean(node.dataset.chosen)), [true, false]);
    all('.aa-photo-open')[1].click();
    assert.equal(pressed.length, 1);
    assert.deepEqual(all('.aa-photo').map((node) => node.picture()), [null, null], 'it is not one to look at in large');
  });
});

test('a block given where words go is drawn there; two of the same length share a capsule wide enough for both', async () => {
  const room = await openApp('<List><Row label="Shedding" value={<Bar value={3} max={5} />} /><Item label="Kind" value={<Badge>calm</Badge>} /><Item label="Price" value="9" /></List>');
  const tree = room.draw();
  assert.equal(find(tree, 'Bar').p.value, 3);
  assert.equal(find(tree, 'Row').p.value, undefined);
  assert.equal(find(tree, 'Row', 1).c[0].t, 'Badge');
  assert.equal(find(tree, 'Item').p.value, '9');
  room.end();
  await drawn('<Choice options={["布偶貓", "英國短毛貓", "俄羅斯藍貓"]} value="布偶貓" onChange={() => {}} />', () => null, async ({ root }) => {
    const box = root.querySelector('.aa-choice');
    assert.equal(box.dataset.long, undefined);
    assert.equal(box.style.getPropertyValue('--wide'), '285px');
  });
});

/** The host of the panels on a page with one answer whose message has this kept with it. */
async function hosted(uiState, { box = '<form id="chat-form"><textarea id="message-input"></textarea></form>' } = {}) {
  const dom = createDom(`${box}<div data-message-index="0" id="message"><div class="answer-app" data-code="${encodeURIComponent('<Photo find="red gate" />')}"></div></div>`);
  const { createAppHost } = await import('../../src/app/ui/apps/app-host.js');
  const asked = [];
  dom.document.addEventListener('noureon:panel-picture', ({ detail }) => { asked.push(detail.find); detail.found = Promise.resolve(null); });
  dom.document.getElementById('message').__astraRenderedMessage = { id: 'm', metadata: { uiState } };
  const tree = [{ t: 'Photo', p: { find: 'red gate' }, c: [] }];
  createAppHost({ client: { draft: async () => null, open: async () => ({ ok: true, tree, makes: [], room: { press: async () => {}, follow: async () => {}, keep: async () => null, pace() {}, close() {} } }) }, getLanguage: () => 'en', logger: {} }).hydrate(dom.document);
  await wait(20);
  return { ...dom, asked, photo: dom.document.querySelector('.aa-photo'), image: dom.document.querySelector('.aa-photo img') };
}

test('what is kept with the message is shown without looking again, also on a shared page, where nothing is ever looked for', async () => {
  const kept = withPicture(undefined, 'red gate', { link: '/v1/pictures/mark/address', width: 5, height: 4, page: 'https://site.test/', title: 'x' }, 1);
  for (const options of [{}, { box: '' }]) {
    const page = await hosted(kept, options);
    assert.deepEqual(page.asked, []);
    assert.notEqual(page.photo.dataset.state, undefined);
    page.cleanup();
  }
  const shared = await hosted(undefined, { box: '' });
  assert.deepEqual(shared.asked, []);
  assert.equal(shared.photo.dataset.state, 'none');
  shared.cleanup();
  const own = await hosted(undefined);
  assert.deepEqual(own.asked, ['red gate']);
  own.cleanup();
});

test('a conversation somebody shared cannot bring in a picture of another server or a page that is none', async () => {
  const { asShown } = await import('../../src/app/ui/apps/app-host.js');
  const good = { link: '/v1/pictures/mark/address', width: 5, height: 4, page: 'https://www.site.test/x', title: 'x' };
  assert.equal(asShown(good).from, 'site.test');
  assert.match(asShown(good).src, /^https:\/\/[^/]+\/v1\/pictures\/mark\/address$/);
  assert.deepEqual([asShown({ ...good, width: 'x', height: undefined })].map((one) => [one.width, one.height]), [[1, 1]]);
  for (const bad of [{ link: 'https://evil.test/1.png' }, { link: '//evil.test/v1/pictures/a/b' }, { link: '/v1/pictures/a/b?c' }, { link: '/v1/account' }, { page: 'javascript:alert(1)' }, { page: '' }]) assert.equal(asShown({ ...good, ...bad }), null, JSON.stringify(bad));
  assert.equal(asShown(null), null);
});
