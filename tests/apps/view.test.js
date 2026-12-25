import assert from 'node:assert/strict';
import test from 'node:test';

import { createDom } from '../behaviours/helpers/create-dom.js';
import { openApp } from './helpers.js';

/** What a program looks like on the page. */
async function shown(code, look) {
  const { document, cleanup } = createDom('<div id="here"></div>');
  try {
    globalThis.ResizeObserver ||= class { observe() {} };
    const { createTreeView } = await import('../../src/app/ui/apps/app-view.js');
    const room = await openApp(code);
    const root = document.getElementById('here');
    createTreeView(root, { press() {}, follow: async () => {}, words: {}, language: 'en' }).show(room.draw());
    room.end();
    look(root);
  } finally { cleanup(); }
}
const kindsIn = (svg) => [...svg.querySelectorAll('*')].map((node) => node.tagName).filter((name) => !['clipPath'].includes(name));

test('everything a model puts into a drawing can be seen: groups of any name, words, ellipses', async () => {
  await shown(`<Draw width={100} height={50}>
    <Stack><Rect width={9} height={9} fill="red" /></Stack>
    <div><Circle r={3} fill="blue" /></div>
    <Text x={10} y={20}>five <b>six</b></Text>
    <text x={1} y={2}>seven</text>
    <Ellipse cx={5} cy={6} rx={7} ry={8} fill="green" /><polyline points="1,2 3,4" stroke="ink" />
  </Draw>`, (root) => {
    const svg = root.querySelector('svg');
    for (const node of svg.querySelectorAll('*')) assert.equal(node.namespaceURI, svg.namespaceURI, `${node.tagName} can be drawn`);
    for (const name of ['rect', 'circle', 'ellipse', 'polyline']) assert.ok(kindsIn(svg).includes(name), name);
    assert.deepEqual([...svg.querySelectorAll('text')].map((node) => node.textContent), ['five six', 'seven']);
    assert.equal(svg.querySelector('ellipse').getAttribute('rx'), '7');
  });
});

/** A panel drawn several times: `look(root, draw)`, `draw(...children)` draws one card with them. */
async function redrawn(look) {
  const { window, document, cleanup } = createDom('<div id="chat" style="overflow-y: auto"><div id="here"></div></div>');
  try {
    globalThis.ResizeObserver ||= class { observe() {} };
    const { createTreeView } = await import('../../src/app/ui/apps/app-view.js');
    const root = document.getElementById('here');
    const view = createTreeView(root, { press() {}, follow: async () => {}, words: {}, language: 'en' });
    Object.assign(globalThis, { getComputedStyle: window.getComputedStyle.bind(window), MutationObserver: window.MutationObserver });
    await look(root, (...children) => view.show([{ t: 'Card', p: {}, c: children }]), window);
  } finally { delete globalThis.getComputedStyle; delete globalThis.MutationObserver; cleanup(); }
}
const [slider, line, copy] = [{ t: 'Slider', p: { value: 1 }, c: [] }, { t: 'Text', p: {}, c: ['2 pay 1 more'] }, { t: 'Button', p: {}, c: ['Copy'] }];
const press = (window, node) => node.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));

test('what comes after a line that is left out is known again: it is not made anew', async () => {
  const room = await openApp(`const [n, setN] = useState(1);
    <Card><Slider value={n} onChange={setN} min={0} max={9} />{n > 0 && <Text>rest</Text>}{[1, 2].map((x) => <Badge>{x}</Badge>)}<Button copy="x">Copy</Button></Card>`);
  const before = room.draw();
  assert.deepEqual(before[0].c.map((item) => item.at), [undefined, undefined, '2.0', '2.1', '3']);
  // (Where nothing is said it is the number in the list: 3 as well.)
  const { call, turn } = before[0].c[0].p.onChange;
  const after = room.call(call, turn, [0]);
  assert.deepEqual(after[0].c.map((item) => [item.t, item.at]), [['Slider', undefined], ['Badge', '2.0'], ['Badge', '2.1'], ['Button', undefined]]);
  room.end();

  await redrawn((root, draw) => {
    draw(slider, line, copy);
    const button = root.querySelector('.aa-button');
    draw(slider, { ...copy, at: '2' });
    assert.equal(root.querySelector('.aa-button'), button);
    assert.equal(root.querySelector('.aa-text'), null, 'nothing was being turned: the line is gone');
  });
});

