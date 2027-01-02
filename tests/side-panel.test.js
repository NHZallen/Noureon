import assert from 'node:assert/strict';
import test from 'node:test';

import { NEEDS, createPanelLink } from '../src/app/runtime/side-panel/panel-link.js';
import { modeOfChat, setModeOfChat } from '../src/app/runtime/side-panel/chat-modes.js';
import { siteOf, withSite } from '../src/shared/browser/asking.js';
import { groupChats } from '../src/app/ui/side-panel/chat-pages.js';
import { EXTENSION_ORIGINS, isSidePanel } from '../src/app/runtime/side-panel/panel-place.js';

// The page in the side panel of the extension and the extension around it (docs/superpowers/specs/2027-01-02-browser-extension-design.md).

const DEVICE = '223e4567-e89b-12d3-a456-426614174001';
const windowIn = ({ path = '/panel', ancestor = EXTENSION_ORIGINS[0], framed = true } = {}) => {
  const said = [];
  const heard = [];
  const store = new Map();
  const win = { localStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) }, location: { pathname: path, ancestorOrigins: [ancestor] }, addEventListener: (_type, fn) => heard.push(fn), removeEventListener() {}, setTimeout };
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
  const shop = { tabId: 1, title: 'Shop', url: 'https://shop.test/', readable: true };
  const answer = async (value) => { const going = link.forReply({ conversationId: 'c1' }); await settle(); tell({ noureon: 'told', id: said.at(-1).id, value }); return going; };
  const nothing = { id: DEVICE, mode: '' };
  assert.deepEqual(await answer({ page: shop }), { ...nothing, page: { title: 'Shop', url: 'https://shop.test/' } });
  assert.deepEqual(await answer({ page: { ...shop, url: 'chrome://settings', readable: false } }), nothing, 'a page of Chrome itself is not one to work with');
  assert.deepEqual(await answer(null), nothing);
  // The tabs that were added go with it (not the page itself a second time), and the mode of the chat; what was added is for one message.
  link.next.mode = (id) => (id === 'c1' ? 'ask' : 'auto');
  link.next.more = [{ tabId: 2 }];
  link.next.nameOf = () => 'Chat';
  let sent = 0;
  link.onSent(() => { sent += 1; });
  const mail = { tabId: 2, title: 'Mail', url: 'https://mail.test/', readable: true };
  assert.deepEqual(await answer({ page: shop, more: [shop, mail] }), { id: DEVICE, mode: 'ask', page: { title: 'Shop', url: 'https://shop.test/' }, more: [{ title: 'Mail', url: 'https://mail.test/' }] });
  assert.deepEqual(said.at(-1).args, { conversation: 'c1', name: 'Chat', more: [2], without: false, blocked: [] });
  assert.equal(sent, 1);
});

