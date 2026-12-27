import assert from 'node:assert/strict';
import test from 'node:test';

import { createSingleModelResponseLifecycle } from '../src/app/runtime/reply/single-model-response-lifecycle.js';
import { sandboxText } from '../src/app/runtime/sandbox/sandbox-texts.js';
import { formatSandboxRunBlock, liftSandboxRunBlock, summarizeSandboxRunText } from '../src/shared/run-record/sandbox-run-block.js';
import { createSandboxLedger } from '../src/app/ui/sandbox/sandbox-ledger.js';
import { createSandboxRunElement } from '../src/app/ui/sandbox/sandbox-run-view.js';
import { createThinkingBlock } from '../src/app/ui/thinking/thinking-block.js';
import { fillThinkingText } from '../src/app/ui/thinking/thinking-text.js';
import { createDom } from './behaviours/helpers/create-dom.js';

const bubble = (document) => {
  const host = document.createElement('div');
  const answer = document.createElement('div');
  answer.className = 'message-content';
  host.append(answer);
  document.body.append(host);
  return { host, answer };
};

test('the blank lines that end or begin a thought summary are not drawn (they were a blank space under the thinking, and in the saved reply)', () => {
  const { window, cleanup } = createDom('');
  try {
    const node = window.document.createElement('pre');
    fillThinkingText(window.document, node, '\n\nSince today is the 23rd, I should look up the news.\n\n');
    assert.equal(node.textContent, 'Since today is the 23rd, I should look up the news.');
    // A paragraph break in the middle stays; the next paragraph comes in after it.
    fillThinkingText(window.document, node, 'First paragraph.\n\nSecond paragraph.\n\n');
    assert.equal(node.textContent, 'First paragraph.\n\nSecond paragraph.');
    fillThinkingText(window.document, node, '   ');
    assert.equal(node.textContent, '');
  } finally {
    cleanup();
  }
});

test('thought summaries show their headings in bold, and nothing else is treated as markup', () => {
  const { window, cleanup } = createDom('');
  try {
    const node = window.document.createElement('pre');
    fillThinkingText(window.document, node, '**Plan**\nDo <b>this</b> then **that**');
    assert.deepEqual([...node.querySelectorAll('strong')].map((item) => item.textContent), ['Plan', 'that']);
    assert.equal(node.querySelector('b'), null);
    assert.equal(node.textContent, 'Plan\nDo <b>this</b> then that');
  } finally {
    cleanup();
  }
});

test('the thinking line streams above the answer, folded until it is opened, and shows how long it took', () => {
  const { window, cleanup } = createDom('');
  try {
    const { document } = window;
    const { host, answer } = bubble(document);
    let clock = 0;
    const block = createThinkingBlock({ document, host, before: answer, language: 'en', now: () => clock });
    assert.equal(host.firstElementChild.classList.contains('ledger'), true, 'above the answer');
    assert.equal(host.querySelector('.ledger-label').textContent, sandboxText('en', 'thinkingLive'));
    block.add('**Plan**\n', 'summary');
    block.add('Read the file.', 'summary');
    assert.equal(host.querySelector('.ledger-thought').textContent, 'Plan\nRead the file.');
    assert.equal(host.querySelector('.ledger-body').hidden, true, 'folded while it thinks: nothing opens by itself');
    host.querySelector('.ledger-row-head').click();
    assert.equal(host.querySelector('.ledger-body').hidden, false, 'opened by the reader');
    clock = 12_400;
    block.collapse();
    assert.equal(host.querySelector('.ledger-label').textContent, sandboxText('en', 'thinkingDoneSummary', { s: 12 }));
    assert.equal(host.querySelector('.ledger-body').hidden, true, 'folded when the answer starts');
    block.add('late', 'raw');
    assert.equal(host.querySelector('.ledger-thought').textContent, 'Plan\nRead the file.', 'nothing more is added afterwards');
    block.remove();
    assert.equal(host.querySelector('.ledger'), null);
  } finally {
    cleanup();
  }
});