// Allen's recording of 17:02, 2026-12-25: the panel jumped with every step of its slider.
test('while a number is turned, a line that is left out keeps its place and comes back into it; anything else that is pressed lets it go', async () => {
  await redrawn((root, draw, window) => {
    draw(slider, line, copy);
    const text = root.querySelector('.aa-text');
    press(window, root.querySelector('.aa-rail'));
    draw(slider, { ...copy, at: '2' });
    assert.ok(text.isConnected && text.classList.contains('aa-away'));
    assert.equal(text.nextElementSibling, root.querySelector('.aa-button'), 'where it was');
    draw(slider, line, copy);
    assert.equal(root.querySelector('.aa-text'), text);
    assert.equal(text.classList.contains('aa-away'), false);
    draw(slider, { ...copy, at: '2' });
    press(window, root.querySelector('.aa-button'));
    draw(slider, { ...copy, at: '2' });
    assert.equal(root.querySelector('.aa-text'), null);
  });
});

test('another thing in the same place takes it, a large block keeps it only while the finger is on the slider, and a list that gets shorter keeps nothing', async () => {
  await redrawn(async (root, draw, window) => {
    const rail = () => root.querySelector('.aa-rail');
    draw(slider, line, copy);
    press(window, rail());
    draw(slider, { t: 'Big', p: { value: 3 }, c: [] }, copy);
    assert.equal(root.querySelector('.aa-text'), null, 'it was exchanged, not left out');

    draw(slider, line, copy);
    Object.defineProperty(root.querySelector('.aa-text'), 'offsetHeight', { configurable: true, get: () => 200 });
    rail().dataset.held = '1';
    draw(slider, { ...copy, at: '2' });
    assert.ok(root.querySelector('.aa-text.aa-away'));
    delete rail().dataset.held;
    rail().dispatchEvent(new window.Event('pointerup', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(root.querySelector('.aa-text'), null);

    const rows = (count) => Array.from({ length: count }, (_, i) => ({ ...line, at: `1.${i}` }));
    press(window, rail());
    draw(slider, ...rows(3), { ...copy, at: '2' });
    draw(slider, ...rows(1), { ...copy, at: '2' });
    assert.equal(root.querySelectorAll('.aa-text').length, 1);
  });
});

test('what is turned stays under the finger when what is above it grows: the chat is scrolled, with room at its end where it cannot be', async () => {
  await redrawn((root, draw, window) => {
    const chat = window.document.getElementById('chat');
    let [grown, top, content] = [0, 0, 420];
    Object.defineProperties(chat, {
      clientHeight: { get: () => 400 }, scrollHeight: { get: () => content + grown + (Number.parseFloat(chat.lastElementChild.style.height) || 0) },
      scrollTop: { get: () => top, set: (value) => { top = Math.max(0, Math.min(chat.scrollHeight - 400, value)); } }
    });
    draw(line, slider);
    const control = root.querySelector('.aa-slide');
    control.getBoundingClientRect = () => ({ top: 100 + grown - top + (Number.parseFloat(root.style.paddingTop) || 0) });
    press(window, root.querySelector('.aa-rail'));
    // (The block above gets 90 px higher as it is drawn; the chat can be scrolled by 110 then.)
    const grow = (px) => { const first = root.querySelector('.aa-text'); let done = false; Object.defineProperty(first.firstChild, 'data', { configurable: true, get: () => 'old', set: () => { if (!done) grown += px; done = true; } }); draw({ ...line, c: [String(px)] }, slider); };
    grow(90);
    assert.deepEqual([control.getBoundingClientRect().top, top], [100, 90]);
    content = 300; // a short chat: it can be scrolled by no more than it is
    top = 0; grown = 0; // eslint-disable-line prefer-const
    grow(60);
    assert.deepEqual([control.getBoundingClientRect().top, top, chat.lastElementChild.style.height], [100, 60, '100px']);
  });
});

test('a drawing with nothing in it leaves no empty frame, a sheet to draw on stays', async () => {
  await shown('<Draw width={100} height={50}></Draw>', (root) => assert.equal(root.querySelector('.aa-draw').hidden, true));
  await shown('<Draw width={100} height={50} onDrag={() => {}}></Draw>', (root) => assert.equal(root.querySelector('.aa-draw').hidden, false));
  await shown('<Draw width={100} height={50}><Circle r={3} fill="red" /></Draw>', (root) => assert.equal(root.querySelector('.aa-draw').hidden, false));
});
