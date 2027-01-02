import assert from 'node:assert/strict';
import test from 'node:test';

import { createBrowserAsk } from '../../server/browser-ask.js';
import { askingRules, createBrowserModes, modeFields } from '../../server/browser-modes.js';
import { sitesOf } from '../../src/shared/browser/asking.js';
import { createBrowserLoader } from '../../server/browser-tools.js';

// How much the model may do in a browser before the person is asked (docs/superpowers/specs/2027-01-02-browser-extension-design.md §7).

const PAGE = { url: 'https://www.shop.test/a', title: 'Shop', text: 'Fruit', elements: [{ ref: 1, role: 'button', name: 'Add' }, { ref: 2, role: 'textbox', name: 'Name' }, { ref: 3, role: 'button', name: 'Delete all' }, { ref: 4, role: 'button', name: 'Change password' }], scroll: { y: 0, height: 600, view: 600 } };
const call = (name, args = {}) => ({ id: 'x', name, args });
function setup(options, answer = { decision: 'confirm' }) {
  const asked = [];
  const done = [];
  let open = null;
  const sessions = {
    open: async () => { open = { sessionId: 'b1', conversationId: 'c1' }; return { sessionId: 'b1', state: 'ready' }; }, current: () => open, waitReady: async () => ({ state: 'ready', taskMsLeft: 1e6 }), status: async () => ({ state: 'ready' }),
    action: async (_id, _user, action) => { done.push(action.type); return action.type === 'screenshot' ? Promise.reject(new Error('no')) : options.page?.(action) || { ok: true, ...PAGE }; }, close: async () => true, closeSoon: () => true, inUse: () => false
  };
  const loader = createBrowserLoader({ sessions, userId: 'u', conversationId: 'c1', language: 'en', modes: createBrowserModes(options), ask: async (kind, info) => { asked.push({ kind, ...info }); return typeof answer === 'function' ? answer(info) : answer; }, sleep: async () => {} });
  return { loader, asked, clicks: () => done.filter((type) => type === 'click').length, run: async (name, args) => { const result = await loader.run(call(name, args)); return typeof result === 'string' ? result : result.content; } };
}

test('the three modes: every step, the rules, nothing; paying and deleting are asked about in each of them', async () => {
  for (const [mode, expected] of [['ask', ['Click “Add”?', 'Type into “Name”?', 'delete', 'Click “Change password”?']], ['auto', ['delete']], ['all', ['delete']]]) {
    const t = setup({ mode });
    await t.run('browser_open', { url: 'https://shop.test/a' });
    await t.run('browser_click', { ref: 1 });
    await t.run('browser_type', { ref: 2, text: 'Ann' });
    await t.run('browser_press', { key: 'PageDown' });
    await t.run('browser_click', { ref: 3 });
    // (The yes to the question about deleting is also the yes to one step after it.)
    await t.run('browser_click', { ref: 1 });
    await t.run('browser_click', { ref: 4 });
    assert.deepEqual(t.asked.map((info) => info.question || info.action), expected, mode);
    assert.match(askingRules(mode), /always call browser_request_confirmation/);
    assert.match(t.loader.instruction, mode === 'auto' ? /You decide yourself what else to ask about/ : mode === 'ask' ? /asked before every step/ : /does not want to be asked/);
  }
});

test('what is typed is in the question; no stops the step, and "on this site" is the answer for the whole site', async () => {
  const t = setup({ mode: 'ask' }, { decision: 'cancel' });
  await t.run('browser_open', { url: 'https://shop.test/a' });
  assert.match(await t.run('browser_type', { ref: 2, text: 'Ann Lee' }), /did not confirm/);
  assert.deepEqual(t.asked[0].details, [{ text: 'Ann Lee' }]);
  const site = setup({ mode: 'ask' }, { decision: 'site' });
  await site.run('browser_open', { url: 'https://shop.test/a' });
  await site.run('browser_click', { ref: 1 });
  await site.run('browser_type', { ref: 2, text: 'Ann' });
  assert.equal(site.asked.length, 1);
  const known = setup({ mode: 'ask', allow: ['shop.test'] }, { decision: 'cancel' });
  await known.run('browser_open', { url: 'https://shop.test/a' });
  await known.run('browser_click', { ref: 1 });
  assert.equal(known.clicks(), 1);
  assert.match(await known.run('browser_click', { ref: 3 }), /did not confirm/, 'deleting is asked about on such a site too');
});

test('with nothing to be asked, a question of the model about something else is answered for the person', async () => {
  const t = setup({ mode: 'all' }, { decision: 'cancel' });
  await t.run('browser_open', { url: 'https://shop.test/a' });
  assert.match(await t.run('browser_request_confirmation', { action: 'send', question: 'Send it?' }), /does not want to be asked/);
  assert.match(await t.run('browser_request_confirmation', { action: 'payment', question: 'Pay?', details: [{ label: 'Sum', text: '$12' }, { text: '' }] }), /did not confirm/);
  assert.deepEqual(t.asked.map(({ question, details }) => ({ question, details })), [{ question: 'Pay?', details: [{ label: 'Sum', text: '$12' }] }]);
});

test('a site that is not to be worked on is neither opened, nor clicked, nor shown, also when a click leads there', async () => {
  let at = 'https://www.shop.test/a';
  const t = setup({ block: ['bank.test'], page: (action) => { if (action.type === 'click') at = 'https://online.bank.test/'; return { ok: true, ...PAGE, url: at, text: at.includes('bank') ? 'Secret balance' : 'Fruit' }; } });
  assert.match(await t.run('browser_open', { url: 'https://bank.test/login' }), /does not want you to work on bank\.test/);
  await t.run('browser_open', { url: 'https://shop.test/a' });
  const answer = await t.run('browser_click', { ref: 1 });
  assert.match(answer, /does not want you to work on online\.bank\.test/);
  assert.doesNotMatch(answer, /Secret/);
  assert.match(await t.run('browser_snapshot'), /does not want/);
});

test('the lists of sites and the fields of a request', () => {
  assert.deepEqual(sitesOf(['WWW.Shop.test', 'shop.test', 'not a site', 7, '']), ['shop.test']);
  assert.deepEqual(modeFields({ browserMode: 'auto' }), {});
  assert.deepEqual(modeFields({ browserMode: 'ask', browserAllow: ['a.test'], browserBlock: [] }), { browserMode: 'ask', browserAllow: ['a.test'] });
});

test('"on this site" is an answer to a step only', async () => {
  let asked = null;
  const asker = createBrowserAsk({ emit: (event) => { if (event.event === 'ask') asked = event; } });
  const plain = asker.ask('confirm', { action: 'payment', domain: 'a.test', summary: 'Pay' });
  assert.equal(asker.answer(asked.id, { decision: 'site' }).answered, false);
  asker.answer(asked.id, { decision: 'confirm' });
  await plain;
  const step = asker.ask('confirm', { question: 'Click?', step: true, details: [{ text: 'x'.repeat(900) }] });
  assert.equal(asked.details[0].text.length, 600);
  assert.equal(asker.answer(asked.id, { decision: 'site' }).answered, true);
  assert.deepEqual(await step, { decision: 'site' });
});

test('a yes to sending something is no yes to deleting', async () => {
  const t = setup({ mode: 'auto' });
  await t.run('browser_open', { url: 'https://shop.test/a' });
  await t.run('browser_request_confirmation', { action: 'send', question: 'Send it?' });
  await t.run('browser_click', { ref: 3 });
  assert.deepEqual(t.asked.map((info) => info.action), ['send', 'delete']);
});
