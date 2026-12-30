import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { createHistorySidebarHelpers, latestSources, timelineSnippet } from '../src/app/runtime/shell/history-sidebar-helpers.js';
import { formatSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';
import { resetSiteNames } from '../src/app/ui/citations/site-names.js';
import { openSourceSheet } from '../src/app/ui/citations/source-sheet.js';

const pages = [
  { n: 1, title: 'Security - Vercel', url: 'https://vercel.com/security' },
  { n: 2, title: 'WAF', url: 'https://vercel.com/docs/waf', snippet: 'Rate limits' }
];
const reply = (text, sources = pages) => ({ role: 'model', parts: [{ text: `${formatSandboxRunBlock({ status: 'done', steps: [], sources })}${text}` }] });

const createHarness = ({ messages = [], width = 1400, language = 'en' } = {}) => {
  const window = new Window({ url: 'https://noureon.test/' });
  window.innerWidth = width;
  const { document } = window;
  document.body.innerHTML = `
    <main id="main"><div id="chat-container"></div><div id="message-list"></div>
      <div id="history-sidebar-overlay" class="hidden"></div>
      <div id="history-sidebar">
        <header class="history-sidebar-head">
          <div class="history-tabs" role="tablist">
            <button type="button" role="tab" data-history-tab="timeline" aria-selected="true">Timeline</button>
            <button type="button" role="tab" data-history-tab="sources" aria-selected="false">Sources</button>
          </div>
          <button type="button" data-history-close>x</button>
        </header>
        <div id="history-sidebar-list"></div>
        <div id="history-sources-list" hidden></div>
      </div>
      <button id="history-panel-toggle-btn" type="button"></button>
    </main><div id="history-list"></div>`;
  const elements = {
    chatContainer: document.getElementById('chat-container'),
    historySidebar: document.getElementById('history-sidebar'),
    historySidebarList: document.getElementById('history-sidebar-list'),
    historySidebarOverlay: document.getElementById('history-sidebar-overlay'),
    historyPanelToggleBtn: document.getElementById('history-panel-toggle-btn'),
    messageList: document.getElementById('message-list')
  };
  let conversation = { id: 'a', messages };
  const frames = [];
  const helpers = createHistorySidebarHelpers({
    document,
    elements,
    getRequiredElement: (name) => (name === 'historySidebarList' ? elements.historySidebarList : document.getElementById('history-list')),
    getActiveConversation: () => conversation,
    getMessageTypeIcon: () => '',
    aiBubbleColors: { default: { light: '#eeeeee' } },
    getConfig: () => ({ aiBubbleColor: 'default', uiLanguage: language }),
    hexToRgba: () => 'rgba(0,0,0,0.1)',
    getTextColorForBackground: () => '#000',
    getConversations: () => [],
    createConversationElement: () => document.createElement('div'),
    getNamingText: () => '',
    requestAnimationFrame: (callback) => { frames.push(callback); },
    setTimeout: () => 0,
    setupMessageIntersectionObserver: () => {}
  });
  const settle = () => { for (const frame of frames.splice(0)) frame(); };
  helpers.setupHistorySidebarInteractions();
  helpers.setupHistorySidebarTriggers();
  const selected = () => [...document.querySelectorAll('[data-history-tab]')].find((button) => button.getAttribute('aria-selected') === 'true')?.dataset.historyTab;
  const show = (next) => { conversation = next; };
  return { window, document, elements, helpers, settle, selected, show, main: document.getElementById('main') };
};

test('the timeline names a message by what it says, not by the record of what the model did or its citation markers', () => {
  const raw = reply('Tomorrow is mild [1]. Take an umbrella [2].');
  assert.equal(timelineSnippet(raw, 'AI reply'), 'Tomorrow is mild. Take an umbrella.');
  assert.equal(timelineSnippet({ parts: [{ text: formatSandboxRunBlock({ status: 'done', steps: [], sources: pages }) }] }, 'AI reply'), 'AI reply', 'nothing said: the plain name');
  assert.equal(timelineSnippet({ parts: [{ text: '````file deck.pptx\n{"slides":[]}\n````\nHere is the deck.' }] }, 'AI reply'), 'Here is the deck.', 'a file block is not the title');
  assert.equal(timelineSnippet({ parts: [{ text: 'Plain [1] text' }] }, 'x'), 'Plain [1] text');
  assert.equal(timelineSnippet({ parts: [] }, 'AI reply'), 'AI reply');
  assert.equal(timelineSnippet({ parts: [{ text: 'a'.repeat(500) }] }, 'x').length, 240);
});

test('a panel that is closed again before the next picture leaves no veil over the chat', () => {
  const harness = createHarness({ messages: [{ role: 'user', parts: [{ text: 'Hello' }] }] });
  const veil = harness.elements.historySidebarOverlay;
  harness.helpers.toggleHistorySidebar(true);
  harness.helpers.toggleHistorySidebar(false);
  harness.settle();
  assert.equal(veil.classList.contains('visible'), false);
  harness.helpers.toggleHistorySidebar(true);
  harness.settle();
  assert.equal(veil.classList.contains('visible'), true);
});

test('the panel opens on the Timeline by default, with the sources of the latest reply in the other tab', () => {
  const harness = createHarness({ messages: [{ role: 'user', parts: [{ text: 'Weather?' }] }, reply('Mild [1].'), { role: 'user', parts: [{ text: 'And?' }] }, { role: 'model', parts: [{ text: 'No search here.' }] }] });
  assert.deepEqual(latestSources({ messages: [reply('x', []), reply('y')] }).map((source) => source.n), [1, 2], 'the latest reply that has pages');
  harness.helpers.toggleHistorySidebar(true);
  harness.settle();
  assert.equal(harness.selected(), 'timeline');
  assert.equal(harness.elements.historySidebar.classList.contains('visible'), true);
  assert.equal(harness.document.getElementById('history-sidebar-list').hidden, false);
  assert.equal(harness.document.getElementById('history-sources-list').hidden, true);
  assert.deepEqual([...harness.document.querySelectorAll('.history-sidebar-item .history-sidebar-text')].map((item) => item.textContent), ['Weather?', 'Mild.', 'And?', 'No search here.'], 'the record is not what is listed');
  const sourcesTab = harness.document.querySelector('[data-history-tab="sources"]');
  assert.equal(sourcesTab.querySelector('.history-tab-count').textContent, '2');
  sourcesTab.click();
  assert.equal(harness.selected(), 'sources');
  assert.equal(harness.document.getElementById('history-sources-list').hidden, false);
  assert.equal(harness.document.getElementById('history-sidebar-list').hidden, true);
  assert.equal(harness.document.querySelectorAll('#history-sources-list a.source-item').length, 2);
  assert.match(harness.document.querySelector('.history-sources-count').textContent, /Sources · 2/);
  assert.equal(harness.document.querySelector('.source-item-snippet').textContent, 'Rate limits', 'the panel shows the start of the text');
  harness.document.querySelector('[data-history-tab="timeline"]').click();
  assert.equal(harness.selected(), 'timeline');
  harness.window.close();
});

test('the Sources button opens the panel on the Sources tab with the sources of its reply, and an active open is the Timeline again', () => {
  resetSiteNames();
  const harness = createHarness({ messages: [reply('Mild [1].')] });
  const mine = [{ n: 1, title: 'Only this', url: 'https://only.example/a' }];
  harness.document.dispatchEvent(new harness.window.CustomEvent('noureon:open-sources', { detail: { sources: mine } }));
  harness.settle();
  assert.equal(harness.selected(), 'sources');
  assert.deepEqual([...harness.document.querySelectorAll('#history-sources-list .source-item-title')].map((node) => node.textContent), ['Only this']);
  assert.equal(harness.elements.historySidebar.classList.contains('visible'), true);
  harness.document.querySelector('[data-history-close]').click();
  assert.equal(harness.elements.historySidebar.classList.contains('visible'), false);
  // Opened by hand (the button, a swipe): the Timeline, on a computer and on a phone alike; the button closes it again.
  const toggle = harness.elements.historyPanelToggleBtn;
  toggle.click();
  harness.settle();
  assert.equal(harness.selected(), 'timeline');
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(toggle.classList.contains('is-active'), true);
  harness.document.querySelector('[data-history-tab="sources"]').click();
  assert.equal(harness.selected(), 'sources');
  toggle.click();
  assert.equal(harness.elements.historySidebar.classList.contains('visible'), false);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(toggle.classList.contains('is-active'), false);
  harness.window.close();
});

test('a panel with no sources says so, and the panel closes with its button and the Escape key, but not under an open sheet', async () => {
  const harness = createHarness({ messages: [{ role: 'model', parts: [{ text: 'Plain.' }] }] });
  harness.helpers.toggleHistorySidebar(true, { tab: 'sources' });
  harness.settle();
  assert.equal(harness.selected(), 'sources');
  assert.match(harness.document.querySelector('.history-sources-empty').textContent, /no sources/i);
  assert.equal(harness.document.querySelector('[data-history-tab="sources"] .history-tab-count'), null);
  const esc = () => harness.document.dispatchEvent(new harness.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await openSourceSheet({ document: harness.document, sources: pages, language: 'en' }).ready;
  esc();
  assert.equal(harness.elements.historySidebar.classList.contains('visible'), true, 'the sheet takes the key first, and only it closes');
  esc();
  assert.equal(harness.elements.historySidebar.classList.contains('visible'), false);
  harness.window.close();
});

test('on a wide screen the chat makes room for the panel and no veil is needed; narrower, it lies over the chat', () => {
  const wide = createHarness({ width: 1500 });
  wide.helpers.toggleHistorySidebar(true);
  wide.settle();
  assert.equal(wide.main.classList.contains('history-docked'), true);
  wide.helpers.toggleHistorySidebar(false);
  assert.equal(wide.main.classList.contains('history-docked'), false);
  const narrow = createHarness({ width: 900 });
  narrow.helpers.toggleHistorySidebar(true);
  narrow.settle();
  assert.equal(narrow.main.classList.contains('history-docked'), false);
  assert.equal(narrow.elements.historySidebarOverlay.classList.contains('visible'), true, 'over the chat, with its veil');
  wide.window.close();
  narrow.window.close();
});

test('an open panel follows the chat: another chat, a new reply', () => {
  resetSiteNames();
  const harness = createHarness({ messages: [reply('Mild [1].')] });
  const titles = () => [...harness.document.querySelectorAll('#history-sources-list .source-item-title')].map((node) => node.textContent);
  const items = () => harness.document.querySelectorAll('#history-sidebar-list .history-sidebar-item').length;
  harness.helpers.toggleHistorySidebar(true, { tab: 'sources', sources: [{ n: 1, title: 'Of the first chat', url: 'https://one.example/a' }] });
  harness.settle();
  assert.deepEqual(titles(), ['Of the first chat']);

  // The panel shows the sources of one reply; another chat on screen is not that reply's chat any more.
  const other = { id: 'b', messages: [reply('Other [1].', [{ n: 1, title: 'Of the second chat', url: 'https://two.example/b' }])] };
  harness.show(other);
  harness.document.dispatchEvent(new harness.window.CustomEvent('noureon:chat-changed'));
  harness.settle();
  assert.deepEqual(titles(), ['Of the second chat']);

  // The timeline and the sources of the chat on screen grow with it.
  harness.document.querySelector('[data-history-tab="timeline"]').click();
  assert.equal(items(), 1);
  other.messages.push({ role: 'user', parts: [{ text: 'Again?' }] }, reply('Again [1].', [{ n: 1, title: 'Newer page', url: 'https://three.example/c' }]));
  harness.document.dispatchEvent(new harness.window.CustomEvent('noureon:chat-changed'));
  harness.settle();
  assert.equal(items(), 3);
  harness.document.querySelector('[data-history-tab="sources"]').click();
  assert.deepEqual(titles(), ['Newer page'], 'the latest reply that has pages');

  // A closed panel is left alone.
  harness.document.querySelector('[data-history-close]').click();
  other.messages.push({ role: 'user', parts: [{ text: 'More' }] });
  harness.document.dispatchEvent(new harness.window.CustomEvent('noureon:chat-changed'));
  harness.settle();
  harness.window.close();
});

test('the Sources tab, opened with the button of the top bar, shows the memory and the conversations of the newest reply with the pages', async () => {
  const { setNotesMemory, setPageHistory } = await import('../src/app/runtime/memory-store/memory-ref.js');
  const note = { id: 'n1', text: 'Lives in Banqiao', status: 'active', kind: 'fact', surface: 'normal', keywords: [], observedAt: '2026-10-01T00:00:00.000Z', createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', lastUsedAt: null, recallCount: 0, version: 1 };
  setNotesMemory({ getStore: () => ({ isLoaded: () => true, getNotes: () => [note], commitNotes: async () => 1 }) });
  setPageHistory({ conversations: () => [{ id: 'c1', title: 'Scooter commute', lastUpdatedAt: '2026-10-21T00:00:00.000Z' }] });
  const message = { ...reply('Rain tomorrow [1].'), metadata: { memoryUsed: ['n1'], memoryHistory: [{ id: 'c1', title: 'Scooter commute', at: '2026-10-21T00:00:00.000Z' }] } };
  const { window, document, elements, helpers, settle } = createHarness({ messages: [message] });
  try {
    helpers.toggleHistorySidebar(true, { tab: 'sources' });
    settle();
    const tabs = [...document.querySelectorAll('.source-panel-tab')].map((tab) => tab.textContent);
    assert.deepEqual(tabs, ['All4', 'Web2', 'Memory1', 'Chats1']);
    assert.match(elements.historySidebar.querySelector('#history-sources-list').textContent, /Lives in Banqiao/);
    assert.match(elements.historySidebar.querySelector('#history-sources-list').textContent, /Scooter commute/);
  } finally {
    setNotesMemory(null);
    setPageHistory(null);
    window.happyDOM.abort();
  }
});

test('beside the chat the panel tells when it comes and goes, and goes and comes back as it was when it is asked (the big screen of the browser agent has the same place)', () => {
  const { window, document, elements, settle, selected, main } = createHarness({ messages: [reply('Answer [1].')] });
  const told = [];
  document.addEventListener('noureon:side-panel', (event) => told.push(event.detail.open));
  const ask = (open) => { document.dispatchEvent(new window.CustomEvent('noureon:side-panel-ask', { detail: { open } })); settle(); };
  ask(false);
  assert.deepEqual(told, [], 'closed already');
  document.dispatchEvent(new window.CustomEvent('noureon:open-sources', { detail: { sources: pages } }));
  settle();
  assert.deepEqual(told, [true]);
  ask(false);
  assert.equal(elements.historySidebar.classList.contains('visible'), false);
  assert.equal(main.classList.contains('history-docked'), false);
  ask(true);
  assert.ok(main.classList.contains('history-docked'));
  assert.equal(selected(), 'sources', 'the tab it was on');
  assert.equal(document.querySelectorAll('#history-sources-list .source-item').length, 2, 'the sources that were asked for');
  assert.deepEqual(told, [true, false, true]);

  const narrow = createHarness({ messages: [reply('Answer.')], width: 800 });
  const heard = [];
  narrow.document.addEventListener('noureon:side-panel', () => heard.push(1));
  narrow.helpers.toggleHistorySidebar?.(true);
  narrow.elements.historyPanelToggleBtn.click();
  assert.deepEqual(heard, [], 'over the chat it is nobody else\'s place');
});
