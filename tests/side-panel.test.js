import assert from 'node:assert/strict';
import test from 'node:test';

import { createPanelLink } from '../src/app/runtime/side-panel/panel-link.js';
import { EXTENSION_ORIGINS, isSidePanel } from '../src/app/runtime/side-panel/panel-place.js';

// The page in the side panel of the extension and the extension around it (docs/superpowers/specs/2027-01-02-browser-extension-design.md).

const DEVICE = '223e4567-e89b-12d3-a456-426614174001';
const windowIn = ({ path = '/panel', ancestor = EXTENSION_ORIGINS[0], framed = true } = {}) => {
  const said = [];
  const heard = [];
  const win = { location: { pathname: path, ancestorOrigins: [ancestor] }, addEventListener: (_type, fn) => heard.push(fn), removeEventListener() {}, setTimeout };
  win.parent = framed ? { postMessage: (message, origin) => said.push({ ...message, origin }) } : win;
  const tell = (data, { origin = ancestor, source = win.parent } = {}) => heard.forEach((fn) => fn({ data, origin, source }));
  return { win, said, tell };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('only the extension makes the page one of a side panel', () => {
  assert.equal(isSidePanel(windowIn().win), true);
  assert.equal(isSidePanel(windowIn({ ancestor: 'chrome-extension://somebodyelse' }).win), false);
  assert.equal(isSidePanel(windowIn({ path: '/' }).win), false);
  assert.equal(isSidePanel(windowIn({ framed: false }).win), false);
});

test('the extension gets a ticket when it says hello, and the page beside the panel goes with a message', async () => {
  const { win, said, tell } = windowIn();
  const asked = [];
  const link = createPanelLink({ win, askTicket: async (device) => { asked.push(device); return { server: 'https://api.test', ticket: 'T' }; }, now: () => 1 });
  tell({ noureon: 'hello', device: DEVICE }, { origin: 'https://evil.test' });
  tell({ noureon: 'hello', device: DEVICE }, { source: {} });
  await settle();
  assert.deepEqual(asked, [], 'nobody else is listened to');
  tell({ noureon: 'hello', device: DEVICE });
  await settle();
  assert.deepEqual(said.at(-1), { noureon: 'ticket', server: 'https://api.test', ticket: 'T', origin: EXTENSION_ORIGINS[0] });
  const answer = async (page) => { const going = link.forReply(); await settle(); tell({ noureon: 'page', id: said.at(-1).id, page }); return going; };
  assert.deepEqual(await answer({ title: 'Shop', url: 'https://shop.test/' }), { id: DEVICE, page: { title: 'Shop', url: 'https://shop.test/' } });
  assert.deepEqual(await answer({ title: 'Settings', url: 'chrome://settings' }), { id: DEVICE }, 'a page of Chrome itself is not one to work with');
  assert.deepEqual(await answer(null), { id: DEVICE });
});

test('without a ticket (signed out, or not allowed) there is no computer; signing in gets one', async () => {
  const { win, said, tell } = windowIn();
  let signedIn = false;
  const link = createPanelLink({ win, askTicket: async () => (signedIn ? { server: 'https://api.test', ticket: 'T' } : null) });
  tell({ noureon: 'hello', device: DEVICE });
  await settle();
  assert.equal(await link.forReply(), null);
  signedIn = true;
  link.signedIn();
  await settle();
  assert.equal(said.filter((message) => message.noureon === 'ticket').length, 1);
  tell({ noureon: 'ticket?' });
  await settle();
  assert.equal(said.filter((message) => message.noureon === 'ticket').length, 2, 'the server was started anew: another one');
});
