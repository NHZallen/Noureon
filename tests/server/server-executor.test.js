import assert from 'node:assert/strict';
import test from 'node:test';

import { executeReply, ReplyError, scrubMessage } from '../../server/executor.js';
import { liftSandboxRunBlock } from '../../src/shared/run-record/sandbox-run-block.js';

const KEY = 'sk-provider-secret-value';
const sse = (...objects) => `${objects.map((object) => `data: ${JSON.stringify(object)}\n\n`).join('')}data: [DONE]\n\n`;
const streamResponse = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/event-stream' } });
const content = (text) => ({ choices: [{ delta: { content: text } }] });
const toolCall = (id, name, args) => ({ choices: [{ delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }] });

const modelInfo = { id: 'openrouter-test', apiId: 'test/model', name: 'Test model', provider: 'openrouter' };
const specFor = (overrides = {}) => ({
  protocol: 4,
  clientVersion: '17.4.0',
  conversationId: '123e4567-e89b-12d3-a456-426614174000',
  assistantMessageId: '223e4567-e89b-12d3-a456-426614174001',
  sequence: 3,
  model: { provider: 'openrouter', id: 'test/model', info: modelInfo },
  request: {
    history: [{ role: 'user', parts: [{ text: 'Earlier question' }] }, { role: 'model', parts: [{ text: 'Earlier answer' }] }],
    currentMessage: { parts: [{ text: 'What is the weather?' }] },
    systemInstruction: 'You are the assistant the browser prepared.',
    language: 'en'
  },
  tools: { webSearch: 'off', searchProvider: 'tavily', advanced: false },
  ...overrides
});
const secrets = { providerKey: KEY, searchKey: 'tavily-secret-value' };

test('a plain reply is the browser\'s request, run on the server, and saved as the browser would save it', async () => {
  const requests = [];
  const updates = [];
  const result = await executeReply({
    spec: specFor(),
    secrets,
    onUpdate: (parts) => updates.push(parts[0].text),
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), options });
      return streamResponse(sse(content('Hello'), content(' there')));
    }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(result.parts, [{ text: 'Hello there' }], 'nothing but the answer when no page was met');
  assert.deepEqual(updates, ['Hello', 'Hello there'], 'the message as it grows');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(requests[0].options.headers.Authorization, `Bearer ${KEY}`);
  const body = JSON.parse(requests[0].options.body);
  assert.equal(body.model, 'test/model');
  assert.match(JSON.stringify(body.messages), /You are the assistant the browser prepared\./, 'the system instruction is the browser\'s, as given');
  assert.match(JSON.stringify(body.messages), /Earlier answer/);
  assert.match(JSON.stringify(body.messages), /What is the weather\?/);
});

test('a model that searches by itself: its calls are answered, pages are numbered, and the saved message carries the record', async () => {
  const requests = [];
  const checkpoints = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false } }),
    secrets,
    onCheckpoint: async (checkpoint) => { checkpoints.push(checkpoint); },
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), options });
      if (String(url) === 'https://api.tavily.com/search') {
        return new Response(JSON.stringify({ results: [{ title: 'Weather today', url: 'https://weather.example/today', content: 'Sunny, 24 degrees.' }] }), { status: 200 });
      }
      round += 1;
      return streamResponse(round === 1
        ? sse(toolCall('call_1', 'web_search', { query: 'weather today', note: 'Checking the weather.' }))
        : sse(content('It is sunny [1].')));
    }
  });
  assert.equal(result.status, 'done');
  assert.equal(result.toolCalls, 1);
  const { run, text } = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(text, 'It is sunny [1].');
  assert.equal(run.status, 'done');
  assert.equal(run.sources.length, 1);
  assert.deepEqual({ n: run.sources[0].n, url: run.sources[0].url }, { n: 1, url: 'https://weather.example/today' });
  const search = requests.find((request) => request.url === 'https://api.tavily.com/search');
  assert.equal(search.options.headers.Authorization, 'Bearer tavily-secret-value', 'the search key goes to the search service');
  assert.equal(requests.filter((request) => request.url.includes('openrouter')).every((request) => request.options.headers.Authorization === `Bearer ${KEY}`), true);
  assert.equal(checkpoints.length, 1, 'one checkpoint after the one round of calls');
  assert.equal(checkpoints[0].toolTurns.length, 1);
  assert.equal(checkpoints[0].research.used, 1);
  assert.equal(checkpoints[0].sources[0].n, 1);
  assert.equal(JSON.stringify(checkpoints).includes(KEY), false, 'a checkpoint never holds a key');
});

