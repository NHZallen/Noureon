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
    const opened = [];
    const view = createTreeView(root, { enlarge: (what) => opened.push(what), press: (call) => { if (call) pressed.push(call); }, follow: async () => {}, words: { source: 'Source', larger: 'Enlarge' }, language: 'en', picture: has });
    view.show(room.draw());
    const states = () => [...root.querySelectorAll('.aa-photo')].map((node) => node.dataset.state);
    await look({ root, pressed, opened, states, come: (how = 'onload') => { images.splice(0).forEach((image) => image[how]()); return wait(); }, all: (selector) => [...root.querySelectorAll(selector)] });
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
    await come();
    assert.deepEqual(states(), ['there']);
    const from = root.querySelector('.aa-photo-from');
    assert.deepEqual([from.textContent, from.href, from.target, from.rel], ['site.test', picture.page, '_blank', 'noopener noreferrer']);
    assert.equal(root.querySelector('.aa-photo-words').textContent, 'The gate');
  });
});

test('a picture alone comes near to its own form, so that a tall one keeps its head', async () => {
  await drawn('<Photo find="bird" ratio="wide" />', () => ({ ...picture, width: 600, height: 800 }), async ({ root, come }) => {
    await come();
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
  await drawn(program, () => picture, async (page) => { await page.come('onerror'); check(page); });
});

test('a picture that can be pressed is pressed; the chosen one is marked', async () => {
  await drawn('const [n, setN] = useState(0);\n<Gallery>{["a", "b"].map((one, i) => <Photo key={one} find={one} label={one} onClick={() => setN(i)} selected={n === i} />)}</Gallery>', () => picture, async ({ all, come, pressed, opened }) => {
    await come();
    assert.deepEqual(all('.aa-photo').map((node) => Boolean(node.dataset.chosen)), [true, false]);
    all('.aa-photo-open')[1].click();
    assert.equal(pressed.length, 1);
    assert.equal(opened.length, 0);
    assert.deepEqual(all('.aa-photo').map((node) => node.picture()), [null, null], 'it is not one to look at in large');
  });
});

test('a picture beside the words of something to choose opens; the words choose, and so does the picture where there is nothing else', async () => {
  const media = 'const [mine, setMine] = useState(0);\n<List>{["a", "b"].map((one, i) => <Media key={one} find={one} title={one} note="note" size="medium" selected={mine === i} onClick={() => setMine(i)} />)}</List>';
  await drawn(media, () => picture, async ({ all, come, pressed, opened }) => {
    await come();
    all('.aa-photo-open')[1].click();
    assert.deepEqual([pressed.length, opened.length, opened[0]?.at], [0, 1, 1]);
    all('.aa-media-title')[1].click();
    assert.equal(pressed.length, 1);
  });
  await drawn(media, () => null, async ({ all, pressed }) => {
    all('.aa-media')[1].click();
    assert.equal(pressed.length, 1);
  });
  await drawn('const [on, setOn] = useState(false);\n<Box selected={on} onClick={() => setOn(!on)}><Photo find="a" /></Box>', () => picture, async ({ all, come, pressed }) => {
    await come();
    all('.aa-photo-open')[0].click();
    assert.equal(pressed.length, 1);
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

// Allen, 2026-12-25: on a computer several pictures stand there one at a time with arrows; one alone needs none, and what is chosen among is seen together.
test('a gallery shows one picture at a time where there are several to look at; not for one alone, for pictures to choose from, or for a row of a given size', async () => {
  const [a, b] = ['<Photo find="a" label="A" />', '<Photo find="b" label="B" />'];
  for (const [code, one] of [
    [`<Gallery>${a}${b}</Gallery>`, '1'], [`<Gallery>${a}</Gallery>`, undefined], [`<Gallery each={120}>${a}${b}</Gallery>`, undefined],
    [`<Gallery>${a}<Photo find="b" onClick={() => {}} /></Gallery>`, undefined], [`<Gallery>${a}<Text>words</Text></Gallery>`, undefined]
  ]) {
    await drawn(code, () => picture, async ({ root, come }) => {
      come();
      const gallery = root.querySelector('.aa-gallery');
      assert.equal(gallery.dataset.one, one, code);
      if (!one) return;
      assert.deepEqual([...gallery.querySelectorAll('.aa-turn')].map((node) => node.dataset.way), ['back', 'on']);
    });
  }
});

test('a picture whose name is the title right under it does not say it twice', async () => {
  for (const [title, hidden] of [['The gate', true], ['Another', false]]) {
    await drawn(`<Card><Photo find="gate" label="The gate" /><Title>${title}</Title></Card>`, () => picture, async ({ root, come }) => {
      come();
      assert.equal(root.querySelector('.aa-photo-words').hidden, hidden);
    });
  }
});

/** The host of the panels on a page with one answer whose message has this kept with it. */
async function hosted(uiState, { code = '<Photo find="red gate" />', finds = ['red gate'], box = '<form id="chat-form"><textarea id="message-input"></textarea></form>' } = {}) {
  const dom = createDom(`${box}<div data-message-index="0" id="message"><div class="answer-app" data-code="${encodeURIComponent(code)}"></div></div>`);
  const { createAppHost } = await import('../../src/app/ui/apps/app-host.js');
  const asked = [];
  dom.document.addEventListener('noureon:panel-picture', ({ detail }) => { if (detail.look && !asked.includes(detail.find)) asked.push(detail.find); if (asked.includes(detail.find)) detail.found = Promise.resolve(null); });
  dom.document.getElementById('message').__astraRenderedMessage = { id: 'm', metadata: { uiState } };
  const tree = [{ t: 'Photo', p: { find: 'red gate' }, c: [] }];
  createAppHost({ client: { draft: async () => null, open: async () => ({ ok: true, tree, makes: [], finds, room: { press: async () => {}, follow: async () => {}, keep: async () => null, pace() {}, close() {} } }) }, getLanguage: () => 'en', logger: {} }).hydrate(dom.document);
  await wait(20);
  dom.document.querySelector('.aa-photo img')?.onload?.();
  return { ...dom, cleanup: () => { dom.document.body.replaceChildren(); dom.cleanup(); }, asked, photo: dom.document.querySelector('.aa-photo'), image: dom.document.querySelector('.aa-photo img') };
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

test('what the other states of a panel show is looked for with the first one, not when it is pressed', async () => {
  const code = "const cats = [['A', 'red gate'], ['B', 'blue gate']];\n<Photo find={cats[n][1]} />";
  const page = await hosted(undefined, { code, finds: ['red gate', 'blue gate'] });
  assert.deepEqual(page.asked, ['red gate', 'blue gate']);
  page.cleanup();
  const days = Array.from({ length: 30 }, (_one, i) => `moon day ${i}`);
  const many = await hosted(undefined, { finds: ['red gate', ...days] });
  assert.deepEqual(many.asked, ['red gate'], 'words the program puts together, one for every day of a slider, are not');
  many.cleanup();
});

test('the check has seen every picture a panel can show; what it typed itself is none', async () => {
  const code = `const cats = [['A', 'one'], ['B', 'two'], ['C', 'three']];
const [n, setN] = useState(0);
const [text, setText] = useState('');
<Card><Photo find={cats[n][1]} /><Choice options={['A', 'B', 'C']} value={cats[n][0]} onChange={(v) => setN(cats.findIndex((c) => c[0] === v))} />
<Media find="four" title="4" /><Timeline items={[{ time: '1', title: 'x', find: 'five' }]} /><Field label="x" value={text} onChange={setText} />{text && <Photo find={text} />}</Card>`;
  const { tryApp } = await import('../../src/app/ui/apps/room/app-check.js');
  const { compileApp } = await import('../../src/app/ui/apps/room/app-compiler.js');
  const { loadEngine } = await import('./helpers.js');
  const [engine, app] = [await loadEngine(), compileApp(code)];
  const { finds } = tryApp(() => engine(app, { language: 'en' }));
  assert.deepEqual(finds.slice(0, 3), ['one', 'four', 'five'], 'what is seen first comes first');
  assert.deepEqual(finds.slice(3).sort(), ['three', 'two']);
});

test('while the model writes, words are looked for when they are written to their end', async () => {
  const dom = createDom('<form id="chat-form"><textarea id="message-input"></textarea></form><div data-message-index="0" id="message"><div id="place"></div></div>');
  try {
    const { createPanelImages } = await import('../../src/app/ui/apps/panel-images.js');
    const message = dom.document.getElementById('message');
    const app = { state: 'growing', place: dom.document.getElementById('place'), code: '' };
    const asked = [];
    dom.document.addEventListener('noureon:panel-picture', ({ detail }) => { if (!detail.look) return; asked.push(detail.find); detail.found = Promise.resolve(null); });
    const images = createPanelImages({ messageOf: () => message });
    const write = (code) => { app.code = code; images.written(app); };
    write("const a = [{ find: 'red ga");
    const half = images.pictureFor(app, 'red ga');
    let over = false;
    void half.then(() => { over = true; });
    await wait();
    assert.deepEqual([asked, over], [[], false], 'it waits for its end');
    write("const a = [{ find: 'red gate' }];\n<Photo find=\"blue gate\" /><Photo find={`gate ${n}`} /><Photo find=\"gre");
    assert.deepEqual(asked, ['red gate', 'blue gate']);
    write("const a = [{ find: 'red gate' }];\n<Photo find=\"blue gate\" /><Photo find={`gate ${n}`} /><Photo find=\"green gate\" />");
    assert.deepEqual(asked, ['red gate', 'blue gate', 'green gate']);
    app.state = 'opening';
    app.code = "<Photo find={'red ga'} />";
    images.whole(app, ['red ga']);
    await wait();
    assert.equal(over, true, 'nothing is left waiting when the panel is whole');
  } finally { dom.cleanup(); }
});

test('another picture that was fetched before is there at once; one of other words never stays under the new ones', async () => {
  const code = 'const [n, setN] = useState(0);\n<Card><Photo find={["a", "b"][n]} label={["A", "B"][n]} /><Button onClick={() => setN(1)}>on</Button></Card>';
  const { document, cleanup } = createDom('<div id="here"></div>');
  try {
    const { createTreeView } = await import('../../src/app/ui/apps/app-view.js');
    const make = document.createElement.bind(document);
    let ready = true;
    document.createElement = (name, ...more) => { const node = make(name, ...more); if (name === 'img') { Object.defineProperty(node, 'complete', { get: () => ready }); Object.defineProperty(node, 'naturalWidth', { get: () => (ready ? 5 : 0) }); } return node; };
    const room = await openApp(code);
    const root = document.getElementById('here');
    const told = { a: { ...picture, src: 'https://server.test/a' }, b: { ...picture, src: 'https://server.test/b', width: 600, height: 900 } };
    const view = createTreeView(root, { press() {}, follow: async () => {}, words: {}, language: 'en', picture: (find) => told[find] });
    const first = room.draw();
    view.show(first);
    const shown = () => [...root.querySelectorAll('.aa-photo img')].map((one) => one.getAttribute('src').at(-1)).join();
    assert.equal(shown(), 'a');
    const form = () => root.querySelector('.aa-photo').style.getPropertyValue('--near');
    const before = form();
    const { onClick } = find(first, 'Button').p;
    view.show(room.call(onClick.call, onClick.turn, []));
    assert.equal(shown(), 'b', 'without a rest');
    assert.equal(form(), before, 'the place keeps its form: what stands below does not go up and down');
    ready = false;
    told.a = undefined;
    view.show(first);
    assert.equal(shown(), '', 'nobody knows it yet: the one before goes');
    assert.equal(root.querySelector('.aa-photo').dataset.state, 'waiting');
    root.replaceChildren();
    room.end();
  } finally { cleanup(); }
});

test('a conversation somebody shared cannot bring in a picture of another server or a page that is none', async () => {
  const { asShown } = await import('../../src/app/ui/apps/panel-images.js');
  const good = { link: '/v1/pictures/mark/address', width: 5, height: 4, page: 'https://www.site.test/x', title: 'x' };
  assert.equal(asShown(good).from, 'site.test');
  assert.match(asShown(good).src, /^https:\/\/[^/]+\/v1\/pictures\/mark\/address$/);
  assert.deepEqual([asShown({ ...good, width: 'x', height: undefined })].map((one) => [one.width, one.height]), [[1, 1]]);
  for (const bad of [{ link: 'https://evil.test/1.png' }, { link: '//evil.test/v1/pictures/a/b' }, { link: '/v1/pictures/a/b?c' }, { link: '/v1/account' }, { page: 'javascript:alert(1)' }, { page: '' }]) assert.equal(asShown({ ...good, ...bad }), null, JSON.stringify(bad));
  assert.equal(asShown(null), null);
});
