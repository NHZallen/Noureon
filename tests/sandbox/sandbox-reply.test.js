import assert from 'node:assert/strict';
import test from 'node:test';

import { modelSupportsToolCalling, MODEL_CATALOG, MODELS, NON_TOOL_CALLING_MODEL_IDS, TOOL_CALLING_MODEL_IDS } from '../../src/app/runtime/shell/model-registry.js';
import { describeFileModeState, resolveReplyMode } from '../../src/app/runtime/sandbox/file-mode.js';
import { MAX_RUNS_PER_REPLY, MAX_RUNS_WITH_CLI, getSandboxGuidance } from '../../src/app/runtime/sandbox/sandbox-guidance.js';
import { runSandboxReply, toolResultFor, trimForModel } from '../../src/app/runtime/sandbox/sandbox-reply.js';
import { SANDBOX_TEXT_KEYS, SANDBOX_TEXT_LANGUAGES, sandboxText } from '../../src/app/runtime/sandbox/sandbox-texts.js';
import {
  compactSandboxRunsForApi,
  formatSandboxRunBlock,
  liftSandboxRunBlock,
  summarizeSandboxRunText
} from '../../src/shared/run-record/sandbox-run-block.js';
import { createSandboxRunElement } from '../../src/app/ui/sandbox/sandbox-run-view.js';
import { summarizeFileBlocks } from '../../src/app/ui/files/file-history-compaction.js';
import { createDom } from '../behaviours/helpers/create-dom.js';

// A model that asks for the given calls round by round, then answers.
function scriptedModel(rounds) {
  const requests = [];
  const streamApiCall = async (parts, onChunk, signal, forced, options) => {
    requests.push(options);
    const round = rounds[requests.length - 1] || { text: 'Done.' };
    if (round.error) throw round.error;
    for (const chunk of round.chunks || [round.text || '']) onChunk(chunk);
    for (const raw of round.argumentChunks || []) options.onToolArguments?.({ name: round.argumentName || 'run_python', arguments: raw });
    options.onResponseComplete({ text: round.text || '', toolCalls: round.calls || [], parts: [], reasoningDetails: [], ...(round.finish ? { finishReason: round.finish } : {}) });
    return round.text || '';
  };
  return { streamApiCall, requests };
}

const call = (id, code, title = '', note = '') => ({ id, name: 'run_python', arguments: JSON.stringify({ ...(note ? { note } : {}), code, title }), args: { ...(note ? { note } : {}), code, title } });

function fakeSandbox(results) {
  const runs = [];
  const mounts = [];
  const sandbox = {
    prepare: async () => ({}),
    clear: async () => ({ cleared: true }),
    mount: async (files) => {
      mounts.push(files.map((file) => file.name));
      return { mounted: files };
    },
    run: async (code) => {
      runs.push(code);
      return typeof results === 'function' ? results(code) : results.shift();
    }
  };
  return { sandbox, runs, mounts };
}

test('text models are all marked with or without tool calling', () => {
  const textModels = MODELS.filter((model) => model.outputModality !== 'image').map((model) => model.id);
  for (const id of textModels) {
    assert.ok(TOOL_CALLING_MODEL_IDS.includes(id) !== NON_TOOL_CALLING_MODEL_IDS.includes(id), `${id} is listed exactly once`);
  }
  // A model that has retired (its retirementDate has come) is out of MODELS but may stay in the lists until it is taken out of the catalog.
  const catalogTextModels = MODEL_CATALOG.filter((model) => model.outputModality !== 'image').map((model) => model.id);
  assert.ok(TOOL_CALLING_MODEL_IDS.every((id) => catalogTextModels.includes(id)), 'no stale ids');
  assert.equal(modelSupportsToolCalling(MODELS.find((model) => model.id === 'gemini-helium')), true);
  assert.equal(modelSupportsToolCalling(MODELS.find((model) => model.id === 'nvidia/z-ai/glm-5.3-flash')), true, 'tried with a real key on 2026-10-16');
  assert.equal(modelSupportsToolCalling(MODELS.find((model) => model.id === 'nvidia/nemotron-3-ultra-550b-a55b:free')), true);
  assert.equal(modelSupportsToolCalling(MODELS.find((model) => model.outputModality === 'image')), false);
});

test('a reply uses Advanced mode only when chosen and possible, and says why not', () => {
  const supports = (model) => model?.id === 'ok';
  const base = { conversation: {}, config: {}, modelInfo: { id: 'ok' }, supportsToolCalling: supports };
  assert.deepEqual(resolveReplyMode(base), { advanced: true, reason: null }, 'Advanced is the default');
  assert.deepEqual(resolveReplyMode({ ...base, config: { fileModeDefault: 'standard' } }), { advanced: true, reason: null }, 'the old setting is ignored: the model and the device decide');
  assert.deepEqual(resolveReplyMode({ ...base, conversation: { fileMode: 'standard' } }), { advanced: true, reason: null }, 'a Standard picked in an older version is ignored');
  assert.deepEqual(resolveReplyMode({ ...base, conversation: { retentionMode: 'ephemeral' } }), { advanced: true, reason: null }, 'a temporary chat can make files too');
  assert.equal(resolveReplyMode({ ...base, isCouncil: true }).reason, 'council');
  assert.equal(resolveReplyMode({ ...base, config: { isLearningMode: true } }).reason, 'learning');
  assert.equal(resolveReplyMode({ ...base, modelInfo: { id: 'no' } }).reason, 'model-unsupported');
  assert.equal(resolveReplyMode({ ...base, browserSupported: false }).reason, 'browser-unsupported');
  const state = describeFileModeState({ ...base, modelInfo: { id: 'no' }, window: {} });
  assert.deepEqual(state, { value: 'standard', unavailableReason: 'model-unsupported', ready: false });
});

test('interface texts exist in all five languages', () => {
  assert.deepEqual(SANDBOX_TEXT_LANGUAGES, ['zh-TW', 'en', 'fr', 'ru', 'es']);
  for (const language of SANDBOX_TEXT_LANGUAGES) {
    for (const key of SANDBOX_TEXT_KEYS) {
      const value = sandboxText(language, key);
      assert.ok(value && value !== key, `${language} ${key}`);
    }
  }
  assert.equal(sandboxText('en', 'sandboxRunning', { n: 2, title: 'Charts' }), 'Running code: Charts');
});

