import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { initializeScheduleSharePage, keptSignIn } from '../src/app/share-page/schedule-share-page.js';
import { SCHEDULE_SHARE_TEXTS } from '../src/app/share-page/schedule-share-texts.js';

// The page of a shared scheduled task (src/app/share-page/schedule-share-page.js): read without the app and without a sign-in, added through the app, and what the one who shared it sees.

const CODE = 'a'.repeat(24);
const TASK = { title: '<b>Weather</b>', emoji: '🌤️', prompt: 'Look it up.\nThree sentences.', schedule: { freq: 'daily', every: 1, time: '08:00' } };
const session = (left = 3600) => JSON.stringify({ user: { id: 'u1' }, refresh_token: 'r', access_token: 'token-1', expires_at: Math.floor(Date.now() / 1000) + left });

async function open({ kept = {}, answer = () => ({ status: 200, body: { task: TASK } }), renew = async () => '' } = {}) {
  const window = new Window({ url: `https://noureon.test/schedules/${CODE}` });
  const { document } = window;
  document.body.innerHTML = '<div id="app"></div>';
  const store = new Map(Object.entries(kept));
  const storage = { get length() { return store.size; }, key: (index) => [...store.keys()][index] ?? null, getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  const calls = [];
  const gone = [];
  window.location.assign = (address) => gone.push(address);
  const fetchImpl = async (url, { method, headers }) => {
    calls.push([method, url, headers.authorization || '']);
    const { status, body = {} } = answer(method, headers.authorization || '');
    return { status, ok: status < 400, json: async () => body };
  };
  await initializeScheduleSharePage({ window, document, storage, fetchImpl, apiUrl: 'https://api.test', renew });
  return { document, store, calls, gone, $: (selector) => document.querySelector(selector), buttons: () => [...document.querySelectorAll('.ss-button')], pending: () => JSON.parse(store.get('noureon:pending-schedule')) };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

test('a visitor reads the task at once, and signs in to add it', async () => {
  const t = await open();
  assert.deepEqual(t.calls, [['GET', `https://api.test/v1/shared-schedules/${CODE}`, '']]);
  assert.equal(t.$('.ss-title').textContent, '<b>Weather</b>');
  assert.equal(t.$('.ss-prompt').textContent, TASK.prompt);
  assert.equal(t.document.querySelector('meta[name="robots"]').content, 'noindex, nofollow, noarchive');
  t.buttons()[0].click();
  assert.deepEqual(t.gone, ['/#login-section']);
  assert.deepEqual([t.pending().task, t.pending().code], [TASK, CODE]);
});

test('someone signed in goes on to their app', async () => {
  const t = await open({ kept: { 'sb-x-auth-token': session() } });
  assert.equal(t.calls[0][2], 'Bearer token-1');
  t.buttons()[0].click();
  assert.deepEqual(t.gone, ['/']);
});

test('the one who shared it cannot add it, opens the task itself, and can end the sharing after a question', async () => {
  const t = await open({ kept: { 'sb-x-auth-token': session() }, answer: (method) => (method === 'DELETE' ? { status: 200 } : { status: 200, body: { task: TASK, owned: true, mine: true, taskId: 't1' } }) });
  const lead = t.$('.ss-lead').textContent;
  assert.ok(Object.values(SCHEDULE_SHARE_TEXTS).some((words) => words.owned === lead));
  const [stop, openIt] = t.buttons();
  openIt.click();
  assert.deepEqual([t.gone[0], t.pending().taskId], ['/', 't1']);
  stop.click();
  assert.equal(t.calls.length, 1, 'asked first');
  t.buttons()[0].click();
  assert.equal(t.buttons().length, 2, 'back to what it was');
  t.buttons()[0].click();
  t.buttons()[1].click();
  await tick();
  assert.equal(t.calls.at(-1)[0], 'DELETE');
  assert.equal(t.$('.ss-card'), null);
});

test('someone who added it before cannot add it again: there is only the way to the task they have', async () => {
  const t = await open({ kept: { 'sb-x-auth-token': session() }, answer: () => ({ status: 200, body: { task: TASK, owned: true, taskId: 't2' } }) });
  assert.ok(t.$('.ss-lead.is-owned'));
  assert.equal(t.buttons().length, 1);
  t.buttons()[0].click();
  assert.deepEqual([t.pending().taskId, t.pending().code], ['t2', undefined]);
});

test('the account name of the one who shared it is said: above the task, or under it when the task cannot be added', async () => {
  const name = '<i>Ada</i>';
  const said = (key, by) => Object.values(SCHEDULE_SHARE_TEXTS).map((words) => words[key].replace('{name}', by));
  const visitor = await open({ answer: () => ({ status: 200, body: { task: TASK, name } }) });
  assert.ok(said('sharedBy', name).includes(visitor.$('.ss-lead').textContent));
  assert.equal(visitor.$('.ss-by'), null);
  visitor.buttons()[0].click();
  assert.equal(visitor.pending().name, name);
  const owner = await open({ kept: { 'sb-x-auth-token': session() }, answer: () => ({ status: 200, body: { task: TASK, name, owned: true, taskId: 't2' } }) });
  assert.ok(said('by', name).includes(owner.$('.ss-by').textContent));
});

test('a sign-in that has run out is renewed behind the task that is already read', async () => {
  const seen = [];
  const t = await open({ kept: { 'sb-x-auth-token': session(-10) }, renew: async () => 'token-2', answer: (_method, authorization) => { seen.push(authorization); return { status: 200, body: { task: TASK, ...(authorization ? { owned: true, taskId: 't1' } : {}) } }; } });
  assert.deepEqual(seen, ['', 'Bearer token-2']);
  assert.ok(t.$('.ss-lead.is-owned'));
  assert.deepEqual(keptSignIn({ length: 0, key: () => null }), { signedIn: false, token: '' });
});

test('a link that shows nothing says so; one that could not be read can be tried again', async () => {
  const gone = await open({ answer: () => ({ status: 404 }) });
  assert.ok(gone.$('.ss-notice'));
  assert.equal(gone.buttons().length, 0);
  let tries = 0;
  const failed = await open({ answer: () => { tries += 1; return tries === 1 ? { status: 500 } : { status: 200, body: { task: TASK } }; } });
  failed.buttons()[0].click();
  await tick();
  assert.ok(failed.$('.ss-card'));
});

test('the words are there in the five languages', () => {
  assert.deepEqual(Object.keys(SCHEDULE_SHARE_TEXTS), ['zh-TW', 'en', 'fr', 'ru', 'es']);
  for (const words of Object.values(SCHEDULE_SHARE_TEXTS)) assert.deepEqual(Object.keys(words).sort(), Object.keys(SCHEDULE_SHARE_TEXTS.en).sort());
});