test('an ordinary reply keeps the model\'s thinking in its run record and shows it after a reload', async () => {
  const { window, cleanup } = createDom('');
  try {
    const { document } = window;
    const { host, answer } = bubble(document);
    let clock = 1000;
    const seen = [];
    const lifecycle = createSingleModelResponseLifecycle({
      now: () => (clock += 1000),
      getOutputMode: () => 'playback',
      renderSingleModelProgress: () => '',
      startProgressTicker: () => 1,
      stopProgressTicker: () => {},
      buildSingleModelTranslatedRequestParts: async (parts) => parts,
      streamApiCall: async (parts, onChunk, signal, forced, options) => {
        options.onReasoning('**Plan**\n', 'summary');
        seen.push(host.querySelector('.ledger-thought')?.textContent);
        options.onReasoning('Read it.', 'summary');
        onChunk('Answer');
        seen.push(host.querySelector('.ledger-body')?.hidden);
        return 'Answer';
      },
      streamMarkdownResponse: async () => '',
      playbackStreamingMarkdownResponse: async () => {},
      renderIncrementalResponse: () => {},
      getOpenCouncilDetailKeys: () => new Set(),
      restoreOpenCouncilDetails: () => {},
      getDocument: () => document
    });
    const result = await lifecycle.run({
      targetElement: answer,
      userParts: [{ text: 'Hi' }],
      modelInfo: { id: 'm', name: 'M' },
      conversation: { model: 'm' },
      signal: new AbortController().signal,
      uiLanguage: 'en'
    });
    assert.deepEqual(seen, ['Plan', true], 'streamed live (the newline that ends a paragraph is not drawn), then folded once the answer began');
    assert.equal(host.querySelector('.ledger'), null, 'the live line is replaced by the saved one');
    const { run, text } = liftSandboxRunBlock(result.fullResponse);
    assert.equal(text, 'Answer');
    assert.equal(run.thought, '**Plan**\nRead it.');
    assert.equal(run.thoughtKind, 'summary');
    assert.ok(run.thoughtMs >= 1000);
    assert.deepEqual(run.steps, []);
    assert.equal(summarizeSandboxRunText(result.fullResponse), 'Answer', 'the model never reads its own thinking back');
    // After a reload the saved line is drawn from the run record.
    const view = createSandboxRunElement(document, run, { language: 'en' });
    assert.equal(view.querySelector('summary').textContent, sandboxText('en', 'thinkingDoneSummary', { s: Math.round(run.thoughtMs / 1000) }));
    assert.equal(view.querySelector('.sandbox-run-thought-text').textContent, 'Plan\nRead it.');
    assert.equal(view.querySelector('strong').textContent, 'Plan');
  } finally {
    cleanup();
  }
});

test('stopping while the model is thinking leaves "Thinking interrupted" with what it had thought, not nothing', async () => {
  const { window, cleanup } = createDom('');
  try {
    const { document } = window;
    const { host, answer } = bubble(document);
    const controller = new AbortController();
    const lifecycle = createSingleModelResponseLifecycle({
      now: (() => { let clock = 0; return () => (clock += 1000); })(),
      getOutputMode: () => 'playback',
      renderSingleModelProgress: () => '',
      startProgressTicker: () => 1,
      stopProgressTicker: () => {},
      buildSingleModelTranslatedRequestParts: async (parts) => parts,
      streamApiCall: async (parts, onChunk, signal, forced, options) => {
        options.onReasoning('先想第一步', 'raw');
        controller.abort();
        throw new DOMException('Aborted', 'AbortError');
      },
      streamMarkdownResponse: async () => '',
      playbackStreamingMarkdownResponse: async () => {},
      renderIncrementalResponse: () => {},
      getOpenCouncilDetailKeys: () => new Set(),
      restoreOpenCouncilDetails: () => {},
      getDocument: () => document
    });
    const result = await lifecycle.run({
      targetElement: answer,
      userParts: [{ text: 'Hi' }],
      modelInfo: { id: 'm', name: 'M' },
      conversation: { model: 'm' },
      signal: controller.signal,
      uiLanguage: 'zh-TW'
    });
    const { run, text } = liftSandboxRunBlock(result.fullResponse);
    assert.equal(text, '', 'no answer');
    assert.equal(run.thought, '先想第一步');
    assert.equal(run.thoughtInterrupted, true);
    assert.equal(host.querySelector('.ledger'), null);
    const view = createSandboxRunElement(document, run, { language: 'zh-TW' });
    assert.equal(view.querySelector('summary').textContent, sandboxText('zh-TW', 'thinkingInterrupted'));
    assert.equal(view.querySelector('.sandbox-run-thought-text').textContent, '先想第一步');
    // Stopped before it thought anything: still the old behaviour, nothing is kept.
    const quiet = createSingleModelResponseLifecycle({
      now: () => 0,
      getOutputMode: () => 'playback',
      renderSingleModelProgress: () => '',
      startProgressTicker: () => 1,
      stopProgressTicker: () => {},
      buildSingleModelTranslatedRequestParts: async (parts) => parts,
      streamApiCall: async () => { throw new DOMException('Aborted', 'AbortError'); },
      streamMarkdownResponse: async () => '',
      playbackStreamingMarkdownResponse: async () => {},
      renderIncrementalResponse: () => {},
      getOpenCouncilDetailKeys: () => new Set(),
      restoreOpenCouncilDetails: () => {}
    });
    const stopped = new AbortController();
    stopped.abort();
    await assert.rejects(quiet.run({ targetElement: answer, userParts: [{ text: 'Hi' }], modelInfo: { id: 'm' }, conversation: { model: 'm' }, signal: stopped.signal, uiLanguage: 'en' }), /Abort/);
  } finally {
    cleanup();
  }
});