test('the loop runs each requested call, returns the results and stops when the model answers', async () => {
  const model = scriptedModel([
    { calls: [call('c1', 'print(sum([3, 5, 7]))', '加總', '我來算一下。')] },
    { text: '總和是 15。' }
  ]);
  const { sandbox, runs } = fakeSandbox([{ stdout: { text: '15\n', dropped: 0 }, stderr: { text: '', dropped: 0 }, error: null, files: [{ name: 'a.csv', size: 3, bytes: new Uint8Array(3) }], elapsedMs: 12 }]);
  const statuses = [];
  const chunks = [];
  const events = [];
  const result = await runSandboxReply({
    streamApiCall: model.streamApiCall,
    requestParts: [{ text: '算總和' }],
    onChunk: (chunk) => chunks.push(chunk),
    getSandbox: () => sandbox,
    onStatus: (status) => statuses.push(status),
    onEvent: (event) => events.push(event)
  });
  assert.deepEqual(runs, ['print(sum([3, 5, 7]))']);
  // The answer is only the answer, live and kept; the model says nothing about a run (no narration is drawn between the steps).
  assert.equal(result.text, '總和是 15。');
  assert.equal(chunks.join(''), '總和是 15。');
  assert.equal(events.some((event) => event.type === 'narration'), false);
  assert.equal('narration' in result.run.steps[0], false);
  assert.equal(model.requests.length, 2);
  assert.equal(model.requests[0].tools[0].name, 'run_python');
  assert.match(model.requests[0].additionalSystemInstruction, /Advanced mode: Python in the browser/);
  const [turn] = model.requests[1].toolTurns;
  assert.equal(turn.results[0].id, 'c1');
  assert.deepEqual(JSON.parse(turn.results[0].content), { ok: true, stdout: '15\n', stderr: '', files: [{ path: '/output/a.csv', size: 3 }], elapsed_ms: 12 });
  assert.equal(result.run.status, 'done');
  assert.equal(result.run.elapsedMs >= 0, true, 'how long the whole reply took is recorded');
  assert.deepEqual(result.run.steps.map((step) => [step.title, step.stdout, step.files]), [['加總', '15\n', [{ name: 'a.csv', size: 3 }]]]);
  assert.ok(statuses.includes('正在執行程式：加總'));
});

test('with web research, the model searches and opens pages next to Python, and the words before them are not the answer', async () => {
  const model = scriptedModel([
    { calls: [{ id: 's1', name: 'web_search', arguments: '{}', args: { query: 'noureon version' } }] },
    { text: '', calls: [{ id: 'o1', name: 'open_page', arguments: '{}', args: { url: 'https://example.com/v' } }, call('c1', 'print(1)', '算')] },
    { text: '版本是 17.3.0。' }
  ]);
  const { sandbox, runs } = fakeSandbox([{ stdout: { text: '1\n', dropped: 0 }, stderr: { text: '', dropped: 0 }, error: null, files: [], elapsedMs: 1 }]);
  const searched = [];
  const opened = [];
  const found = [];
  const events = [];
  const chunks = [];
  const result = await runSandboxReply({
    streamApiCall: model.streamApiCall,
    requestParts: [{ text: 'q' }],
    onChunk: (chunk) => chunks.push(chunk),
    getSandbox: () => sandbox,
    language: 'en',
    research: {
      searchWeb: async ({ query }) => { searched.push(query); return { results: [{ title: 'V', url: 'https://example.com/v', content: '17.3.0' }] }; },
      openPage: async (urls) => { opened.push(...urls); return { pages: [{ url: urls[0], text: 'version 17.3.0' }], failed: [] }; },
      onSources: (sources) => found.push(...sources)
    },
    onEvent: (event) => events.push(event)
  });
  assert.deepEqual(model.requests[0].tools.map((tool) => tool.name), ['run_python', 'web_search', 'open_page', 'find_in_page']);
  assert.match(model.requests[0].additionalSystemInstruction, /web_search/);
  assert.deepEqual(searched, ['noureon version']);
  assert.deepEqual(opened, ['https://example.com/v']);
  assert.deepEqual(runs, ['print(1)']);
  assert.equal(found.length, 2);
  assert.equal(result.text, '版本是 17.3.0。');
  assert.equal(chunks.join(''), '版本是 17.3.0。');
  assert.equal(events.some((event) => event.type === 'narration'), false);
  assert.deepEqual(model.requests[2].toolTurns.map((turn) => turn.results.map((entry) => entry.name)), [['web_search'], ['open_page', 'run_python']]);
  assert.equal(result.run.steps.length, 1, 'only Python is a step');
});

test('text is the answer and shows as it comes, a short one as much as a long one', async () => {
  const long = '長'.repeat(500);
  const model = scriptedModel([{ chunks: [long.slice(0, 100), long.slice(100)], text: long }]);
  const chunks = [];
  const result = await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [{ text: 'q' }], onChunk: (chunk) => chunks.push(chunk), getSandbox: () => fakeSandbox([]).sandbox });
  assert.equal(result.text, long);
  assert.deepEqual(chunks, [long.slice(0, 100), long.slice(100)], 'streamed in the pieces it came in');
  const short = scriptedModel([{ chunks: ['短的', '答案。'], text: '短的答案。' }]);
  const shortChunks = [];
  const shortResult = await runSandboxReply({ streamApiCall: short.streamApiCall, requestParts: [{ text: 'q' }], onChunk: (chunk) => shortChunks.push(chunk), getSandbox: () => fakeSandbox([]).sandbox });
  assert.equal(shortResult.text, '短的答案。');
  assert.deepEqual(shortChunks, ['短的', '答案。'], 'nothing is held back to find out whether it was an announcement');
});

test('the text a model writes before a call is the answer: shown at once and kept, never held back or made into anything else', async () => {
  const lateEvents = [];
  const lateChunks = [];
  const late = scriptedModel([{ chunks: ['我先算一下。'], text: '我先算一下。', calls: [call('c1', 'print(2)')] }, { text: '答案是 2。' }]);
  const lateResult = await runSandboxReply({
    streamApiCall: late.streamApiCall, requestParts: [{ text: 'q' }], onChunk: (chunk) => lateChunks.push(chunk),
    getSandbox: () => fakeSandbox([{ stdout: { text: '2\n', dropped: 0 }, stderr: { text: '', dropped: 0 }, error: null, files: [], elapsedMs: 1 }]).sandbox,
    onEvent: (event) => lateEvents.push(event)
  });
  assert.equal(lateChunks[0], '我先算一下。', 'shown at once');
  assert.equal(lateResult.text, '我先算一下。\n\n答案是 2。');
  assert.equal(lateEvents.some((event) => event.type === 'narration'), false);
});

