import assert from 'node:assert/strict';
import test from 'node:test';

import { BrowserHostError } from '../../server/browser-host-client.js';
import { openGroups, tabReady } from '../../server/browser-together.js';
import { createBrowserLoader } from '../../server/browser-tools.js';

// The pages one turn opens are loaded at the same time (NOU-287, third round). A host with tabs stands in: a page has its words `loads` ms after it was asked for.

function world({ pages, sessionId, onOpenTime, session = { tabs: [{ tabId: 'M', url: 'https://start.example/' }], front: 'M', next: 1 } }) {
  let clock = 0;
  const log = [];
  const events = [];
  const at = (tab) => {
    const page = pages[tab.url] || {};
    if (page.fails) return { url: 'chrome-error://chromewebdata/', title: '', text: '' };
    const there = clock - (tab.from ?? -1e6) >= (page.loads ?? 0);
    const seen = !page.whenSeen || session.front === tab.tabId;
    return { url: tab.url, title: there ? tab.url : '', text: !there ? '' : seen ? 'words '.repeat(200) : 'Menu' };
  };
  const host = async (action) => {
    const tab = session.tabs.find((entry) => entry.tabId === (action.tabId || session.front));
    log.push([action.type, action.op || '', action.url || action.tabId || ''].filter(Boolean).join(' '));
    if (action.type === 'tabs' && action.op === 'list') return { ok: true, tabs: session.tabs.map((entry) => ({ ...entry, active: entry.tabId === session.front })) };
    if (action.type === 'tabs' && action.op === 'new') { const tabId = `T${session.next++}`; session.tabs.push({ tabId, url: action.url || 'about:blank', from: clock, behind: action.behind }); if (!action.behind) session.front = tabId; return { ok: true, tabId }; }
    if (action.type === 'tabs' && action.op === 'activate') { session.front = action.tabId; return { ok: true }; }
    if (action.type === 'tabs' && action.op === 'close') { session.tabs = session.tabs.filter((entry) => entry.tabId !== action.tabId); return { ok: true }; }
    if (action.type === 'navigate') {
      if (pages[action.url]?.fails) throw new BrowserHostError('could not open the page', { status: 400, code: 'action_failed' });
      Object.assign(tab, { url: action.url, from: clock });
      session.front = tab.tabId;
      clock += pages[action.url]?.loads ?? 0;
      return { ok: true, ...at(tab) };
    }
    if (action.type === 'screenshot') return { ok: true, mime: 'image/jpeg', base64: 'AAAA' };
    const page = at(tab);
    return { ok: true, tabId: tab.tabId, ...page, elements: [{ ref: 1, role: 'link', name: 'a' }, { ref: 2, role: 'link', name: 'b' }] };
  };
  const loader = createBrowserLoader({
    sessions: { current: () => ({ sessionId, conversationId: 'c1' }), waitReady: async () => ({ state: 'ready' }), action: (id, user, action) => host(action), close: async () => true },
    userId: 'u1', conversationId: 'c1', language: 'en', onOpenTime, emit: (event) => events.push(event), sleep: async (ms) => { clock += ms; }
  });
  const open = async (...urls) => {
    const calls = urls.map((url, i) => ({ id: `k${i}`, name: 'browser_open', args: { url } }));
    loader.startRound(calls);
    const answers = [];
    for (const one of calls) answers.push(String((await loader.run(one))?.content ?? ''));
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    return answers;
  };
  return { open, log, events, session, loader };
}

test('calls that open pages right after each other belong together, at most four; one alone does not', () => {
  const o = 'browser_open';
  assert.deepEqual([...new Set(openGroups([o, o, 'browser_click', o, o, o, o, o]).values())], [[0, 1], [3, 4, 5, 6]]);
  assert.equal(openGroups([o, 'browser_click', o]).size, 0);
});

test('the others begin to load before the first is waited for; every page is looked at in front, in the order asked; one tab more is left, the last page', async () => {
  const [a, b, c] = ['https://a.example/', 'https://b.example/', 'https://c.example/'];
  const w = world({ sessionId: 'together-1', pages: { [a]: { loads: 900 }, [b]: { loads: 900 }, [c]: { loads: 900 } } });
  const answers = await w.open(a, b, c);
  [a, b, c].forEach((url, i) => { assert.ok(answers[i].includes(url) && /words words/.test(answers[i]), `the answer to call ${i} is its page`); });
  assert.deepEqual(w.log.slice(0, 3), ['tabs list', `tabs new ${b}`, `tabs new ${c}`]);
  assert.ok(w.log.indexOf(`tabs new ${c}`) < w.log.indexOf(`navigate ${a}`));
  assert.equal(w.session.front, 'T2', 'the model goes on in the last page');
  assert.deepEqual(w.session.tabs.map((tab) => tab.tabId), ['M', 'T2']);
  assert.ok(w.log.findIndex((line) => line.startsWith('tabs close')) > w.log.lastIndexOf('snapshot'), 'no tab is closed while a page is looked at');
});