test('a model that searches by itself shows its search and the pages it opened to the pages watching, as the steps of the list', async () => {
  const live = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false } }),
    secrets,
    onLive: (event) => live.push(event),
    fetchImpl: async (url) => {
      if (String(url) === 'https://api.tavily.com/search') return new Response(JSON.stringify({ results: [{ title: 'Weather today', url: 'https://weather.example/today', content: 'Sunny, 24 degrees.' }] }), { status: 200 });
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'web_search', { query: 'weather today' })) : sse(content('It is sunny [1].')));
    }
  });
  const steps = live.filter((event) => event.ev).map((event) => event.ev);
  const search = steps.find((step) => step.type === 'searching' && step.kind === 'search');
  assert.ok(search, 'the search is a step of the list while it happens');
  assert.match(search.label, /weather today/);
  assert.ok(Number.isFinite(search.t), 'it says when it happened, so every page draws the same times');
  assert.ok(steps.some((step) => step.type === 'sources' && step.sources.length === 1), 'and so are the pages it found');
  const { run } = liftSandboxRunBlock(result.parts[0].text);
  assert.deepEqual(run.web, [{ kind: 'search', target: 'weather today', ns: [1] }], 'the saved reply keeps the search as a row of its own, with the page it gave back');
});

test('a reply taken up after a restart carries on from its checkpoint, with the pages numbered as before', async () => {
  let checkpoint = null;
  let round = 0;
  const first = async (url) => {
    if (String(url) === 'https://api.tavily.com/search') return new Response(JSON.stringify({ results: [{ title: 'Weather today', url: 'https://weather.example/today', content: 'Sunny.' }] }), { status: 200 });
    round += 1;
    if (round === 1) return streamResponse(sse(toolCall('call_1', 'web_search', { query: 'weather today' })));
    throw new Error('the server went down here');
  };
  await assert.rejects(() => executeReply({ spec: specFor({ tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false } }), secrets, onCheckpoint: async (value) => { checkpoint = value; }, fetchImpl: first }), ReplyError);
  assert.ok(checkpoint, 'the checkpoint of the finished round was kept');

  // A new process: it starts from the checkpoint and does not search again.
  const requests = [];
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false } }),
    secrets,
    resume: checkpoint,
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), body: options.body });
      return streamResponse(sse(content('It is sunny [1].')));
    }
  });
  assert.equal(requests.length, 1, 'only the model is asked, the search is not made again');
  assert.match(requests[0].body, /weather today/, 'what the first round found is sent to the model');
  assert.match(requests[0].body, /\[1\]/, 'with the number it had');
  const { run, text } = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(text, 'It is sunny [1].');
  assert.equal(run.sources[0].url, 'https://weather.example/today');
});

test('the provider\'s own search: where the answer cites its pages is marked once it is whole', async () => {
  const geminiInfo = { id: 'gemini-test', apiId: 'gemini-test', name: 'Gemini test', provider: 'gemini' };
  const chunk = (text, extra = {}) => `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] }, ...extra }] })}\r\n\r\n`;
  const grounding = { groundingChunks: [{ web: { uri: 'https://one.example/a', title: 'one.example' } }], groundingSupports: [{ segment: { text: 'It is mild today.' }, groundingChunkIndices: [0] }] };
  const requests = [];
  const result = await executeReply({
    spec: specFor({ model: { provider: 'gemini', id: 'gemini-test', info: geminiInfo }, tools: { webSearch: 'grounding', searchProvider: 'tavily', advanced: false } }),
    secrets,
    fetchImpl: async (url, options) => {
      requests.push({ url: String(url), body: JSON.parse(options.body) });
      return streamResponse(chunk('It is mild today.') + chunk(' Bring a jacket.', { finishReason: 'STOP', groundingMetadata: grounding }));
    }
  });
  assert.match(requests[0].url, /generativelanguage\.googleapis\.com.*streamGenerateContent/);
  assert.equal(JSON.stringify(requests[0].body.tools).includes('google_search') || JSON.stringify(requests[0].body.tools).includes('googleSearch'), true, 'the provider\'s search is asked for');
  const { run, text } = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(text, 'It is mild today.[1] Bring a jacket.');
  assert.equal(run.sources[0].url, 'https://one.example/a');
});