test('after the run limit the model gets no tool and must answer', async () => {
  const rounds = Array.from({ length: MAX_RUNS_PER_REPLY }, (_, index) => ({ calls: [call(`c${index}`, 'x = 1')] }));
  rounds.push({ text: 'Final.' });
  const model = scriptedModel(rounds);
  const { sandbox } = fakeSandbox(() => ({ stdout: '', stderr: '', error: null, files: [], elapsedMs: 1 }));
  const result = await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [], getSandbox: () => sandbox });
  assert.equal(result.run.steps.length, MAX_RUNS_PER_REPLY);
  assert.deepEqual(model.requests.at(-1).tools, [], 'the last request has no tool');
  assert.equal(result.text, 'Final.');
});

test('Python failing to load turns into Standard mode with a note to the model', async () => {
  const model = scriptedModel([{ calls: [call('c1', 'print(1)')] }, { text: 'Here is the file as a block.' }]);
  const result = await runSandboxReply({
    streamApiCall: model.streamApiCall,
    requestParts: [],
    getSandbox: () => ({ prepare: async () => { throw new Error('offline'); }, clear: async () => {}, run: async () => ({}) })
  });
  assert.equal(result.run.fallback, 'sandbox-load-failed');
  assert.deepEqual(model.requests[1].tools, []);
  assert.match(JSON.parse(model.requests[1].toolTurns[0].results[0].content).note, /Do not call run_python again/);
});

test('stopping keeps the steps so far and marks the run stopped', async () => {
  const controller = new AbortController();
  const model = scriptedModel([{ calls: [call('c1', 'while True: pass')] }]);
  const { sandbox } = fakeSandbox(() => {
    controller.abort();
    return { stopped: true };
  });
  const result = await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [], signal: controller.signal, getSandbox: () => sandbox });
  assert.equal(result.run.status, 'stopped');
  assert.equal(result.run.steps[0].stopped, true);
  assert.equal(model.requests.length, 1);
});

test('Gemini refusing search together with the tool falls back to answering without Python', async () => {
  const refusal = Object.assign(new Error('Tool use with search is unsupported'), { status: 400 });
  const model = scriptedModel([{ error: refusal }, { text: 'Searched answer.' }]);
  const result = await runSandboxReply({
    streamApiCall: model.streamApiCall,
    requestParts: [],
    requestOptions: { webSearchEnabled: true },
    provider: 'gemini',
    getSandbox: () => fakeSandbox([]).sandbox
  });
  assert.equal(result.text, 'Searched answer.');
  assert.equal(result.run.fallback, 'search-conflict');
  assert.deepEqual(model.requests[1].tools, []);
});

test('long output reaches the model as its start and end', () => {
  const text = `${'a'.repeat(9000)}${'b'.repeat(9000)}`;
  const trimmed = trimForModel(text, 1000);
  assert.ok(trimmed.startsWith('a'.repeat(700)) && trimmed.endsWith('b'.repeat(300)));
  assert.match(trimmed, /17000 characters omitted/);
  assert.deepEqual(JSON.parse(toolResultFor({ error: 'KeyError', restarted: true, stdout: '', stderr: '' })), {
    ok: false, stdout: '', stderr: '', error: 'KeyError', files: [], restarted: true,
    note: 'The Python environment was restarted; variables from earlier calls are gone.', elapsed_ms: 0
  });
});

test('the run record is stored above the answer and only a summary reaches the model', () => {
  const run = { status: 'done', steps: [{ title: 'T', code: 'print("```")\nx = 1', stdout: 'out', stderr: '', files: [{ name: 'r.xlsx', size: 10 }], elapsedMs: 5, outputs: [{ bytes: new Uint8Array(1) }] }] };
  const text = `${formatSandboxRunBlock(run)}The answer.`;
  const lifted = liftSandboxRunBlock(text);
  assert.equal(lifted.text, 'The answer.');
  assert.equal(lifted.run.steps[0].code, 'print("```")\nx = 1', 'code with fences survives');
  assert.equal('outputs' in lifted.run.steps[0], false, 'file bytes are not stored in the text');
  assert.equal(summarizeSandboxRunText(text), '[Earlier in this reply Python ran 1 time in the sandbox; it created /output/r.xlsx. That environment is gone.]\nThe answer.');
  assert.equal(summarizeFileBlocks(text).startsWith('[Earlier in this reply'), true, 'memory and titles see the summary');
  const history = compactSandboxRunsForApi([{ role: 'user', parts: [{ text }] }, { role: 'model', parts: [{ text }] }]);
  assert.equal(history[0].parts[0].text, text, 'user text is left alone');
  assert.doesNotMatch(history[1].parts[0].text, /noureon-run|print/);
  assert.deepEqual(liftSandboxRunBlock('```noureon-run\nnot json\n```\n\nx'), { run: null, text: 'x' });
  assert.deepEqual(liftSandboxRunBlock('Plain.'), { run: null, text: 'Plain.' });
});

test('the run row opens to each step, and a switch to Standard is one grey line', () => {
  const { document, cleanup } = createDom('<div id="root"></div>');
  try {
    const run = liftSandboxRunBlock(`${formatSandboxRunBlock({
      status: 'done',
      steps: [
        { title: '讀取資料', code: 'import pandas', stdout: 'ok', files: [{ name: '報告.xlsx', size: 2048 }], elapsedMs: 1500 },
        { title: '', code: 'boom', error: 'NameError: boom', elapsedMs: 10 }
      ]
    })}x`).run;
    const element = createSandboxRunElement(document, run, { language: 'zh-TW' });
    // Saved before the total was kept: the steps add up to it.
    assert.equal(element.querySelector('summary').textContent, '已思考 2s · 執行失敗');
    const rows = [...element.querySelectorAll('.sandbox-run-row')];
    assert.equal(rows.length, 2, 'one line per step');
    assert.deepEqual(rows.map((row) => row.dataset.kind), ['code', 'code']);
    assert.equal(rows[0].querySelector('.ledger-label').textContent, '已執行程式：讀取資料');
    assert.equal(rows[1].querySelector('.ledger-label').textContent, '已執行程式');
    assert.equal(rows[1].classList.contains('is-failed'), true);
    assert.equal(rows[0].open, false, 'every step is folded on its own');
    assert.equal(rows[0].querySelector('code.language-python').textContent, 'import pandas');
    assert.match(rows[0].querySelector('.sandbox-run-files').textContent, /\/output\/報告\.xlsx（2 KB）/);
    assert.equal(rows[1].querySelector('.ledger-output.is-error').textContent, 'NameError: boom');
    const note = createSandboxRunElement(document, { status: 'done', steps: [], fallback: 'model-unsupported' }, { language: 'en' });
    assert.equal(note.textContent, 'Switched to Standard mode: the current model cannot run code');
    assert.equal(note.querySelector('details'), null);
  } finally {
    cleanup();
  }
});