test('tabs do not pile up: the next turn, also of a later reply, closes the one that was left', async () => {
  const urls = ['https://a.example/', 'https://b.example/'];
  const first = world({ sessionId: 'together-2', pages: {} });
  await first.open(...urls);
  await first.open(...urls);
  const later = world({ sessionId: 'together-2', pages: {}, session: first.session });
  await later.open(...urls);
  assert.equal(later.session.tabs.length, 2, later.session.tabs.map((tab) => tab.tabId).join(' '));
  assert.ok(later.session.tabs.some((tab) => tab.tabId === 'M'), 'the tab the person had is still there');
});

test('one page that cannot be opened does not stop the others, and the browser is not said to have failed', async () => {
  const [a, b, c] = ['https://a.example/', 'https://bad.example/', 'https://c.example/'];
  const w = world({ sessionId: 'together-3', pages: { [b]: { fails: true } } });
  const answers = await w.open(a, b, c);
  assert.match(answers[0], /words words/);
  assert.doesNotMatch(answers[1], /words words/);
  assert.match(answers[2], /words words/);
  assert.equal(w.events.filter((event) => event.event === 'failed').length, 0);
  assert.equal(w.session.tabs.length, 2);
});

test('a page that draws itself only when it is seen is given with its content', async () => {
  const [a, b] = ['https://a.example/', 'https://seen.example/'];
  const w = world({ sessionId: 'together-4', pages: { [b]: { whenSeen: true } } });
  const answers = await w.open(a, b);
  assert.match(answers[1], /words words/);
});

test('one page alone is opened as before: no list, no other tab', async () => {
  const w = world({ sessionId: 'together-5', pages: {} });
  await w.open('https://a.example/');
  assert.ok(!w.log.some((line) => line.startsWith('tabs')));
});

test('a tab with many words is looked at at once; one with few that grows is waited for; one that never comes is an error', async () => {
  const run = async (texts, url = 'https://a.example/') => {
    let clock = 0;
    let reads = 0;
    const read = async () => ({ url, title: 't', text: texts[Math.min(reads++, texts.length - 1)] });
    await tabReady({ read, sleep: async (ms) => { clock += ms; }, now: () => clock });
    return clock;
  };
  assert.equal(await run(['w'.repeat(900)]), 0);
  const quiet = await run(['menu']);
  assert.ok(quiet >= 300 && quiet < 600, String(quiet));
  assert.ok(await run(['menu', 'menu', 'w'.repeat(900)]) >= 900);
  await assert.rejects(run([''], 'about:blank'), /did not open in time/);
});

test('after choosing in a menu or setting a field the answer shows the page at once; after typing it does not', async () => {
  const log = [];
  const action = async (id, user, { type, text }) => {
    log.push(type);
    if (type === 'type') return { ok: true, url: 'https://a.example/', title: 'A', ...(text === 'Large' ? { value: 'Large' } : {}) };
    return type === 'screenshot' ? { ok: true, mime: 'image/jpeg', base64: 'AAAA' } : { ok: true, url: 'https://a.example/', title: 'A', text: 'Price 200 '.repeat(100), elements: [{ ref: 1, role: 'link', name: 'a' }, { ref: 2, role: 'link', name: 'b' }] };
  };
  const loader = createBrowserLoader({ sessions: { current: () => ({ sessionId: 'together-6', conversationId: 'c1' }), action, close: async () => true }, userId: 'u1', conversationId: 'c1', language: 'en' });
  const chosen = await loader.run({ id: 'a', name: 'browser_type', args: { ref: 3, text: 'Large' } });
  assert.match(chosen.content, /The field now has: "Large"/);
  assert.match(chosen.content, /Price 200/);
  log.length = 0;
  await loader.run({ id: 'b', name: 'browser_type', args: { ref: 3, text: 'hello' } });
  assert.deepEqual(log, ['type']);
});

test('a browser that has just started and has no tab yet gets one for the first page; how long each page took is told, only in times', async () => {
  const times = [];
  const w = world({ sessionId: 'together-7', pages: {}, onOpenTime: (time) => times.push(time), session: { tabs: [], front: '', next: 1 } });
  const answers = await w.open('https://a.example/', 'https://b.example/');
  assert.ok(answers.every((answer) => /words words/.test(answer)));
  assert.equal(times.length, 2);
  for (const time of times) assert.deepEqual(Object.keys(time), ['open', 'look', 'wait', 'together']);
});