test('an extension from before the page is known by what it says of itself', () => {
  const { win, tell } = windowIn();
  const link = createPanelLink({ win, askTicket: async () => null });
  assert.equal(link.old, false, 'nothing is said before it was heard of');
  tell({ noureon: 'hello', device: DEVICE });
  assert.equal(link.old, true);
  tell({ noureon: 'hello', device: DEVICE, speaks: NEEDS, version: '0.2.0' });
  assert.deepEqual([link.old, link.version], [false, '0.2.0']);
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

test('a computer is used only after the person signed in to the extension, and no more once it was cut off', async () => {
  const { win, said, tell } = windowIn();
  let connected = false;
  const link = createPanelLink({ win, askTicket: async () => { return connected ? { server: 'https://api.test', ticket: 'T' } : { connect: true }; }, cutOff: async (device) => { assert.equal(device, DEVICE); connected = false; } });
  const seen = [];
  link.watch(() => { seen.push(link.held); });
  const tickets = () => said.filter((message) => message.noureon === 'ticket').length;
  tell({ noureon: 'hello', device: DEVICE, speaks: NEEDS });
  await settle();
  assert.deepEqual([link.held, tickets(), seen.at(-1)], [true, 0, true], 'the person signs in first');
  assert.equal(await link.forReply(), null, 'the chat goes on without the computer');
  await link.answered;
  connected = true;
  assert.equal(await link.again(), true);
  assert.deepEqual([link.held, tickets(), seen.at(-1)], [false, 1, false]);
  const going = link.disconnect();
  await settle();
  assert.equal(said.at(-1).what, 'hold');
  tell({ noureon: 'told', id: said.at(-1).id, value: true });
  await going;
  assert.equal(link.held, true);
  // Cut off from another device: the extension says that its ticket is over, and the server wants the person again.
  connected = true;
  await link.again();
  connected = false;
  tell({ noureon: 'ticket?' });
  await settle();
  assert.deepEqual([link.held, tickets()], [true, 2]);
});

test('what was marked on a page goes to whoever asked for it', () => {
  const { win, tell } = windowIn();
  const link = createPanelLink({ win, askTicket: async () => null });
  const heard = [];
  link.onQuote((quote) => heard.push(quote));
  tell({ noureon: 'quote', quote: { text: '' } });
  tell({ noureon: 'quote', quote: { text: 'Seven days', title: 'Shop', url: 'https://shop.test/' } });
  assert.deepEqual(heard.map(({ text }) => text), ['Seven days']);
});

test('what the extension tells of a page is taken only as what it should be', () => {
  const { win, tell } = windowIn();
  const link = createPanelLink({ win, askTicket: async () => null });
  let seen = null;
  link.watch((beside) => { seen = beside; });
  tell({ noureon: 'beside', page: { tabId: 3, title: 'A', url: 'https://a.test/', readable: true, icon: 'https://a.test/track.png', picture: 'data:image/jpeg;base64,AAAA' }, work: null });
  assert.deepEqual(seen, { page: { tabId: 3, title: 'A', url: 'https://a.test/', readable: true, icon: '', picture: 'data:image/jpeg;base64,AAAA', away: false }, work: null });
});

test('sites and modes: what a person types, the two lists, and the mode of one chat', () => {
  assert.equal(siteOf('https://www.Example.com/a?b'), 'example.com');
  assert.equal(siteOf('example.com/path'), 'example.com');
  for (const wrong of ['', 'hello', 'two words.com', 'javascript:alert(1)', 'chrome://settings', 'localhost']) assert.equal(siteOf(wrong), '', wrong);
  const config = { browserMode: 'auto', browserAllow: ['a.test', 'b.test'], browserBlock: ['c.test'] };
  assert.deepEqual(withSite(config, 'browserBlock', 'a.test'), { browserBlock: ['a.test', 'c.test'], browserAllow: ['b.test'] }, 'in one of the lists only');
  const store = windowIn().win.localStorage;
  setModeOfChat('c1', 'ask', store);
  assert.equal(modeOfChat('c1', config, store), 'ask');
  assert.equal(modeOfChat('c2', config, store), 'auto');
  assert.equal(modeOfChat('c2', { browserMode: 'whatever' }, store), 'auto');
});

test('the chats of the panel in groups: pinned, then by the day', () => {
  const now = new Date(2027, 0, 10, 12).getTime();
  const at = (days) => new Date(2027, 0, 10 - days, 9).toISOString();
  const chats = [{ id: 'old', lastUpdatedAt: at(60) }, { id: 'week', lastUpdatedAt: at(3) }, { id: 'now', lastUpdatedAt: at(0) }, { id: 'pin', pinned: true, lastUpdatedAt: at(9) }, { id: 'yes', lastUpdatedAt: at(1) }];
  assert.deepEqual(groupChats(chats, now).map(({ key, chats: list }) => [key, list.map(({ id }) => id)]), [['pinned', ['pin']], ['today', ['now']], ['yesterday', ['yes']], ['week', ['week']], ['older', ['old']]]);
});