test('the run line says how long the whole reply took, and the rows follow the order things happened in', () => {
  const { document, cleanup } = createDom('<div id="root"></div>');
  try {
    const run = liftSandboxRunBlock(`${formatSandboxRunBlock({
      status: 'done',
      elapsedMs: 628_000,
      thought: 'Now write the answer',
      steps: [{ title: 'Sum', code: 'print(1)', stdout: '1', thought: 'First look', elapsedMs: 4200 }]
    })}x`).run;
    assert.equal(run.elapsedMs, 628_000, 'the total is kept with the reply');
    const view = createSandboxRunElement(document, run, { language: 'en' });
    assert.equal(view.querySelector(':scope > details > summary').textContent, 'Thought for 10m 28s');
    const rows = [...view.querySelectorAll('.sandbox-run-row')];
    assert.deepEqual(rows.map((row) => row.dataset.kind), ['thought', 'code', 'thought'], 'thinking, the run, thinking before the answer');
    assert.equal(rows[0].querySelector('.sandbox-run-thought-text').textContent, 'First look');
    assert.equal(rows[1].querySelector('.ledger-time').textContent, '4s');
    assert.equal(rows[2].querySelector('.sandbox-run-thought-text').textContent, 'Now write the answer');
    for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) {
      assert.match(sandboxText(language, 'processedIn', { t: '1m 5s' }), /1m 5s/, language);
    }
  } finally {
    cleanup();
  }
});

test('the pages a search found and what the model said before a run are kept, shown, and safe', async () => {
  const { document, cleanup } = createDom('<div id="root"></div>');
  try {
    const block = formatSandboxRunBlock({
      status: 'done',
      sources: [
        { title: 'MDN', url: 'https://developer.mozilla.org/docs' },
        { title: 'dup', url: 'https://developer.mozilla.org/docs' },
        { title: 'bad', url: 'javascript:alert(1)' },
        { title: 'plain', url: 'http://example.com/a b' }
      ],
      steps: [{ title: 'Sum', code: 'print(1)', stdout: '1', narration: 'Saved by an older version.', elapsedMs: 10 }]
    });
    const run = liftSandboxRunBlock(`${block}x`).run;
    assert.deepEqual(run.sources, [{ title: 'MDN', url: 'https://developer.mozilla.org/docs' }], 'web addresses only, once each');
    const view = createSandboxRunElement(document, run, { language: 'en' });
    const rows = [...view.querySelectorAll('.sandbox-run-row')];
    assert.equal(rows[0].dataset.kind, 'search');
    assert.equal(rows[0].querySelector('.ledger-label').textContent, 'Searched 1 sites');
    assert.equal(rows[0].querySelector('.ledger-mark .run-mark-site img').getAttribute('src'), '/api/site-icon?host=developer.mozilla.org', 'the saved row shows the first site\'s icon too');
    const chip = rows[0].querySelector('button.run-source-chip');
    assert.equal(chip.dataset.url, 'https://developer.mozilla.org/docs');
    assert.equal(chip.querySelector('.run-source-host').textContent, 'developer.mozilla.org');
    assert.equal(chip.getAttribute('href'), null, 'a chip is no link: the page asks first');
    assert.equal(view.querySelector('.sandbox-run-narration'), null, 'what an older version kept as narration is not drawn');
    assert.equal(run.steps[0].narration, undefined, 'and is not kept');
    // A reply that only searched (Standard mode) is the search row alone.
    const only = createSandboxRunElement(document, { status: 'done', steps: [], sources: run.sources }, { language: 'en' });
    assert.equal(only.querySelectorAll('.sandbox-run-row').length, 1);
    for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) {
      for (const key of ['sourcesSearched', 'citeSources', 'sourcesTab', 'timelineTab', 'sourcesPanelCount', 'closePanel', 'noSourcesInReply', 'panelToggle']) assert.notEqual(sandboxText(language, key), key, `${language} ${key}`);
    }
  } finally {
    cleanup();
  }
});

test('a tap on a source opens the page in a new tab at once, and only web addresses', async () => {
  const { openSourceUrl } = await import('../../src/shared/run-record/run-sources.js');
  const opened = [];
  const open = (...args) => opened.push(args);
  assert.equal(openSourceUrl('https://a.example/x', open), true);
  assert.deepEqual(opened, [['https://a.example/x', '_blank', 'noopener,noreferrer']]);
  assert.equal(openSourceUrl('javascript:alert(1)', open), false);
  assert.equal(openSourceUrl('', open), false);
  assert.equal(openSourceUrl(undefined, open), false);
  assert.equal(opened.length, 1);
  const sources = await import('../../src/shared/run-record/run-sources.js');
  assert.equal('openSourceChip' in sources, false, 'nothing asks first any more');
  assert.equal('createSourceTrust' in sources, false);
});

test('the wait says what is happening and what comes next', async () => {
  const model = scriptedModel([
    { calls: [call('c1', 'boom()')] },
    { calls: [call('c2', 'ok()')] },
    { text: 'Done.' }
  ]);
  const results = [
    { stdout: '', stderr: '', error: 'NameError', files: [], elapsedMs: 1 },
    { stdout: '', stderr: '', error: null, files: [{ name: 'a.csv', size: 3 }], elapsedMs: 1 }
  ];
  const { sandbox } = fakeSandbox(results);
  const statuses = [];
  await runSandboxReply({
    streamApiCall: model.streamApiCall,
    requestParts: [],
    requestOptions: { modelInfo: { name: 'Gemini' } },
    getSandbox: () => sandbox,
    language: 'en',
    onStatus: (status) => statuses.push(status)
  });
  assert.equal(statuses[0], 'Thinking…', 'shown at once, before the first answer');
  assert.ok(statuses.includes('The code failed; fixing it…'));
  assert.ok(statuses.includes('1 file(s) made; continuing…'));
  assert.equal(statuses.at(-1), 'Preparing the files…');
});

