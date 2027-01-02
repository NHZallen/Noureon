import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { createOwnBrowserAsks } from '../src/app/ui/sandbox/own-browser-asks.js';

// What the person types in the side panel for a page of their own browser (docs/superpowers/specs/2027-01-02-browser-extension-design.md): it goes to the extension, and the server hears only what was filled.

const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
function setup({ fill = async (typed) => ({ ok: true, filled: typed.kind === 'login' ? ['username', 'password'] : ['number'], missing: [] }), save = async () => true } = {}) {
  const { document } = new Window();
  const host = document.body;
  const [answers, filled, saved] = [[], [], []];
  const asks = createOwnBrowserAsks({
    document, host, language: 'en', onAnswer: async (id, payload) => { answers.push(payload); return { ok: true }; },
    fill: fill && (async (typed) => { filled.push(typed); return fill(typed); }), save: async (login) => { saved.push(login); return save(login); }
  });
  const ask = (kind, more = {}) => asks.handle({ event: 'ask', id: `q-${kind}`, kind, own: true, domain: 'shop.test', origin: 'https://shop.test', ...more });
  const type = (input, value) => { input.value = value; input.dispatchEvent(new document.defaultView.Event('input', { bubbles: true })); };
  return { host, answers, filled, saved, ask, type, inputs: () => [...host.querySelectorAll('.bpanel-input')] };
}
async function signIn(t, { save = true } = {}) {
  t.ask('login', { methods: ['password', 'takeover', 'skip'] });
  t.host.querySelector('.bpanel-method').click();
  const [user, pass] = t.inputs();
  t.type(user, 'ann');
  t.type(pass, 'hunter2 secret');
  const box = t.host.querySelector('.bpanel-check input');
  box.checked = save;
  t.host.querySelector('.bpanel-form').dispatchEvent(new t.host.ownerDocument.defaultView.Event('submit', { cancelable: true }));
  await settle();
}

test('a login goes to the extension and, only when it is ticked, to the vault; the answer has no secret in it', async () => {
  for (const save of [true, false]) {
    const t = setup();
    await signIn(t, { save });
    assert.deepEqual(t.filled, [{ kind: 'login', origin: 'https://shop.test', username: 'ann', password: 'hunter2 secret' }]);
    assert.deepEqual(t.saved, save ? [{ domain: 'shop.test', origin: 'https://shop.test', username: 'ann', password: 'hunter2 secret' }] : []);
    assert.deepEqual(t.answers, [{ method: 'password', filled: ['username', 'password'], save, saved: save }]);
  }
});

test('what could not be filled is said, nothing is saved or answered, and the person can try again', async () => {
  const t = setup({ fill: async () => ({ ok: false }) });
  await signIn(t);
  assert.deepEqual([t.answers, t.saved], [[], []]);
  assert.match(t.host.querySelector('[role=alert]').textContent, /could not be filled/);
  assert.equal(t.host.querySelector('.bpanel-method').disabled, false);
});

test('the card goes to the extension and is kept nowhere', async () => {
  const t = setup();
  t.ask('card');
  const values = { 0: '4111 1111 1111 1111', 1: '12/30', 2: '123', 3: 'Ann Lee', 4: 'Main st 1' };
  for (const [at, value] of Object.entries(values)) t.type(t.inputs()[at], value);
  const next = () => t.host.querySelector('.bpanel-button.is-primary').click();
  next();
  next();
  await settle();
  assert.equal(t.filled[0].kind, 'card');
  assert.equal(t.filled[0].card.number, '4111 1111 1111 1111');
  assert.deepEqual(t.saved, []);
  assert.deepEqual(t.answers, [{ done: true, filled: ['number'], missing: [] }]);
});

test('a page that is not the side panel has nothing to type in', () => {
  const t = setup({ fill: null });
  for (const kind of ['login', 'code', 'card']) {
    t.ask(kind, { methods: ['password'] });
    assert.equal(t.inputs().length, 0);
    assert.match(t.host.textContent, /side panel on your computer/);
  }
});