test('an interrupted thought is drawn as interrupted in every language, with or without Python steps', () => {
  const { window, cleanup } = createDom('');
  try {
    for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) {
      const label = sandboxText(language, 'thinkingInterrupted');
      assert.notEqual(label, 'thinkingInterrupted');
      const plain = createSandboxRunElement(window.document, { v: 1, status: 'stopped', steps: [], thought: 'x', thoughtInterrupted: true }, { language });
      assert.equal(plain.querySelector('summary').textContent, label);
      const withSteps = createSandboxRunElement(window.document, { v: 1, status: 'stopped', steps: [{ title: '', code: 'a', stdout: '', stderr: '', files: [], elapsedMs: 1 }], thought: 'x', thoughtInterrupted: true }, { language });
      assert.ok([...withSteps.querySelectorAll('summary')].some((node) => node.textContent === label));
    }
  } finally {
    cleanup();
  }
});

test('the seconds a thinking line shows can be the server\'s: a page that comes in late counts from when it began, and the time is told at the end', () => {
  const { window, cleanup } = createDom('');
  try {
    const { document } = window;
    const { host, answer } = bubble(document);
    let clock = 100_000;
    // This page came in when the reply had been thinking for 7 seconds already.
    const block = createThinkingBlock({ document, host, before: answer, language: 'en', now: () => clock, startOffsetMs: 7000 });
    block.add('thinking', 'raw');
    clock += 2000;
    // What this page measured would be 9 s; the server says it was 10.4 s on every page.
    block.collapse(10_400);
    assert.equal(host.querySelector('.ledger-label').textContent, sandboxText('en', 'thinkingDoneRaw', { s: 10 }));
    block.remove();
  } finally {
    cleanup();
  }
});

test('a reply the browser agent worked in keeps the line of how long it all took (the live line), not only how long the model thought', () => {
  const { window, cleanup } = createDom();
  try {
    const run = { v: 1, status: 'done', steps: [], elapsedMs: 28_000, thought: 'Plan the clicks', thoughtMs: 24_000, thoughtKind: 'raw', browser: { end: 'done', steps: [{ action: 'open', domain: 'a.example', label: 'Opened a.example' }] } };
    const view = createSandboxRunElement(window.document, run, { language: 'en' });
    const summary = view.querySelector('summary').textContent;
    assert.match(summary, /^Thought for 28s/, 'the saved line says the same as the live line did');
    assert.ok(!/24/.test(summary));
    // The thinking is still there, as a row of the process, with its own time.
    assert.ok([...view.querySelectorAll('summary, .ledger-row-head, .sandbox-run-summary')].length >= 1);
    assert.ok(view.querySelector('.sandbox-run-thought-text, .ledger-thought'));
  } finally {
    cleanup();
  }
});

test('a page that comes in late shows since when it has been thinking, and the line stands still while a call is written (Allen, 2026-12-27)', () => {
  const { window, cleanup } = createDom('');
  try {
    const { host } = bubble(window.document);
    const block = createThinkingBlock({ document: window.document, host, language: 'zh-TW', startOffsetMs: 181_000, label: '正在構思空間……' });
    const row = host.querySelector('.ledger-row');
    const line = () => [row.querySelector('.ledger-label').textContent, row.querySelector('.ledger-time').textContent, row.classList.contains('is-running')];
    assert.deepEqual(line(), ['正在構思空間……', '3:01', true]);
    block.add('One');
    block.pause();
    assert.equal(row.classList.contains('is-running'), false);
    assert.match(line()[0], /181/);
    block.setLabel('正在檢查空間……');
    block.add(' two');
    assert.deepEqual(line(), ['正在檢查空間……', '3:01', true], 'it thinks again, with the clock of its beginning');
    assert.match(row.querySelector('.ledger-thought').textContent, /One two/);
    block.collapse();
    assert.equal(row.classList.contains('is-running'), false);
    block.remove();
  } finally { cleanup(); }
});