test('the reply reports each stretch of work as an event for the step list', async () => {
  const model = scriptedModel([{ calls: [call('c1', 'print(1)', 'One')] }, { text: 'Done.' }]);
  const { sandbox } = fakeSandbox([{ stdout: '1\n', stderr: '', error: null, files: [{ name: 'a.csv', size: 3 }], elapsedMs: 12 }]);
  const events = [];
  await runSandboxReply({
    streamApiCall: model.streamApiCall,
    requestParts: [],
    requestOptions: { modelInfo: { name: 'Gemini' } },
    getSandbox: () => sandbox,
    language: 'en',
    onEvent: (event) => events.push(event)
  });
  assert.deepEqual(events.map((event) => event.type), ['round', 'step', 'prepare', 'step-end', 'round', 'answering', 'answered', 'finishing']);
  assert.equal(events[0].label, 'Thinking…');
  assert.equal(events[0].doneLabel, 'Finished thinking');
  assert.deepEqual([events[1].n, events[1].title, events[1].code], [1, 'One', 'print(1)']);
  assert.deepEqual([events[3].ok, events[3].files.length, events[3].elapsedMs], [true, 1, 12]);
  assert.equal(events[4].label, '1 file(s) made; continuing…');
});

test('words before a call are told with `more` (the work may go on), and the end of the answer is told once the last round is over', async () => {
  const model = scriptedModel([{ chunks: ['先看資料。'], text: '先看資料。', calls: [call('c1', 'print(1)', 'One')] }, { text: '完成。' }]);
  const { sandbox } = fakeSandbox([{ stdout: '1\n', stderr: '', error: null, files: [], elapsedMs: 1 }]);
  const events = [];
  await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [], getSandbox: () => sandbox, onEvent: (event) => events.push(event) });
  const marks = events.filter((event) => event.type === 'answering' || event.type === 'answered').map((event) => `${event.type}${event.more ? '+' : ''}`);
  assert.deepEqual(marks, ['answering+', 'answering+', 'answered'], 'the first words are not the end; only the last round says it is over');
  // A round that can call nothing (the run limit, Python lost) is the answer from its first word.
  const noTool = scriptedModel([{ calls: [call('c1', 'print(1)')] }, { text: '好。' }]);
  const plain = [];
  await runSandboxReply({ streamApiCall: noTool.streamApiCall, requestParts: [], getSandbox: () => ({ prepare: async () => { throw new Error('offline'); }, clear: async () => {}, run: async () => ({}) }), onEvent: (event) => plain.push(event) });
  assert.equal(plain.filter((event) => event.type === 'answering').every((event) => event.more === false), true);
  assert.equal(plain.some((event) => event.type === 'answered'), false, 'nothing to end: the first words already said it');
});

test('the model\'s thinking is kept with the run it led to, and the last round\'s with the run', async () => {
  let turn = 0;
  const streamApiCall = async (parts, onChunk, signal, forced, options) => {
    turn += 1;
    options.onReasoning('思考');
    options.onReasoning(turn === 1 ? '第一輪' : '最後一輪');
    if (turn === 1) {
      options.onResponseComplete({ text: '', toolCalls: [call('c1', 'print(1)', 'One')], parts: [], reasoningDetails: [] });
      return '';
    }
    onChunk('完成');
    options.onResponseComplete({ text: '完成', toolCalls: [], parts: [], reasoningDetails: [] });
    return '完成';
  };
  const { sandbox } = fakeSandbox([{ stdout: '1\n', stderr: '', error: null, files: [], elapsedMs: 1 }]);
  const events = [];
  const result = await runSandboxReply({ streamApiCall, requestParts: [], getSandbox: () => sandbox, onEvent: (event) => events.push(event) });
  assert.equal(result.run.steps[0].thought, '思考第一輪', 'the thinking before the run belongs to the run');
  assert.equal(result.run.thought, '思考最後一輪', 'the thinking before the answer belongs to the reply');
  assert.deepEqual(events.filter((event) => event.type === 'thinking').map((event) => event.text), ['思考', '第一輪', '思考', '最後一輪']);
  assert.equal(events.filter((event) => event.type === 'answering').length, 1, 'told once, when the answer begins');
  assert.ok(events.findIndex((event) => event.type === 'answering') > events.findLastIndex((event) => event.type === 'thinking'), 'after the thinking');
  assert.ok(result.run.thoughtMs >= 1, 'how long it thought is kept, so the saved line can say it');
  const kept = formatSandboxRunBlock(result.run);
  const lifted = liftSandboxRunBlock(kept + '完成').run;
  assert.equal(lifted.steps[0].thought, '思考第一輪', 'saved with the message');
  assert.equal(lifted.thought, '思考最後一輪');
  const { window, cleanup } = createDom('');
  try {
    const view = createSandboxRunElement(window.document, lifted, { language: 'zh-TW' });
    const thoughts = [...view.querySelectorAll('.sandbox-run-thought-text')].map((node) => node.textContent);
    assert.deepEqual(thoughts, ['思考第一輪', '思考最後一輪'], 'and shown after a reload');
  } finally {
    cleanup();
  }
  assert.doesNotMatch(summarizeSandboxRunText(kept + '完成'), /思考/, 'the model never reads it back');
});

test('stopping while the model thinks keeps what it had thought, marked as interrupted', async () => {
  const controller = new AbortController();
  const streamApiCall = async (parts, onChunk, signal, forced, options) => {
    options.onReasoning('想到一半', 'raw');
    controller.abort();
    options.onResponseComplete({ text: '', toolCalls: [], parts: [], reasoningDetails: [] });
    return '';
  };
  const result = await runSandboxReply({ streamApiCall, requestParts: [], signal: controller.signal, getSandbox: () => fakeSandbox([]).sandbox });
  assert.equal(result.run.thought, '想到一半');
  assert.equal(result.run.thoughtInterrupted, true);
  assert.equal(result.run.status, 'stopped');
  assert.equal(liftSandboxRunBlock(formatSandboxRunBlock(result.run)).run.thoughtInterrupted, true, 'saved with the message');
});

