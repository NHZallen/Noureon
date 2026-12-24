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

test('a drawing with nothing in it leaves no empty frame, a sheet to draw on stays', async () => {
  await shown('<Draw width={100} height={50}></Draw>', (root) => assert.equal(root.querySelector('.aa-draw').hidden, true));
  await shown('<Draw width={100} height={50} onDrag={() => {}}></Draw>', (root) => assert.equal(root.querySelector('.aa-draw').hidden, false));
  await shown('<Draw width={100} height={50}><Circle r={3} fill="red" /></Draw>', (root) => assert.equal(root.querySelector('.aa-draw').hidden, false));
});