test('a saved reply draws each stretch of its thinking where it happened among the searches, each with its own seconds', () => {
  const { window, cleanup } = createDom('');
  try {
    const run = { v: 1, status: 'done', steps: [], elapsedMs: 600_000, thoughtMs: 15_000, thoughts: [{ text: 'Look it up', ms: 12_000 }, { text: 'Now I know', ms: 3000 }], order: 'twt', web: [{ kind: 'search', target: 'weather', ns: [1] }], sources: [{ n: 1, url: 'https://a.example', title: 'A' }] };
    const saved = liftSandboxRunBlock(formatSandboxRunBlock(run)).run;
    assert.deepEqual(saved.thoughts, run.thoughts);
    assert.equal(saved.order, 'twt');
    const view = createSandboxRunElement(window.document, saved, { language: 'en' });
    assert.deepEqual([...view.querySelectorAll('.sandbox-run-steps .ledger-label')].map((node) => node.textContent), [
      sandboxText('en', 'thinkingDoneRaw', { s: 12 }),
      sandboxText('en', 'webSearched', { query: 'weather', host: 'weather' }),
      sandboxText('en', 'thinkingDoneRaw', { s: 3 })
    ]);
  } finally {
    cleanup();
  }
});

test('the live list gives each stretch of thinking its own line, in its place, with the seconds the server says', () => {
  const { window, cleanup } = createDom('');
  try {
    const { document } = window;
    const { host, answer } = bubble(document);
    const list = createSandboxLedger({ document, host, before: answer, language: 'en', summary: true });
    list.event({ type: 'stretch', text: 'Look it ' });
    list.event({ type: 'stretch', text: 'up' });
    list.event({ type: 'thought-end', ms: 12_000 });
    list.event({ type: 'searching', label: 'Searching', doneLabel: 'Searched weather', kind: 'search', target: 'weather' });
    list.event({ type: 'sources', sources: [{ n: 1, url: 'https://a.example', title: 'A' }] });
    list.event({ type: 'stretch', text: 'Now I know' });
    list.event({ type: 'thought-end', ms: 3000 });
    list.event({ type: 'answering' });
    const rows = [...host.querySelectorAll('.ledger .ledger .ledger-row')];
    assert.deepEqual(rows.map((row) => row.querySelector('.ledger-label').textContent), [
      sandboxText('en', 'thinkingDoneRaw', { s: 12 }), 'Searched weather', sandboxText('en', 'thinkingDoneRaw', { s: 3 })
    ]);
    assert.equal(rows[0].querySelector('.ledger-thought').textContent, 'Look it up');
    list.remove();
  } finally {
    cleanup();
  }
});

test('thinking that says nothing (a model sends a quote mark or two) makes no line, live or saved (Allen, 2026-12-28)', () => {
  const { window, cleanup } = createDom('');
  try {
    const { document } = window;
    const { host, answer } = bubble(document);
    const list = createSandboxLedger({ document, host, before: answer, language: 'en', summary: true });
    list.event({ type: 'round', label: 'Thinking about it', doneLabel: 'Finished thinking' });
    list.event({ type: 'thinking', text: '" "' });
    list.event({ type: 'step', n: 1, title: 'Run', code: 'a' });
    assert.ok(![...host.querySelectorAll('.ledger-label')].some((node) => node.textContent === 'Finished thinking'));
    list.remove();
    const view = createSandboxRunElement(document, { v: 1, status: 'done', steps: [], elapsedMs: 9000, thoughts: [{ text: '" "', ms: 1000 }, { text: 'Real', ms: 2000 }], order: 'tot', tools: [{ kind: 'skill', name: 'x' }] }, { language: 'en' });
    assert.deepEqual([...view.querySelectorAll('.sandbox-run-steps .ledger-label')].map((node) => node.textContent), [sandboxText('en', 'skillLoaded', { name: 'x' }), sandboxText('en', 'thinkingDoneRaw', { s: 2 })]);
    assert.equal(createSandboxRunElement(document, { v: 1, status: 'done', steps: [], thought: '" "', thoughtMs: 800 }, { language: 'en' }).textContent, '');
  } finally {
    cleanup();
  }
});