test('stopping while the model thinks keeps the thought also when the stream ends with an abort error', async () => {
  const controller = new AbortController();
  const streamApiCall = async (parts, onChunk, signal, forced, options) => {
    options.onReasoning('想到一半', 'raw');
    controller.abort();
    throw new DOMException('Aborted', 'AbortError');
  };
  const result = await runSandboxReply({ streamApiCall, requestParts: [], signal: controller.signal, getSandbox: () => fakeSandbox([]).sandbox });
  assert.equal(result.run.thought, '想到一半');
  assert.equal(result.run.thoughtInterrupted, true);
});

test('the pages that were read and the pages that were searched for are one row in the saved reply', async () => {
  const { document, cleanup } = createDom('<div id="root"></div>');
  try {
    const run = liftSandboxRunBlock(`${formatSandboxRunBlock({
      status: 'done',
      sources: [
        { title: 'Linked', url: 'https://linked.example/a', read: true },
        { title: 'Found', url: 'https://found.example/1' },
        { title: 'bad', url: 'javascript:alert(1)', read: true }
      ],
      steps: []
    })}x`).run;
    assert.deepEqual(run.sources, [
      { title: 'Linked', url: 'https://linked.example/a', read: true },
      { title: 'Found', url: 'https://found.example/1' }
    ]);
    const view = createSandboxRunElement(document, run, { language: 'en' });
    assert.deepEqual([...view.querySelectorAll('.ledger-label')].map((node) => node.textContent), ['Searched 2 sites']);
    for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) {
      assert.match(sandboxText(language, 'sourcesRead', { n: 3 }), /3/, language);
    }
  } finally {
    cleanup();
  }
});


test('when the model goes quiet after thinking, the line says it is writing the code, and goes back if the thinking goes on', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const streamApiCall = async (parts, onChunk, signal, forced, options) => {
    options.onReasoning('Let me think. ', 'raw');
    t.mock.timers.tick(500);
    assert.equal(events.some((event) => event.type === 'writing'), false, 'a short pause is not worth saying');
    t.mock.timers.tick(200);
    assert.equal(events.filter((event) => event.type === 'writing').at(-1)?.label, 'Writing the code…');
    options.onReasoning('Still thinking. ', 'raw');
    assert.equal(events.filter((event) => event.type === 'writing').at(-1)?.label, 'Thinking…', 'it was only a pause in the thinking');
    t.mock.timers.tick(700);
    assert.equal(events.filter((event) => event.type === 'writing').at(-1)?.label, 'Writing the code…');
    options.onResponseComplete({ text: 'Done.', toolCalls: [], parts: [], reasoningDetails: [] });
    return 'Done.';
  };
  await runSandboxReply({ streamApiCall, requestParts: [], getSandbox: () => fakeSandbox([]).sandbox, language: 'en', onEvent: (event) => events.push(event) });
  const before = events.length;
  t.mock.timers.tick(10_000);
  assert.equal(events.length, before, 'nothing is said after the round is over');
});

test('words written before a call, and then quiet while the call is written: the line says it is writing it after a moment, not seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const events = [];
  const streamApiCall = async (parts, onChunk, signal, forced, options) => {
    onChunk('先看資料。');
    t.mock.timers.tick(400);
    assert.equal(events.some((event) => event.type === 'writing'), false);
    t.mock.timers.tick(300);
    assert.equal(events.filter((event) => event.type === 'writing').at(-1)?.label, 'Writing the code…');
    options.onResponseComplete({ text: '先看資料。', toolCalls: [], parts: [], reasoningDetails: [] });
    return '先看資料。';
  };
  await runSandboxReply({ streamApiCall, requestParts: [], getSandbox: () => fakeSandbox([]).sandbox, language: 'en', onEvent: (event) => events.push(event) });
});

test('code that starts to arrive says the line is writing it at once, in every language', async () => {
  for (const language of SANDBOX_TEXT_LANGUAGES) {
    const events = [];
    const streamApiCall = async (parts, onChunk, signal, forced, options) => {
      options.onToolArguments({ name: 'run_python', arguments: '{"code":"pri' });
      options.onToolArguments({ name: 'run_python', arguments: '{"code":"print(1)' });
      options.onResponseComplete({ text: 'Done.', toolCalls: [], parts: [], reasoningDetails: [] });
      return 'Done.';
    };
    await runSandboxReply({ streamApiCall, requestParts: [], getSandbox: () => fakeSandbox([]).sandbox, language, onEvent: (event) => events.push(event) });
    const writing = events.filter((event) => event.type === 'writing');
    assert.equal(writing.length, 1, 'said once');
    assert.equal(writing[0].label, sandboxText(language, 'sandboxWriting'));
    assert.ok(sandboxText(language, 'sandboxNextStep'));
  }
});

test('a reply that searched the web but ran no Python has the one line with how long it took, opening to the pages and the thinking', () => {
  const { document, cleanup } = createDom('<div id="root"></div>');
  try {
    const base = { v: 1, status: 'done', steps: [], sources: [{ title: 'A', url: 'https://a.example/' }], thought: 'Let me think.', thoughtKind: 'raw', thoughtMs: 4000 };
    const timed = createSandboxRunElement(document, { ...base, elapsedMs: 83_000 }, { language: 'en' });
    assert.equal(timed.querySelector('summary.sandbox-run-summary').textContent, `${sandboxText('en', 'workedFor', { t: '1m 23s' })} · ${sandboxText('en', 'sourcesSearched', { n: 1 })}`);
    const here = createSandboxRunElement(document, { ...base, elapsedMs: 83_000, madeHere: true }, { language: 'zh-TW' });
    assert.match(here.querySelector('summary.sandbox-run-summary').textContent, / · 在這個裝置上產生$/, 'made on this device, said on the same line');
    const onlyHere = createSandboxRunElement(document, { v: 1, status: 'done', steps: [], madeHere: true }, { language: 'en' });
    assert.equal(onlyHere.querySelector('.sandbox-made-here').textContent, 'Made on this device', 'a reply with nothing else to show says it alone');
    assert.equal(timed.querySelectorAll('.sandbox-run-steps .ledger-row').length, 2, 'the pages and the thinking are inside it');
    assert.match(timed.querySelector('.sandbox-run-steps').textContent, /Let me think\./);

    // A reply saved before the time was kept looks as it did.
    const old = createSandboxRunElement(document, base, { language: 'en' });
    assert.equal(old.querySelector('summary.sandbox-run-summary')?.textContent.includes('Processed'), false);
    assert.ok(old.querySelector('.ledger-row'), 'the pages row is there, loose');

    // Thinking alone keeps its own line.
    const thinkingOnly = createSandboxRunElement(document, { ...base, sources: [], elapsedMs: 5000 }, { language: 'en' });
    assert.match(thinkingOnly.querySelector('summary').textContent, /4/);
  } finally {
    cleanup();
  }
});