test('a failed reply says why without any key in it', async () => {
  await assert.rejects(
    () => executeReply({ spec: specFor(), secrets, fetchImpl: async () => new Response(JSON.stringify({ error: { message: `Invalid key ${KEY} for this model` } }), { status: 401 }) }),
    (error) => {
      assert.equal(error.code, 'provider_error');
      assert.match(error.message, /Invalid key/);
      assert.doesNotMatch(error.message, new RegExp(KEY));
      return true;
    }
  );
  assert.equal(scrubMessage(`bad ${KEY} and tavily-secret-value`, secrets), 'bad [hidden] and [hidden]');
  assert.equal(scrubMessage('x'.repeat(500), secrets).length, 300);
  await assert.rejects(() => executeReply({ spec: specFor(), secrets, fetchImpl: async () => streamResponse(sse()) }), /no answer/);
});

test('a stop keeps what was written', async () => {
  const controller = new AbortController();
  controller.abort('stopped');
  const stopped = await executeReply({ spec: specFor(), secrets, signal: controller.signal, fetchImpl: async () => { throw new DOMException('Aborted', 'AbortError'); } });
  assert.equal(stopped.status, 'stopped');
  assert.deepEqual(stopped.parts, [{ text: '' }]);
});

test('every small piece is given to those watching live as it comes: the start, the answer, the thinking, the pages found', async () => {
  const events = [];
  await executeReply({
    spec: specFor(),
    secrets,
    onLive: (event) => events.push(event),
    fetchImpl: async () => streamResponse(sse({ choices: [{ delta: { reasoning: 'Let me think' } }] }, content('Hel'), content('lo')))
  });
  const { elapsedMs, ...start } = events[0].r;
  assert.ok(elapsedMs >= 0 && elapsedMs < 1000, 'the clock starts at the start (a slow machine may already read a millisecond)');
  assert.deepEqual(start, { answer: '', thought: { text: '', kind: 'model', ms: 0, ended: false }, sources: [] }, 'what there is at the start');
  assert.deepEqual(events.filter((event) => event.a !== undefined).map((event) => event.a), ['Hel', 'lo']);
  assert.ok(events.some((event) => typeof event.th === 'string' && event.th.includes('think')), 'the thinking too');
  const resumed = [];
  await executeReply({
    spec: specFor(),
    secrets,
    resume: { toolTurns: [], text: 'Half an ans', research: null, sources: [{ url: 'https://a.example', title: 'A', n: 1 }] },
    onLive: (event) => resumed.push(event),
    fetchImpl: async () => streamResponse(sse(content('wer')))
  });
  assert.equal(resumed[0].r.answer, 'Half an ans', 'a reply taken up again starts from what it had');
  assert.equal(resumed[0].r.sources.length, 1);

  // Its clocks are the clock's: taken up a minute after it began, it says a minute, and tells the thinking of before again with its time, whatever the last round had counted.
  const later = [];
  await executeReply({
    spec: specFor(),
    secrets,
    now: () => 100_000,
    resume: { toolTurns: [], text: '', research: null, thought: { kind: 'model', stretches: [{ text: 'hm', ms: 10_000 }] }, since: 40_000, elapsedMs: 3 },
    onLive: (event) => later.push(event),
    fetchImpl: async () => streamResponse(sse(content('ok')))
  });
  assert.equal(later[0].r.elapsedMs, 60_000);
  assert.deepEqual(later.slice(1, 3).map((event) => event.th ?? [event.ev.type, event.ev.ms]), ['hm', ['thought-end', 10_000]]);
  // (With no note of a round, when it began is told by the run.)
  const bare = [];
  await executeReply({ spec: specFor(), secrets, now: () => 100_000, since: 70_000, onLive: (event) => bare.push(event), fetchImpl: async () => streamResponse(sse(content('ok'))) });
  assert.equal(bare[0].r.elapsedMs, 30_000);
});