test('the model may load a skill next to Python: the tool is offered with the list, the call is answered with the skill\'s text, and a row says so', async () => {
  const { createSkillLoader } = await import('../../src/data/skill-tool.js');
  const model = scriptedModel([
    { calls: [{ id: 's1', name: 'load_skill', arguments: '{"name":"write-up"}', args: { name: 'write-up' } }] },
    { text: 'Written with the skill.' }
  ]);
  const { sandbox, runs } = fakeSandbox([]);
  const events = [];
  const loader = createSkillLoader({ available: [{ name: 'write-up', description: 'Use for polishing writing.' }], lookup: async (name) => ({ name, body: 'Keep the meaning.' }) });
  const result = await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [{ text: 'polish this' }], getSandbox: () => sandbox, language: 'en', skills: loader, onEvent: (event) => events.push(event) });
  assert.equal(result.text, 'Written with the skill.');
  assert.deepEqual(runs, [], 'no Python was needed');
  assert.ok(model.requests[0].tools.some((tool) => tool.name === 'load_skill'), 'the tool is offered next to Python');
  assert.match(model.requests[0].additionalSystemInstruction, /- write-up: Use for polishing writing\./);
  assert.ok(events.some((event) => event.type === 'skill' && event.label === 'Loading skill: write-up'));
  const turn = model.requests[1].toolTurns[0];
  assert.equal(turn.results[0].name, 'load_skill');
  assert.match(turn.results[0].content, /<skill name="write-up">\nKeep the meaning\.\n<\/skill>/);
  assert.deepEqual(result.run.tools, [{ kind: 'skill', name: 'write-up' }], 'a skill alone makes a record with its row, so that the saved reply still shows it');
  assert.equal(result.run.steps.length, 0);

  // with no skills the tool is not there
  const plain = scriptedModel([{ text: 'Plain.' }]);
  await runSandboxReply({ streamApiCall: plain.streamApiCall, requestParts: [{ text: 'x' }], getSandbox: () => fakeSandbox([]).sandbox });
  assert.equal(plain.requests[0].tools.some((tool) => tool.name === 'load_skill'), false);
});

test('the model may read a file of a skill next to Python: the tool comes once the skill is loaded, the file is answered, and the rows say so', async () => {
  const { createSkillLoader } = await import('../../src/data/skill-tool.js');
  const model = scriptedModel([
    { calls: [{ id: 's1', name: 'load_skill', arguments: '{"name":"sales-report"}', args: { name: 'sales-report' } }] },
    { calls: [{ id: 's2', name: 'read_skill_file', arguments: '{"skill":"sales-report","path":"references/format.md"}', args: { skill: 'sales-report', path: 'references/format.md' } }] },
    { text: 'Done in bullets.' }
  ]);
  const { sandbox, runs } = fakeSandbox([]);
  const events = [];
  const files = [{ path: 'references/format.md', size: 22, kind: 'text' }, { path: 'scripts/summary.py', size: 9, kind: 'script' }];
  const loader = createSkillLoader({
    available: [{ name: 'sales-report', description: 'Builds the sales report.', files: true }],
    lookup: async (name) => ({ name, body: 'Read the format.', files }),
    readFile: async () => ({ ok: true, text: 'Use bullets.', cut: false }),
    canRun: true
  });
  const result = await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [{ text: 'report' }], getSandbox: () => sandbox, language: 'en', skills: loader, onEvent: (event) => events.push(event) });
  assert.equal(result.text, 'Done in bullets.');
  assert.deepEqual(runs, []);
  const names = (request) => request.tools.map((tool) => tool.name).filter((name) => name.endsWith('skill') || name.endsWith('skill_file'));
  assert.deepEqual(names(model.requests[0]), ['load_skill']);
  assert.deepEqual(names(model.requests[1]), ['load_skill', 'read_skill_file']);
  assert.deepEqual(events.filter((event) => event.type === 'skill').map((event) => event.label), ['Loading skill: sales-report', 'Reading skill file: references/format.md']);
  assert.match(model.requests[1].toolTurns[0].results[0].content, /The scripts are in the sandbox, read only, in \/skills\/sales-report\//);
  assert.match(model.requests[2].toolTurns[1].results[0].content, /<skill-file skill="sales-report" path="references\/format.md">\nUse bullets\.\n<\/skill-file>/);
});

test('what the model said in its last round is kept apart from the whole text, and each round records how it ended', async () => {
  const model = scriptedModel([
    { text: '我會先檢查簡報。', finish: 'tool_use', calls: [call('c1', 'print(1)', '檢查')] },
    { text: '已修正並輸出。', finish: 'end_turn' }
  ]);
  const { sandbox } = fakeSandbox([{ stdout: { text: '1\n', dropped: 0 }, stderr: { text: '', dropped: 0 }, error: null, files: [], elapsedMs: 1 }]);
  const result = await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [{ text: 'q' }], getSandbox: () => sandbox });
  assert.equal('narration' in result, false);
  assert.equal(result.answer, '已修正並輸出。');
  assert.equal(result.text, '我會先檢查簡報。\n\n已修正並輸出。', 'the whole text holds what was said before the run too');
  assert.deepEqual(result.rounds, [
    { finish: 'tool_use', calls: 1, chars: 8 },
    { finish: 'end_turn', calls: 0, chars: 9 }
  ]);
});

test('a reply cut short by the output limit before it wrote anything is said, in the language of the page, instead of ending with no answer', async () => {
  for (const [language, pattern] of [['en', /output limit[\s\S]*lower thinking depth/], ['zh-TW', /輸出額度[\s\S]*思考程度/], ['fr', /limite de sortie/], ['ru', /лимит вывода/], ['es', /límite de salida/]]) {
    const model = scriptedModel([{ text: '', finish: 'max_tokens' }]);
    await assert.rejects(
      runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [{ text: 'q' }], getSandbox: () => fakeSandbox([]).sandbox, language }),
      (error) => pattern.test(error.message),
      language
    );
  }
  // The chat form says `length`: the same.
  await assert.rejects(runSandboxReply({ streamApiCall: scriptedModel([{ text: '', finish: 'length' }]).streamApiCall, requestParts: [{ text: 'q' }], getSandbox: () => fakeSandbox([]).sandbox, language: 'en' }), /output limit/);
});

test('a reply that wrote something, or did its work, before the output limit ended it is kept as it is, with the record of how its rounds ended', async () => {
  const wrote = await runSandboxReply({ streamApiCall: scriptedModel([{ text: 'Half of an ans', finish: 'max_tokens' }]).streamApiCall, requestParts: [{ text: 'q' }], getSandbox: () => fakeSandbox([]).sandbox });
  assert.equal(wrote.text, 'Half of an ans');
  assert.deepEqual(wrote.rounds, [{ finish: 'max_tokens', calls: 0, chars: 14 }]);
  const worked = scriptedModel([{ calls: [call('c1', 'print(1)', 'Look')] }, { text: '', finish: 'max_tokens' }]);
  const result = await runSandboxReply({ streamApiCall: worked.streamApiCall, requestParts: [{ text: 'q' }], getSandbox: () => fakeSandbox([{ stdout: { text: '1\n', dropped: 0 }, stderr: { text: '', dropped: 0 }, error: null, files: [], elapsedMs: 1 }]).sandbox });
  assert.equal(result.run.steps.length, 1, 'the work is kept');
  assert.equal(result.rounds.at(-1).finish, 'max_tokens');
});

test('a reply may run Python 100 times, with or without a CLI tool, and says so', () => {
  assert.equal(MAX_RUNS_PER_REPLY, 100);
  assert.equal(MAX_RUNS_WITH_CLI, 100);
  assert.match(getSandboxGuidance({ host: 'server' }), /at most 100 times per reply/);
});

const toolNote = (model, request, turn = 0) => JSON.parse(model.requests[request].toolTurns[turn].results[0].content);

test('when Python keeps crashing and no file was made, the model is told a file block is the way left', async () => {
  const crash = { stdout: '', stderr: '', error: 'crashed', crashed: true, files: [], elapsedMs: 1 };
  const model = scriptedModel([{ calls: [call('c1', 'x = 1')] }, { calls: [call('c2', 'x = 2')] }, { text: 'Here is the file as a block.' }]);
  const { sandbox } = fakeSandbox([crash, crash]);
  const result = await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [], getSandbox: () => sandbox });
  assert.equal(result.run.fallback, 'sandbox-crashed');
  assert.match(toolNote(model, 2, 1).note, /keeps crashing[\s\S]*write it as a ````file block/);
});

test('a call of run_python after Python was given up (the model still has a search) is told Python can no longer be used, and not that a limit was reached', async () => {
  const crash = { stdout: '', stderr: '', error: 'crashed', crashed: true, files: [], elapsedMs: 1 };
  const model = scriptedModel([{ calls: [call('c1', 'x = 1')] }, { calls: [call('c2', 'x = 2')] }, { calls: [call('c3', 'x = 3')] }, { text: 'Here is the file as a block.' }]);
  const { sandbox } = fakeSandbox([crash, crash]);
  await runSandboxReply({
    streamApiCall: model.streamApiCall,
    requestParts: [],
    getSandbox: () => sandbox,
    research: { searchWeb: async () => ({ results: [] }), openPage: async () => ({ text: '' }), onSources: () => {} }
  });
  const late = toolNote(model, 3, 2);
  assert.match(late.error, /Python can no longer be used in this reply[\s\S]*````file block/);
  assert.doesNotMatch(late.error, /limit of/);
});

test('when Python crashed after it made a file, the model is not sent to a file block', async () => {
  const made = { stdout: '', stderr: '', error: null, files: [{ name: 'a.pptx', size: 10, data: new Uint8Array(1) }], elapsedMs: 1 };
  const crash = { stdout: '', stderr: '', error: 'crashed', crashed: true, files: [], elapsedMs: 1 };
  const model = scriptedModel([{ calls: [call('c1', 'x = 1')] }, { calls: [call('c2', 'x = 2')] }, { calls: [call('c3', 'x = 3')] }, { text: 'Done.' }]);
  const { sandbox } = fakeSandbox([made, crash, crash]);
  await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [], getSandbox: () => sandbox });
  assert.doesNotMatch(toolNote(model, 3, 2).note || '', /file block/);
});

test('a reply whose code made no file does not say that files are being prepared', async () => {
  const model = scriptedModel([{ calls: [call('c1', 'print(1)', 'One')] }, { text: 'Done.' }]);
  const { sandbox } = fakeSandbox([{ stdout: '1\n', stderr: '', error: null, files: [], elapsedMs: 12 }]);
  const events = [];
  const statuses = [];
  await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [], getSandbox: () => sandbox, language: 'en', onEvent: (event) => events.push(event.type), onStatus: (status) => statuses.push(status) });
  assert.equal(events.includes('finishing'), false);
  assert.equal(statuses.includes('Preparing the files…'), false);
});

test('a call the browser holds back is answered with its words and not done; the rest of the round is', async () => {
  const model = scriptedModel([{ calls: [call('c1', 'import requests', 'Fetch'), call('c2', 'print(2)', 'Two')] }, { text: 'Done.' }]);
  const { sandbox, runs } = fakeSandbox([{ stdout: '2\n', stderr: '', error: null, files: [], elapsedMs: 1 }]);
  const skills = { list: [], tools: [], handles: () => false, noteFor: () => null, heldBack: (calls) => new Map([[calls[0], 'use the browser']]) };
  await runSandboxReply({ streamApiCall: model.streamApiCall, requestParts: [], getSandbox: () => sandbox, language: 'en', skills });
  assert.equal(runs.length, 1);
  assert.deepEqual(model.requests[1].toolTurns[0].results.map((result) => result.id), ['c1', 'c2']);
  assert.equal(model.requests[1].toolTurns[0].results[0].content, 'use the browser');
});