test('the times pages show come from the server: the reply\'s own clock, and how long it thought, said once when the answer starts', async () => {
  let clock = 1000;
  const events = [];
  await executeReply({
    spec: specFor(),
    secrets,
    now: () => clock,
    onLive: (event) => events.push(event),
    fetchImpl: async () => {
      const encoder = new TextEncoder();
      return new Response(new ReadableStream({
        async start(controller) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'a' } }] })}\n\n`));
          await new Promise((resolve) => setTimeout(resolve, 5));
          clock += 4000;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'b' } }] })}\n\n`));
          await new Promise((resolve) => setTimeout(resolve, 5));
          clock += 2000;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(content('Hi'))}\n\ndata: [DONE]\n\n`));
          controller.close();
        }
      }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
  });
  const ended = events.filter((event) => typeof event.te === 'number');
  assert.equal(ended.length, 1, 'said once');
  assert.equal(ended[0].te, 6000, 'from the first thought to the first words of the answer');
  assert.ok(events.indexOf(ended[0]) < events.findIndex((event) => event.a === 'Hi'), 'before the answer');
});

test('the time before the first word is told in marks: when the model was asked, its first thought and its first words, in that order', async () => {
  const marks = [];
  const times = [];
  await executeReply({
    spec: specFor(),
    secrets,
    onMark: (label, ms) => marks.push([label, ms]),
    onRoundTime: (time) => times.push(time),
    fetchImpl: async () => streamResponse(sse({ choices: [{ delta: { reasoning: 'Let me think' } }] }, content('Hel'), content('lo')))
  });
  assert.deepEqual(marks.map((mark) => mark[0]), ['model_asked', 'first_thought', 'first_words']);
  assert.ok(marks.every((mark) => Number.isFinite(mark[1]) && mark[1] >= 0));
  assert.equal(times.length, 1, 'and how long the turn took is told once, when it ends');
  assert.ok(times[0].gap === 0 && times[0].first >= 0 && times[0].ms >= times[0].first);
});

test('a model that searches by itself may also use a connector in the same reply (one loop, both kinds of tool)', async () => {
  const requests = [];
  let round = 0;
  const called = [];
  const connectors = {
    forRun: async () => [{ id: 'linear', name: 'Linear', tools: [{ name: 'list_issues', description: 'Lists issues.', inputSchema: { type: 'object' }, kind: 'read', state: 'allow' }] }],
    clientFor: () => ({ callTool: async (name, args) => { called.push([name, args]); return { text: 'ENG-1 Login fails', isError: false, images: 0 }; }, close: async () => {} }),
    setPermissions: async () => {}
  };
  const live = [];
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false, connectors: true } }),
    secrets,
    userId: '123e4567-e89b-12d3-a456-426614174000',
    connectors,
    onLive: (event) => live.push(event),
    fetchImpl: async (url, options) => {
      requests.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'connector_call', { connector: 'linear', tool: 'list_issues', arguments_json: '{}' })) : sse(content('One open issue.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(called, [['list_issues', {}]]);
  const names = requests[0].tools.map((tool) => tool.function?.name || tool.name);
  assert.ok(names.includes('web_search') && names.includes('connector_call'), 'the search tools and the connector tools together');
  assert.match(JSON.stringify(requests[1].messages), /ENG-1 Login fails/);
  assert.ok(live.some((event) => event.ev?.type === 'connector' && event.ev.event === 'call'));
});

const browserFor = ({ allowed = true, opened = [] } = {}) => ({
  mayUse: async () => allowed,
  maxActions: 0,
  sessions: {
    current: () => (opened.length ? { sessionId: 'b00000001', conversationId: '123e4567-e89b-12d3-a456-426614174000' } : null),
    open: async (userId, options) => { opened.push(options.conversationId); return { sessionId: 'b00000001' }; },
    waitReady: async () => ({ state: 'ready' }),
    action: async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true }),
    close: async () => true
  }
});

test('the browser: the model opens a page through its tool, the person is on the list, and the row of the step list names only the domain', async () => {
  const requests = [];
  let round = 0;
  const opened = [];
  const live = [];
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'off', advanced: false, browser: true } }),
    secrets,
    userId: '123e4567-e89b-12d3-a456-426614174000',
    browser: browserFor({ opened }),
    onLive: (event) => live.push(event),
    fetchImpl: async (url, options) => {
      requests.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/items?q=private-words' })) : sse(content('I opened the shop.')));
    }
  });
  assert.equal(result.status, 'done');
  const names = requests[0].tools.map((tool) => tool.function?.name || tool.name);
  assert.ok(names.includes('browser_open') && names.includes('browser_snapshot') && names.includes('browser_close'));
  assert.equal(opened.length, 1);
  assert.match(JSON.stringify(requests[1].messages), /The tab shows this/);
  const rows = live.filter((event) => event.ev?.type === 'browser');
  assert.ok(rows.some((event) => event.ev.event === 'call' && event.ev.domain === 'shop.example'));
  assert.ok(!JSON.stringify(rows).includes('private-words'), 'nothing of the address but the domain');
});

test('the browser is started while the model thinks: a reply that never uses it lets it go, one that uses it keeps it', async () => {
  for (const uses of [false, true]) {
    const log = [];
    let round = 0;
    let open = null;
    const browser = {
      mayUse: async () => true,
      maxActions: 0,
      sessions: {
        current: () => open,
        open: async (userId, options) => { log.push('open'); open = { sessionId: 'b00000001', conversationId: options.conversationId }; return { sessionId: 'b00000001' }; },
        waitReady: async () => ({ state: 'ready' }),
        action: async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true }),
        discard: async () => { log.push('discard'); open = null; },
        close: async () => true
      }
    };
    await executeReply({
      spec: specFor({ tools: { webSearch: 'off', advanced: false, browser: true } }),
      secrets,
      userId: '123e4567-e89b-12d3-a456-426614174000',
      browser,
      fetchImpl: async () => {
        round += 1;
        assert.ok(log.includes('open'), 'the browser was started before the model answered');
        return streamResponse(uses && round === 1 ? sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })) : sse(content('Done.')));
      }
    });
    assert.equal(log.filter((entry) => entry === 'open').length, 1, `uses ${uses}`);
    assert.equal(log.includes('discard'), !uses, `uses ${uses}`);
  }
});

test('the browser is not offered when the person is not on the list, when the request did not ask for it, or when nothing is set up', async () => {
  for (const [name, options] of [['not on the list', { tools: { webSearch: 'off', advanced: false, browser: true }, browser: browserFor({ allowed: false }) }], ['not asked for', { tools: { webSearch: 'off', advanced: false }, browser: browserFor() }], ['nothing set up', { tools: { webSearch: 'off', advanced: false, browser: true }, browser: null }]]) {
    const requests = [];
    const result = await executeReply({
      spec: specFor({ tools: options.tools }), secrets, userId: '123e4567-e89b-12d3-a456-426614174000', browser: options.browser,
      fetchImpl: async (url, init) => { requests.push(JSON.parse(init.body)); return streamResponse(sse(content('Hello.'))); }
    });
    assert.equal(result.status, 'done', name);
    const names = (requests[0].tools || []).map((tool) => tool.function?.name || tool.name);
    assert.ok(!names.some((tool) => tool.startsWith('browser_')), name);
  }
});

test('a file the browser downloaded comes back as a step with its file and a part of the message that holds it, so the message shows a file card', async () => {
  let round = 0;
  const kept = [];
  const files = { save: async ({ userId, bytes, mimeType }) => { kept.push([userId, bytes.length, mimeType]); return { __astraCloudAsset: { path: `${userId}/report`, mimeType } }; } };
  const browser = browserFor({});
  browser.sessions.action = async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : action.type === 'download' ? { ok: true, name: 'report.pdf', size: 5, mime: 'application/pdf', base64: Buffer.from('hello').toString('base64') } : { ok: true });
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'off', advanced: false, browser: true } }),
    secrets,
    userId: '123e4567-e89b-12d3-a456-426614174000',
    browser,
    files,
    fetchImpl: async () => {
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })) : round === 2 ? sse(toolCall('call_2', 'browser_download', { url: 'https://shop.example/report.pdf' })) : sse(content('The report is in your files.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(kept, [['123e4567-e89b-12d3-a456-426614174000', 5, 'application/pdf']]);
  const file = result.parts.find((part) => part.sandboxFile)?.sandboxFile;
  assert.equal(file.name, 'report.pdf');
  assert.equal(file.mimeType, 'application/pdf');
  assert.equal(file.size, 5);
  assert.ok(file.data.__astraCloudAsset.path.endsWith('/report'));
  const step = result.run.steps.at(-1);
  assert.deepEqual(step.files, [{ name: 'report.pdf', size: 5, id: file.id }], 'the step lists the file by the id of the part');
  assert.match(result.parts[0].text, /The report is in your files\./);
  assert.match(result.parts[0].text, /report\.pdf/, 'the process line of the message carries the step');
});

test('what the browser did is kept in the record of the reply (the steps and how it ended), so the message can draw its tag once the live card is gone', async () => {
  let round = 0;
  const browser = browserFor({});
  browser.sessions.action = async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true });
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'off', advanced: false, browser: true } }),
    secrets,
    userId: '123e4567-e89b-12d3-a456-426614174000',
    browser,
    fetchImpl: async () => {
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })) : sse(content('I opened the shop.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.equal(result.run.browser.end, 'done');
  assert.equal(result.run.browser.steps[0].action, 'open');
  assert.equal(result.run.browser.steps[0].domain, 'shop.example');
  assert.match(result.parts[0].text, /"browser":\{"end":"done"/, 'the record is in the process block of the message');
  assert.doesNotMatch(JSON.stringify(result.run.browser), /password|token|secret/i);
});

test('the last picture of the browser goes with the record of the reply, as a small JPEG', async () => {
  const canvas = await import('@napi-rs/canvas');
  const surface = canvas.createCanvas(1024, 768);
  surface.getContext('2d').fillRect(0, 0, 1024, 768);
  const base64 = surface.toBuffer('image/jpeg', 70).toString('base64');
  let round = 0;
  const browser = browserFor({});
  browser.sessions.action = async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : action.type === 'screenshot' ? { ok: true, mime: 'image/jpeg', base64 } : action.type === 'snapshot' ? { ok: true, tabId: 'T1', url: 'https://shop.example/', title: 'Shop', scroll: { y: 0, height: 700, view: 700 }, elements: [], text: 'Welcome' } : { ok: true });
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'off', advanced: false, browser: true } }),
    secrets,
    userId: '123e4567-e89b-12d3-a456-426614174000',
    browser,
    fetchImpl: async () => {
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })) : round === 2 ? sse(toolCall('call_2', 'browser_snapshot', {})) : sse(content('Looked at the shop.')));
    }
  });
  assert.match(result.run.browser.frame, /^data:image\/jpeg;base64,/);
  assert.ok(result.run.browser.frame.length < 60_000);
  assert.match(result.parts[0].text, /"frame":"data:image\/jpeg;base64,/, 'it is in the block of the message');
});

test('each stretch of thinking is kept with its own time, in its place among what the reply did; the time of a search is not thinking', async () => {
  let clock = 1_000;
  let round = 0;
  const events = [];
  const reasoning = (text) => ({ choices: [{ delta: { reasoning: text } }] });
  const encoder = new TextEncoder();
  // Each piece of a round comes five seconds after the one before.
  const slowly = (...objects) => {
    const pieces = [...objects.map((object) => `data: ${JSON.stringify(object)}\n\n`), 'data: [DONE]\n\n'];
    let at = 0;
    return new Response(new ReadableStream({ pull(controller) { if (at >= pieces.length) { controller.close(); return; } clock += 5_000; controller.enqueue(encoder.encode(pieces[at])); at += 1; } }, { highWaterMark: 0 }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false } }),
    secrets,
    now: () => clock,
    onLive: (event) => events.push(event),
    fetchImpl: async (url) => {
      if (String(url) === 'https://api.tavily.com/search') {
        clock += 600_000;
        return new Response(JSON.stringify({ results: [{ title: 'Weather today', url: 'https://weather.example/today', content: 'Sunny.' }] }), { status: 200 });
      }
      round += 1;
      return round === 1
        ? slowly(reasoning('I should look it up.'), toolCall('c1', 'web_search', { query: 'weather' }))
        : slowly(reasoning('Now I know.'), content('Sunny [1].'));
    }
  });
  const { run } = liftSandboxRunBlock(result.parts[0].text);
  assert.deepEqual(run.thoughts.map((entry) => entry.text), ['I should look it up.', 'Now I know.']);
  assert.equal(run.order, 'twt', 'thinking, the search, thinking');
  assert.ok(run.thoughts.every((entry) => entry.ms >= 5_000 && entry.ms <= 20_000), JSON.stringify(run.thoughts));
  assert.equal(run.thoughtMs, run.thoughts[0].ms + run.thoughts[1].ms);
  assert.ok(run.elapsedMs > 600_000 && run.thoughtMs < 60_000, 'the ten minutes of the search are the reply\'s time, not its thinking');
  assert.equal(run.thought, undefined);
  // The pages watching are told when each stretch ends and how long it was.
  assert.deepEqual(events.filter((event) => event.ev?.type === 'thought-end').map((event) => event.ev.ms), run.thoughts.map((entry) => entry.ms));
  const kinds = events.map((event) => (event.th ? 'th' : event.ev?.type || (event.a !== undefined ? 'a' : ''))).filter(Boolean);
  assert.ok(kinds.indexOf('thought-end') < kinds.indexOf('searching'), 'the stretch is over before the search begins');
  assert.ok(kinds.lastIndexOf('thought-end') < kinds.indexOf('a'), 'and before the words of the answer');
});

test('taken up after a restart, the saved message still has the searches and the thinking of before, in their places', async () => {
  let checkpoint = null;
  let round = 0;
  const reasoning = (text) => ({ choices: [{ delta: { reasoning: text } }] });
  const research = () => specFor({ tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false } });
  await assert.rejects(() => executeReply({
    spec: research(),
    secrets,
    onCheckpoint: async (value) => { checkpoint = JSON.parse(JSON.stringify(value)); },
    fetchImpl: async (url) => {
      if (String(url) === 'https://api.tavily.com/search') return new Response(JSON.stringify({ results: [{ title: 'Weather today', url: 'https://weather.example/today', content: 'Sunny.' }] }), { status: 200 });
      round += 1;
      if (round === 1) return streamResponse(sse(reasoning('I should look it up.'), toolCall('c1', 'web_search', { query: 'weather' })));
      throw new Error('the server went down here');
    }
  }), ReplyError);
  assert.equal(checkpoint.rows.web.length, 1, 'the note keeps the rows made so far');
  const result = await executeReply({
    spec: research(),
    secrets,
    resume: { ...checkpoint, steps: [] },
    fetchImpl: async () => streamResponse(sse(reasoning('Now I know.'), content('Sunny [1].')))
  });
  const { run } = liftSandboxRunBlock(result.parts[0].text);
  assert.deepEqual(run.thoughts.map((entry) => entry.text), ['I should look it up.', 'Now I know.']);
  assert.equal(run.order, 'twt');
  assert.deepEqual(run.web.map((step) => step.target), ['weather']);
});

test('a browser given to the person: the record of the message says it stayed with them and holds its mark, also when they stop the reply', async () => {
  let round = 0;
  let mark = '';
  const browser = browserFor({});
  Object.assign(browser.sessions, { lend: () => { mark = 'mabc1234-abcdef012345'; return mark; }, lentTo: () => mark, heldByUser: () => false, status: async () => ({ open: true, taskMsLeft: 7_000_000 }) });
  const result = await executeReply({
    spec: specFor({ tools: { webSearch: 'off', advanced: false, browser: true } }),
    secrets,
    userId: '123e4567-e89b-12d3-a456-426614174000',
    browser,
    fetchImpl: async () => {
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'browser_lend', { to: 'user' })) : sse(content('It is yours.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.equal(result.run.browser.end, 'lent');
  assert.equal(result.run.browser.lent, mark);
  assert.equal(result.run.browser.steps[0].action, 'lend');
  assert.match(result.parts[0].text, /"browser":\{"end":"lent","lent":"mabc1234-abcdef012345"/);
});
