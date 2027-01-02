import assert from 'node:assert/strict';
import test from 'node:test';

import { collectInputFiles, createStepEvents, finishAdvancedReply } from '../../server/advanced-reply.js';
import { executeReply, ReplyError } from '../../server/executor.js';
import { liftSandboxRunBlock } from '../../src/shared/run-record/sandbox-run-block.js';
import { OFFICIAL_CLI_CATALOG, validateCliManifest } from '../../src/data/cli-catalog.js';
import { validateRunSpec } from '../../server/run-spec.js';
import { createSteerQueue } from '../../src/app/runtime/reply/steer-queue.js';

const KEY = 'sk-provider-secret-value';
const USER = '323e4567-e89b-12d3-a456-426614174002';
const sse = (...objects) => `${objects.map((object) => `data: ${JSON.stringify(object)}\n\n`).join('')}data: [DONE]\n\n`;
const streamResponse = (body) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const content = (text) => ({ choices: [{ delta: { content: text } }] });
const toolCall = (id, name, args) => ({ choices: [{ delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }] });

const modelInfo = { id: 'openrouter-test', apiId: 'test/model', name: 'Test model', provider: 'openrouter' };
const specFor = (tools = {}, request = {}) => ({
  protocol: 4,
  clientVersion: '17.5.0',
  conversationId: '123e4567-e89b-12d3-a456-426614174000',
  assistantMessageId: '223e4567-e89b-12d3-a456-426614174001',
  sequence: 3,
  model: { provider: 'openrouter', id: 'test/model', info: modelInfo },
  request: { history: [], currentMessage: { parts: [{ text: 'Make me a chart file.' }] }, systemInstruction: 'Be helpful.', language: 'en', ...request },
  tools: { webSearch: 'off', searchProvider: 'tavily', advanced: true, ...tools }
});
const secrets = { providerKey: KEY };

// A sandbox host that records what it is given and answers each step from a list.
function fakeHost(steps) {
  const record = { mounted: null, ran: [], disposed: 0, options: null };
  return {
    record,
    configured: true,
    getSandbox: (options) => {
      record.options = options;
      return {
        prepare: async () => ({}),
        clear: async () => ({}),
        mount: async (files) => { record.mounted = await Promise.all(files.map(async (file) => ({ name: file.name, text: Buffer.from(await file.bytes).toString() }))); return {}; },
        run: async (code) => {
          record.ran.push(code);
          const step = steps.shift();
          options.onProgress?.({ stage: 'output', stream: 'stdout', text: step.stdout });
          return { stdout: { text: step.stdout, dropped: 0 }, stderr: { text: '', dropped: 0 }, error: step.error || '', elapsedMs: 120, files: step.files || [], skippedFiles: [] };
        },
        dispose: async () => { record.disposed += 1; }
      };
    }
  };
}
const fakeFiles = () => {
  const saved = [];
  return { saved, save: async ({ userId, bytes, mimeType }) => { saved.push({ userId, text: Buffer.from(bytes).toString(), mimeType }); return { __astraCloudAsset: { path: `${userId}/hash${saved.length}`, mimeType, encoding: 'base64' } }; }, load: async () => new Uint8Array([1]) };
};

test('a reply with Python: the model\'s code runs in the sandbox, its files are kept and listed, the steps are told as they happen', async () => {
  const host = fakeHost([{ stdout: 'ok\n', files: [{ name: 'chart.png', size: 3, bytes: new Uint8Array([1, 2, 3]) }, { name: 'data.csv', size: 5, bytes: new TextEncoder().encode('a,b\n1') }] }]);
  const files = fakeFiles();
  const events = [];
  const live = [];
  let round = 0;
  const bodies = [];
  const result = await executeReply({
    spec: specFor(),
    secrets,
    userId: USER,
    sandboxHost: host,
    files,
    onLive: (event) => { live.push(event); if (event.ev) events.push(event.ev); },
    fetchImpl: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1
        ? sse(toolCall('call_1', 'run_python', { title: 'Make the files', note: 'Making the chart.', code: 'print("ok")' }))
        : sse(content('Here are your files.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(host.record.ran, ['print("ok")']);
  assert.equal(host.record.disposed, 1, 'the container goes with the reply');
  assert.equal(result.toolCalls, 1);

  const [text, ...fileParts] = result.parts;
  const { run, text: answer } = liftSandboxRunBlock(text.text);
  assert.equal(answer, 'Here are your files.');
  assert.equal(run.status, 'done');
  assert.equal(run.steps.length, 1);
  assert.equal(run.steps[0].title, 'Make the files');
  assert.equal(run.steps[0].stdout, 'ok\n');
  assert.deepEqual(run.steps[0].files.map((file) => file.name), ['chart.png', 'data.csv']);
  assert.ok(run.steps[0].files.every((file) => typeof file.id === 'string'), 'each file is listed by the id of its part');

  assert.equal(fileParts.length, 2);
  assert.deepEqual(fileParts.map((part) => part.sandboxFile.name), ['chart.png', 'data.csv']);
  assert.equal(fileParts[0].sandboxFile.mimeType, 'image/png');
  assert.equal(fileParts[0].sandboxFile.size, 3);
  assert.deepEqual(Object.keys(fileParts[0].sandboxFile.data), ['__astraCloudAsset'], 'the bytes are in storage, the message holds the marker');
  assert.equal(fileParts[0].sandboxFile.data.__astraCloudAsset.path.startsWith(`${USER}/`), true);
  assert.deepEqual(fileParts.map((part) => part.sandboxFile.id), run.steps[0].files.map((file) => file.id));
  assert.equal(files.saved[1].text, 'a,b\n1');
  assert.equal(JSON.stringify(result.parts).includes(KEY), false);

  // What the page's step list is told.
  assert.ok(events.every((event) => Number.isFinite(event.t) && event.t >= 0), 'each event says when it happened, so a page that joins late draws the same times');
  const types = events.map((event) => event.type);
  assert.ok(types.includes('step') && types.includes('output') && types.includes('step-end'));
  const end = events.find((event) => event.type === 'step-end');
  assert.equal(end.files[0].name, 'chart.png');
  assert.equal(end.files[0].data, Buffer.from([1, 2, 3]).toString('base64'), 'a small picture is shown while the step runs');
  assert.equal(end.files[1].data, undefined, 'a file that is not a picture is only named');
  assert.equal(JSON.stringify(live).includes('"bytes"'), false, 'bytes never go over the live channel');

  // The model was given the tool and the guidance for a sandbox on the server.
  const first = bodies[0];
  assert.ok(first.tools.some((tool) => tool.function.name === 'run_python'));
  assert.match(JSON.stringify(first.messages), /on the server/);
  assert.doesNotMatch(JSON.stringify(first.messages), /Pyodide/);
});

test('a reply with Python is cut where the person\'s message is taken: the steps so far and their files are a message of their own, and the rest only has the steps that came after', async () => {
  const host = fakeHost([
    { stdout: 'one\n', files: [{ name: 'a.txt', size: 3, bytes: new TextEncoder().encode('aaa') }] },
    { stdout: 'two\n', files: [{ name: 'b.txt', size: 3, bytes: new TextEncoder().encode('bbb') }] }
  ]);
  const files = fakeFiles();
  const steer = createSteerQueue({});
  const segments = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor(),
    secrets,
    userId: USER,
    sandboxHost: host,
    files,
    steer,
    onSegment: (segment) => segments.push(segment),
    fetchImpl: async () => {
      round += 1;
      if (round === 1) {
        steer.push('make it blue', 'steer-1');
        return streamResponse(sse(toolCall('call_1', 'run_python', { title: 'Step one', note: 'One.', code: 'print("one")' })));
      }
      return streamResponse(round === 2
        ? sse(toolCall('call_2', 'run_python', { title: 'Step two', note: 'Two.', code: 'print("two")' }))
        : sse(content('Done.')));
    }
  });
  assert.equal(segments.length, 1);
  assert.deepEqual(segments[0].items.map((item) => item.id), ['steer-1']);
  const first = await segments[0].finishing;
  const { run: firstRun } = liftSandboxRunBlock(first[0].text);
  assert.equal(firstRun.segment, true);
  assert.deepEqual(firstRun.steps.map((step) => step.title), ['Step one']);
  assert.deepEqual(first.slice(1).map((part) => part.sandboxFile.name), ['a.txt'], 'the file made before the cut is in the message before it');
  assert.equal(firstRun.steps[0].files[0].id, first[1].sandboxFile.id);
  const [text, ...fileParts] = result.parts;
  const { run, text: answer } = liftSandboxRunBlock(text.text);
  assert.equal(answer, 'Done.');
  assert.deepEqual(run.steps.map((step) => step.title), ['Step two'], 'only the steps after the cut');
  assert.deepEqual(fileParts.map((part) => part.sandboxFile.name), ['b.txt']);
  assert.equal(run.segment, undefined);
});

test('the files of the conversation are what the code finds in /input', async () => {
  const host = fakeHost([{ stdout: '' }]);
  let round = 0;
  await executeReply({
    spec: specFor({ inputs: [{ name: 'new.txt', mimeType: 'text/plain', data: Buffer.from('fresh').toString('base64') }] }, {
      history: [
        { role: 'user', parts: [{ inlineData: { name: 'old.txt', mimeType: 'text/plain', data: Buffer.from('old').toString('base64') } }, { text: 'here' }] },
        { role: 'model', parts: [{ text: 'ok' }, { sandboxFile: { id: 'f1', name: 'made.txt', mimeType: 'text/plain', size: 4, data: { __astraCloudAsset: { path: `${USER}/abc`, mimeType: 'text/plain', encoding: 'base64' } } } }] }
      ]
    }),
    secrets,
    userId: USER,
    sandboxHost: host,
    files: { ...fakeFiles(), load: async ({ userId, marker }) => { assert.equal(userId, USER); assert.equal(marker.__astraCloudAsset.path, `${USER}/abc`); return new TextEncoder().encode('kept'); } },
    fetchImpl: async () => { round += 1; return streamResponse(round === 1 ? sse(toolCall('c', 'run_python', { code: 'print(1)' })) : sse(content('done'))); }
  });
  assert.deepEqual(host.record.mounted.map((file) => `${file.name}=${file.text}`), ['old.txt=old', 'made.txt=kept', 'new.txt=fresh']);
});

test('inputs of other people\'s folders are never read', () => {
  const inputs = collectInputFiles({
    history: [{ parts: [{ sandboxFile: { name: 'x.txt', size: 1, data: { __astraCloudAsset: { path: 'someone-else/abc' } } } }] }],
    userId: USER,
    files: { load: async () => { throw new Error('must not be read'); } }
  });
  assert.deepEqual(inputs, []);
});

test('a reply that does not call Python is an ordinary reply, and no container is made for it unless asked', async () => {
  const host = fakeHost([]);
  let made = 0;
  const original = host.getSandbox;
  host.getSandbox = (options) => { made += 1; return original(options); };
  const result = await executeReply({
    spec: specFor(),
    secrets,
    userId: USER,
    sandboxHost: host,
    files: fakeFiles(),
    fetchImpl: async () => streamResponse(sse(content('Just words.')))
  });
  assert.equal(made, 0, 'the sandbox is asked for only when the model calls it');
  assert.deepEqual(result.parts, [{ text: 'Just words.' }]);
});

test('a reply with Python that only used the browser still keeps the record of the browser work (the tag of the saved message)', async () => {
  let round = 0;
  const updates = [];
  const browser = {
    mayUse: async () => true,
    maxActions: 0,
    sessions: {
      current: () => ({ sessionId: 'b00000001', conversationId: '123e4567-e89b-12d3-a456-426614174000' }),
      open: async () => ({ sessionId: 'b00000001' }),
      waitReady: async () => ({ state: 'ready' }),
      action: async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true }),
      close: async () => true
    }
  };
  const result = await executeReply({
    spec: specFor({ browser: true }),
    secrets,
    userId: USER,
    sandboxHost: fakeHost([]),
    files: fakeFiles(),
    browser,
    onUpdate: (parts) => { updates.push(parts); },
    fetchImpl: async () => { round += 1; return streamResponse(round === 1 ? sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })) : sse(content('Opened it.'))); }
  });
  assert.equal(result.status, 'done');
  assert.match(result.parts[0].text, /```noureon-run/);
  const lifted = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(lifted.run.browser.end, 'done');
  // While the reply runs the stored message says "running" (a page that comes back to it must not draw "Done").
  const midRun = updates.map((parts) => liftSandboxRunBlock(parts[0]?.text || '').run?.browser).filter(Boolean);
  assert.ok(midRun.length > 0 && midRun.every((browser) => browser.end === 'running'), 'every running update says running');
  assert.ok(lifted.run.browser.steps.some((step) => step.domain === 'shop.example'));
  assert.match(lifted.text, /Opened it\./);
});

test('the work list the model wrote is kept in the record of the reply, with each task where it stood at the end', async () => {
  let round = 0;
  const browser = {
    mayUse: async () => true,
    maxActions: 0,
    sessions: {
      current: () => ({ sessionId: 'b00000001', conversationId: '123e4567-e89b-12d3-a456-426614174000' }),
      open: async () => ({ sessionId: 'b00000001' }),
      waitReady: async () => ({ state: 'ready' }),
      action: async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true }),
      close: async () => true
    }
  };
  const result = await executeReply({
    spec: specFor({ browser: true }),
    secrets,
    userId: USER,
    sandboxHost: fakeHost([]),
    files: fakeFiles(),
    browser,
    fetchImpl: async () => {
      round += 1;
      if (round === 1) return streamResponse(sse(toolCall('call_0', 'browser_plan', { tasks: [{ text: 'Open the shop', status: 'doing' }, { text: 'Read the price' }] })));
      if (round === 2) return streamResponse(sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })));
      if (round === 3) return streamResponse(sse(toolCall('call_2', 'browser_plan', { tasks: [{ text: 'Open the shop', status: 'done' }, { text: 'Read the price', status: 'doing' }] })));
      return streamResponse(sse(content('Done.')));
    }
  });
  const lifted = liftSandboxRunBlock(result.parts[0].text);
  assert.deepEqual(lifted.run.browser.plan, [{ text: 'Open the shop', status: 'done' }, { text: 'Read the price', status: 'doing' }]);
});

test('a message the person adds while the browser works comes before the answer: the reply is cut when the answer begins, not in the middle of the work, and the card stays with the work', async () => {
  let round = 0;
  const order = [];
  const requests = [];
  const live = [];
  const segments = [];
  const steer = createSteerQueue({});
  const browser = {
    mayUse: async () => true,
    maxActions: 0,
    sessions: {
      current: () => ({ sessionId: 'b00000001', conversationId: '123e4567-e89b-12d3-a456-426614174000' }),
      open: async () => ({ sessionId: 'b00000001' }),
      waitReady: async () => ({ state: 'ready' }),
      action: async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true }),
      close: async () => true
    }
  };
  const result = await executeReply({
    spec: specFor({ browser: true }),
    secrets,
    userId: USER,
    sandboxHost: fakeHost([]),
    files: fakeFiles(),
    browser,
    steer,
    onSegment: (segment) => { segments.push(segment); order.push('cut'); },
    onLive: (event) => { live.push(event); if (typeof event.a === 'string') order.push('words'); if (event.ev?.event === 'call') order.push(event.ev.action); },
    fetchImpl: async (url, options) => {
      requests.push(JSON.parse(options.body));
      round += 1;
      if (round === 1) {
        steer.push('not that airline', 'steer-1');
        return streamResponse(sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })));
      }
      if (round === 2) {
        steer.push('and a window seat', 'steer-2');
        return streamResponse(sse(toolCall('call_2', 'browser_open', { url: 'https://shop.example/two' })));
      }
      return streamResponse(sse(content('Done without it.')));
    }
  });
  assert.deepEqual(order, ['open', 'open', 'cut', 'words'], 'not while the browser is in use');
  assert.deepEqual(segments[0].items.map((item) => [item.id, item.text]), [['steer-1', 'not that airline'], ['steer-2', 'and a window seat']]);
  assert.match(JSON.stringify(requests[1].messages), /not that airline/, 'the model is given it after the answers of its tools');
  const told = live.map((event) => event.ev).filter((event) => event?.type === 'browser' && event.event === 'steer');
  assert.deepEqual(told.map((event) => event.id), ['steer-1', 'steer-2']);
  const work = liftSandboxRunBlock((await segments[0].finishing)[0].text);
  assert.equal(work.run.segment, true);
  assert.equal(work.run.browser.steps.length, 2);
  assert.equal(work.text.trim(), '', 'the message before what was added holds the work only');
  const answer = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(answer.text.trim(), 'Done without it.');
  assert.equal(answer.run?.browser, undefined, 'the tag of the browser is not shown twice');
});

test('words written before the person\'s message was taken stay in the message before it, and are not said again in the one after', async () => {
  let round = 0;
  const steer = createSteerQueue({});
  const segments = [];
  const result = await executeReply({
    spec: specFor(), secrets, userId: USER, sandboxHost: fakeHost([{ stdout: 'one\n' }]), files: fakeFiles(), steer,
    onSegment: (segment) => segments.push(segment),
    fetchImpl: async () => {
      round += 1;
      if (round > 1) return streamResponse(sse(content('The answer.')));
      steer.push('make it blue', 'steer-1');
      return streamResponse(sse(content('I will look first.'), toolCall('call_1', 'run_python', { title: 'Step one', note: 'One.', code: 'print("one")' })));
    }
  });
  assert.match((await segments[0].finishing)[0].text, /I will look first\.$/);
  assert.equal(liftSandboxRunBlock(result.parts[0].text).text.trim(), 'The answer.');
});

test('stopped while it thinks, with no answer yet: what it thought and what the browser did stay with the message, and the browser says it was stopped (a reply with Python or not)', async () => {
  for (const advanced of [true, false]) {
    let round = 0;
    const controller = new AbortController();
    const browser = {
      mayUse: async () => true,
      maxActions: 0,
      sessions: {
        current: () => ({ sessionId: 'b00000001', conversationId: '123e4567-e89b-12d3-a456-426614174000' }),
        open: async () => ({ sessionId: 'b00000001' }),
        waitReady: async () => ({ state: 'ready' }),
        action: async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true }),
        close: async () => true
      }
    };
    const encoder = new TextEncoder();
    const result = await executeReply({
      spec: specFor({ browser: true, advanced }),
      secrets,
      userId: USER,
      signal: controller.signal,
      sandboxHost: fakeHost([]),
      files: fakeFiles(),
      browser,
      fetchImpl: async () => {
        round += 1;
        if (round === 1) return streamResponse(sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })));
        return new Response(new ReadableStream({
          async start(stream) {
            stream.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'I should look for the upload button' } }] })}\n\n`));
            await new Promise((resolve) => setTimeout(resolve, 10));
            controller.abort();
            stream.close();
          }
        }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
    });
    assert.equal(result.status, 'stopped', `advanced ${advanced}`);
    const lifted = liftSandboxRunBlock(result.parts[0].text);
    assert.ok(lifted.run, `a record is kept (advanced ${advanced})`);
    assert.equal(lifted.run.browser?.end, 'cancelled', `advanced ${advanced}`);
    assert.match(lifted.run.thought || '', /upload button/, `advanced ${advanced}`);
  }
});

test('stopped while the browser is still being opened: the record of the browser and the thinking so far stay', async () => {
  const controller = new AbortController();
  const encoder = new TextEncoder();
  const browser = {
    mayUse: async () => true,
    maxActions: 0,
    sessions: {
      current: () => null,
      open: async () => ({ sessionId: 'b00000001' }),
      waitReady: async (id, userId, options) => new Promise((resolve, reject) => { const stopped = () => reject(Object.assign(new Error('stopped'), { name: 'BrowserSessionError', code: 'aborted' })); if (options?.signal?.aborted) { stopped(); return; } options?.signal?.addEventListener?.('abort', stopped); setTimeout(() => controller.abort(), 20); }),
      action: async () => ({ ok: true }),
      close: async () => true
    }
  };
  const result = await executeReply({
    spec: specFor({ browser: true, advanced: false }),
    secrets,
    userId: USER,
    signal: controller.signal,
    browser,
    fetchImpl: async () => {
      return new Response(new ReadableStream({
        start(stream) {
          stream.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'I will open the page' } }] })}\n\n`));
          stream.enqueue(encoder.encode(`data: ${JSON.stringify(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' }))}\n\n`));
          stream.close();
        }
      }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
  });
  assert.equal(result.status, 'stopped');
  const lifted = liftSandboxRunBlock(result.parts[0].text);
  assert.ok(lifted.run, 'a record is kept');
  assert.equal(lifted.run.browser?.end, 'cancelled');
  assert.match(lifted.run.thought || '', /open the page/);
});

test('a sandbox that cannot start: the model finishes without it', async () => {
  let round = 0;
  const result = await executeReply({
    spec: specFor(),
    secrets,
    userId: USER,
    sandboxHost: { configured: true, getSandbox: () => ({ prepare: async () => { throw new Error('The Python sandbox could not be reached.'); }, dispose: async () => {} }) },
    files: fakeFiles(),
    fetchImpl: async () => { round += 1; return streamResponse(round === 1 ? sse(toolCall('c', 'run_python', { code: 'print(1)' })) : sse(content('I could not run it, but here is the answer.'))); }
  });
  const { run, text } = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(run.fallback, 'sandbox-load-failed');
  assert.equal(text, 'I could not run it, but here is the answer.');
});

test('stopping a reply with Python keeps what was written and marks the run stopped', async () => {
  const controller = new AbortController();
  const host = fakeHost([]);
  host.getSandbox = () => ({
    prepare: async () => ({}),
    clear: async () => ({}),
    mount: async () => ({}),
    run: async () => { controller.abort(); return { stopped: true }; },
    dispose: async () => {}
  });
  const result = await executeReply({
    spec: specFor(),
    secrets,
    userId: USER,
    sandboxHost: host,
    files: fakeFiles(),
    signal: controller.signal,
    fetchImpl: async () => { return streamResponse(sse(content('Starting. '), toolCall('c', 'run_python', { code: 'while True: pass' }))); }
  });
  assert.equal(result.status, 'stopped');
  const { run, text } = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(run.status, 'stopped');
  assert.equal(run.steps[0].stopped, true);
  assert.match(text, /Starting\./);
});

test('Python without a sandbox host is a failure the person is told of, not a reply without it', async () => {
  await assert.rejects(() => executeReply({ spec: specFor(), secrets, userId: USER, fetchImpl: async () => streamResponse(sse(content('x'))) }), (error) => error instanceof ReplyError);
});

test('a reply taken up after a restart starts again from its beginning (the sandbox was lost)', async () => {
  const requests = [];
  const result = await executeReply({
    spec: specFor(),
    secrets,
    userId: USER,
    sandboxHost: fakeHost([]),
    files: fakeFiles(),
    resume: { version: 1, toolTurns: [{ stale: true }], text: 'old text', research: { used: 3 }, sources: [{ url: 'https://old.example', n: 1 }], elapsedMs: 5000 },
    fetchImpl: async (url, options) => { requests.push(JSON.parse(options.body)); return streamResponse(sse(content('Fresh.'))); }
  });
  assert.deepEqual(result.parts, [{ text: 'Fresh.' }]);
  assert.equal(JSON.stringify(requests).includes('old text'), false);
});

test('a file the store cannot take: a small one stays in the message, a large one is left out and said so', async () => {
  const run = { status: 'done', steps: [{ title: '', code: '', stdout: '', stderr: '', files: [{ name: 'small.txt', size: 2 }, { name: 'large.bin', size: 6 * 1024 * 1024 }], outputs: [{ name: 'small.txt', bytes: new Uint8Array([104, 105]) }, { name: 'large.bin', bytes: new Uint8Array(6 * 1024 * 1024) }] }] };
  const out = await finishAdvancedReply({ result: { text: 'Done.' }, run, userId: USER, files: { save: async () => { throw new Error('storage is down'); } }, createId: (() => { let n = 0; return () => `id${++n}`; })() });
  assert.equal(out.parts.length, 1);
  assert.equal(out.parts[0].sandboxFile.data, Buffer.from('hi').toString('base64'));
  const { run: kept } = liftSandboxRunBlock(out.text);
  assert.deepEqual(kept.steps[0].files.map((file) => file.name), ['small.txt']);
  assert.deepEqual(kept.steps[0].skipped, [{ name: 'large.bin', reason: 'not-saved' }]);
});

test('the end of a reply that cannot be finished with its files still gives the answer, and the log is told', async () => {
  // A file the host names in a way the listing cannot take: the answer is kept, the files are left out.
  const host = fakeHost([{ stdout: 'ok\n', files: [{ name: 5, size: 3, bytes: new Uint8Array([1, 2, 3]) }] }]);
  const problems = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor(),
    secrets,
    userId: USER,
    sandboxHost: host,
    files: fakeFiles(),
    onProblem: (what, error) => problems.push([what, error.message]),
    fetchImpl: async () => {
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'run_python', { code: 'print("ok")' })) : sse(content('Here is the answer.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.equal(result.parts.length, 1);
  assert.equal(result.parts[0].text, 'Here is the answer.');
  assert.equal(result.artifacts.decks.size, 0);
  assert.equal(problems.length, 1);
  assert.equal(problems[0][0], 'finish_failed');
});

test('documents handed to the design system become file blocks after the answer; a block the model also wrote is dropped', async () => {
  const run = { status: 'done', steps: [{ title: '', code: '', stdout: '', stderr: '', files: [], outputs: [{ name: '.noureon/報告.docx', bytes: new TextEncoder().encode('# Title\n\nBody') }] }] };
  const out = await finishAdvancedReply({ result: { text: 'See it below.\n\n````file 報告.docx\n````\n' }, run, userId: USER, files: fakeFiles() });
  const { text } = liftSandboxRunBlock(out.text);
  assert.match(text, /^See it below\./);
  assert.match(text, /````file 報告\.docx\n# Title\n\nBody\n````$/);
  assert.equal(text.match(/file 報告\.docx/g).length, 1);
});

test('the program as it is written is told at most every 150 ms, and always before what follows it', () => {
  let clock = 0;
  const timers = [];
  const sent = [];
  const steps = createStepEvents({ send: (event) => sent.push(event), now: () => clock, setTimer: (fn, wait) => { timers.push({ fn, wait }); return timers.length; }, clearTimer: () => {} });
  steps.event({ type: 'code', text: 'a' });
  clock = 10;
  steps.event({ type: 'code', text: 'ab' });
  steps.event({ type: 'code', text: 'abc' });
  assert.deepEqual(sent.map((event) => event.text), ['a'], 'the next versions wait');
  assert.equal(timers.length, 1);
  steps.event({ type: 'step', n: 1, title: 't', code: 'abc' });
  assert.deepEqual(sent.map((event) => event.text || event.type), ['a', 'abc', 'step'], 'the latest version comes first, then the step');
});

test('a reply with Python and a briefing: the search is made first on its own, and Python\'s round is given what it found', async () => {
  const bodies = [];
  const live = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ webSearch: 'briefing' }),
    secrets,
    userId: USER,
    sandboxHost: fakeHost([]),
    files: fakeFiles(),
    onLive: (event) => live.push(event),
    fetchImpl: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1 ? sse(content('The price is 42 euros (source: shop.example).')) : sse(content('Answer using the briefing.')));
    }
  });
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0].tools, undefined, 'the search round has no tools');
  assert.match(JSON.stringify(bodies[1].messages), /Web search packet/);
  assert.match(JSON.stringify(bodies[1].messages), /The price is 42 euros/);
  assert.ok(bodies[1].tools.some((tool) => tool.function.name === 'run_python'), 'Python\'s round has its tool');
  assert.ok(live.some((event) => event.ev?.type === 'searching'));
  assert.equal(liftSandboxRunBlock(result.parts[0].text).text, 'Answer using the briefing.', 'the briefing is not part of the answer');
});

const lostHost = () => ({ configured: true, getSandbox: () => ({ prepare: async () => { throw new Error('The Python sandbox could not be reached.'); }, dispose: async () => {} }) });
const callsPython = (round) => (round === 1 ? sse(toolCall('c', 'run_python', { code: 'print(1)' })) : sse(content('Answer without Python.')));

test('the sandbox is lost for good before there is an answer, and a page is watching: the reply ends so the page can make it with its own Python', async () => {
  let round = 0;
  await assert.rejects(() => executeReply({
    spec: specFor(), secrets, userId: USER, sandboxHost: lostHost(), files: fakeFiles(), watching: () => true,
    fetchImpl: async () => { round += 1; return streamResponse(callsPython(round)); }
  }), (error) => error instanceof ReplyError && error.code === 'sandbox_unavailable');
  assert.equal(round, 1, 'the model is not asked again to answer without Python');
});

test('the same with nobody watching: the model finishes without Python, so the reply is not lost', async () => {
  let round = 0;
  const result = await executeReply({
    spec: specFor(), secrets, userId: USER, sandboxHost: lostHost(), files: fakeFiles(), watching: () => false,
    fetchImpl: async () => { round += 1; return streamResponse(callsPython(round)); }
  });
  assert.equal(liftSandboxRunBlock(result.parts[0].text).text, 'Answer without Python.');
});

test('once an answer has been written the page cannot take over without showing it twice: the model finishes without Python', async () => {
  let round = 0;
  const result = await executeReply({
    spec: specFor(), secrets, userId: USER, sandboxHost: lostHost(), files: fakeFiles(), watching: () => true,
    fetchImpl: async () => { round += 1; return streamResponse(round === 1 ? sse(content('Let me check. '), toolCall('c', 'run_python', { code: 'print(1)' })) : sse(content('Done without it.'))); }
  });
  assert.match(liftSandboxRunBlock(result.parts[0].text).text, /Let me check\..*Done without it\./s);
});

test('a stop is a stop, not a lost sandbox', async () => {
  const controller = new AbortController();
  const result = await executeReply({
    spec: specFor(), secrets, userId: USER, signal: controller.signal, files: fakeFiles(), watching: () => true,
    sandboxHost: { configured: true, getSandbox: () => ({ prepare: async () => { controller.abort(); throw new Error('stopped'); }, dispose: async () => {} }) },
    fetchImpl: async () => streamResponse(sse(content('Starting. '), toolCall('c', 'run_python', { code: 'print(1)' })))
  });
  assert.equal(result.status, 'stopped');
});

// ----- CLI tools (命令工具)

function fakeCliHost({ commandResult = { stdout: 'created\n' }, failMount = '', commandFor = null, pip = null } = {}) {
  const record = { mountedCli: null, net: null, commands: [], disposed: 0, answers: [], mountedPip: [] };
  return {
    record,
    configured: true,
    getSandbox: (options) => ({
      prepare: async () => ({}),
      clear: async () => ({}),
      mount: async () => ({}),
      mountCli: async (tools, opts = {}) => {
        if (failMount) throw new Error(failMount);
        record.mountedCli = tools;
        record.net = opts.net || null;
        return {};
      },
      command: async (line, run) => {
        record.commands.push({ line, env: run.env, files: run.files, plain: run.plain, secret: run.secret });
        // A step may be scripted (what it prints, what the proxy asks) by commandFor(line, run) -> { stdout, stderr, error, progress: [...] }.
        const outcome = { ...commandResult, ...(commandFor?.(line, run) || {}) };
        for (const message of outcome.progress || []) options.onProgress?.(message);
        if (outcome.stdout) options.onProgress?.({ stage: 'output', stream: 'stdout', text: outcome.stdout });
        return { stdout: { text: outcome.stdout || '', dropped: 0 }, stderr: { text: outcome.stderr || '', dropped: 0 }, error: outcome.error || '', elapsedMs: 80, files: outcome.files || [], skippedFiles: [] };
      },
      answerNet: async (askId, decision) => { record.answers.push([askId, decision]); return { answered: true }; },
      // The host's cache of the Python tools (`pip`: 'cached' | 'failed' | 'throws'); without it the sandbox has no such method.
      ...(pip ? {
        mountPip: async (tools) => {
          record.mountedPip.push(...tools);
          if (pip === 'throws') throw new Error('The host could not be reached.');
          return pip === 'cached' ? { cached: tools.map((tool) => tool.id), failed: [] } : { cached: [], failed: tools.map((tool) => ({ id: tool.id, reason: 'install_failed' })) };
        }
      } : {}),
      run: async () => ({ stdout: { text: '', dropped: 0 }, stderr: { text: '', dropped: 0 }, error: '', elapsedMs: 1, files: [], skippedFiles: [] }),
      dispose: async () => { record.disposed += 1; }
    })
  };
}

test('every tool of the store is a well formed manifest', () => {
  assert.ok(OFFICIAL_CLI_CATALOG.length >= 1);
  for (const tool of OFFICIAL_CLI_CATALOG) assert.deepEqual(validateCliManifest(tool), [], tool.id);
  assert.ok(validateCliManifest({ ...OFFICIAL_CLI_CATALOG[0], artifacts: { 'linux-x64': { ...OFFICIAL_CLI_CATALOG[0].artifacts['linux-x64'], url: 'https://evil.example/x' } } }).some((problem) => /url/.test(problem)), 'a host that is not allowed');
  assert.ok(validateCliManifest({ ...OFFICIAL_CLI_CATALOG[0], artifacts: { 'linux-x64': { ...OFFICIAL_CLI_CATALOG[0].artifacts['linux-x64'], sha256: 'abc' } } }).some((problem) => /sha256/.test(problem)));
});

test('a request names CLI tools of the store, for a reply with Python only', () => {
  const base = { protocol: 4, clientVersion: '17.6.0', conversationId: '123e4567-e89b-12d3-a456-426614174000', assistantMessageId: '223e4567-e89b-12d3-a456-426614174001', sequence: 0, model: { provider: 'openrouter', id: 'm', info: modelInfo }, request: { history: [], currentMessage: { parts: [{ text: 'x' }] }, systemInstruction: '', language: 'en' }, secrets: { providerKey: KEY } };
  const ok = validateRunSpec({ ...base, tools: { webSearch: 'off', advanced: true, cli: [{ id: 'officecli' }, { id: 'officecli' }] } });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.spec.tools.cli, [{ id: 'officecli', chosen: false }], 'once each');
  assert.deepEqual(validateRunSpec({ ...base, tools: { webSearch: 'off', advanced: true, cli: [{ id: 'officecli', chosen: true }, { id: 'ffmpeg' }] } }).spec.tools.cli, [{ id: 'officecli', chosen: true }, { id: 'ffmpeg', chosen: false }], 'what the person chose with @ is told apart');
  assert.equal(validateRunSpec({ ...base, tools: { webSearch: 'off', advanced: true, cli: [{ id: 'officecli', chosen: 'yes' }] } }).ok, false);
  for (const [cli, advanced, what] of [[[{ id: 'nothing-here' }], true, 'a tool that is not in the store'], [[{ id: 'officecli' }], false, 'a reply without Python'], [{}, true, 'not a list'], [Array.from({ length: 9 }, () => ({ id: 'officecli' })), true, 'too many']]) {
    const bad = validateRunSpec({ ...base, tools: { webSearch: 'off', advanced, cli } });
    assert.equal(bad.ok, false, what);
    assert.ok(bad.errors.every((error) => error.path.startsWith('tools.cli')), what);
  }
  assert.equal(validateRunSpec({ ...base, tools: { webSearch: 'off', advanced: true } }).spec.tools.cli, undefined, 'none when none were chosen');
  assert.equal(validateRunSpec({ ...base, tools: { webSearch: 'off', advanced: true, cli: [{ id: 'pandoc' }, { id: 'sox' }] } }).ok, true, 'Pandoc and SoX are usable now');
  assert.equal(validateRunSpec({ ...base, tools: { webSearch: 'off', advanced: true, cli: [{ id: 'ffmpeg' }, { id: 'officecli' }] } }).ok, true);
});

test('a reply with a CLI tool: the program is mounted, the model gets run_command and the tool\'s usage, and the command runs as a step', async () => {
  const host = fakeCliHost({ commandResult: { stdout: 'created\n', files: [{ name: 'report.docx', size: 3, bytes: new Uint8Array([1, 2, 3]) }] } });
  const files = fakeFiles();
  const events = [];
  const bodies = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'officecli' }] }),
    secrets,
    userId: USER,
    sandboxHost: host,
    files,
    onLive: (event) => { if (event.ev) events.push(event.ev); },
    fetchImpl: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1
        ? sse(toolCall('call_1', 'run_command', { title: 'Create the file', note: 'Creating it.', command: 'officecli create report.docx' }))
        : sse(content('Made report.docx.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(host.record.mountedCli.map((tool) => [tool.id, tool.file, tool.sha256.length, tool.url.startsWith('https://github.com/')]), [['officecli', 'officecli', 64, true]]);
  assert.equal(host.record.commands[0].line, 'officecli create report.docx');
  assert.equal(host.record.commands[0].env.DOTNET_SYSTEM_GLOBALIZATION_INVARIANT, '1', 'the tool\'s environment goes with the command');
  assert.equal(host.record.commands[0].secret, false, 'and it is said to hold no credentials');
  assert.equal(host.record.disposed, 1);

  const first = bodies[0];
  assert.ok(first.tools.some((tool) => tool.function.name === 'run_command'));
  assert.ok(first.tools.some((tool) => tool.function.name === 'run_python'), 'Python stays');
  assert.match(JSON.stringify(first.messages), /CLI tools/);
  assert.match(JSON.stringify(first.messages), /officecli help/, 'the tool\'s own usage is told');

  const { run } = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(run.steps.length, 1);
  assert.equal(run.steps[0].command, true, 'the step is a command, shown as shell');
  assert.equal(run.steps[0].code, 'officecli create report.docx');
  assert.deepEqual(result.parts.slice(1).map((part) => part.sandboxFile.name), ['report.docx'], 'a file the tool made is kept like any other');
  const step = events.find((event) => event.type === 'step');
  assert.equal(step.command, true, 'the page is told it is a command');
});

test('without the tool chosen the model has no run_command; programs that cannot be fetched fail the command, not the reply', async () => {
  const none = fakeCliHost();
  const bodies = [];
  await executeReply({ spec: specFor(), secrets, userId: USER, sandboxHost: none, files: fakeFiles(), onLive: () => {}, fetchImpl: async (url, options) => { bodies.push(JSON.parse(options.body)); return streamResponse(sse(content('Hello.'))); } });
  assert.equal(bodies[0].tools.some((tool) => tool.function.name === 'run_command'), false);

  const broken = fakeCliHost({ failMount: 'The program is not the one that was listed (its size or hash differs).' });
  let round = 0;
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'officecli' }] }),
    secrets,
    userId: USER,
    sandboxHost: broken,
    files: fakeFiles(),
    onLive: () => {},
    fetchImpl: async () => {
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { command: 'officecli create a.docx' })) : sse(content('I could not use the tool.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.equal(broken.record.commands.length, 0, 'nothing is run without the program');
  const { run } = liftSandboxRunBlock(result.parts[0].text);
  assert.match(run.steps[0].error, /could not be prepared/);
  assert.match(run.steps[0].error, /hash differs/);
});

// ----- CLI tools that need the network and the person's credentials (the second stage of the store)

const callsCommand = (command) => {
  let round = 0;
  return async () => {
    round += 1;
    return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { title: 'Run it', command })) : sse(content('Done.')));
  };
};

test('a tool that is a Python package is installed first, by the manifest\'s own command and with no credentials; the sandbox gets the rules for sites', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? { stdout: '' } : { stdout: 'rows: 3\n' }) });
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'csvkit' }], net: { mode: 'always', rules: { 'example.org': 'allow', 'pypi.org': 'ask', 'bad.example': 'deny' } } }),
    secrets, userId: USER, sandboxHost: host, files: fakeFiles(), onLive: () => {}, fetchImpl: callsCommand('csvstat /input/data.csv')
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(host.record.mountedCli, [], 'a pip tool has no program to bring');
  assert.equal(host.record.net.mode, 'always');
  assert.equal(host.record.net.rules['example.org'], 'allow');
  assert.equal(host.record.net.rules['bad.example'], 'deny');
  assert.equal(host.record.net.rules['pypi.org'], undefined, '"ask" takes a site that is allowed at first back out');
  assert.equal(host.record.net.rules['files.pythonhosted.org'], 'allow', 'the sites tools are made of are allowed at first');
  const [install, step] = host.record.commands;
  assert.match(install.line, /^pip install .* --target \/opt\/pip csvkit==2\.2\.0 && test -x \/opt\/pip\/bin\/csvstat$/);
  assert.equal(install.plain, true);
  assert.deepEqual(install.env, {}, 'the install gets no environment of the tool and no credential');
  assert.equal(step.line, 'csvstat /input/data.csv');
  assert.equal(liftSandboxRunBlock(result.parts[0].text).run.steps.length, 1, 'only the model\'s own step is a step of the reply');
});

test('Pandoc is mounted from its archive (the archive and the file in it go to the host), and SoX, which is in the image, brings nothing to mount', async () => {
  const host = fakeCliHost({ commandResult: { stdout: 'pandoc 3.12\n' } });
  const bodies = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'pandoc', chosen: true }, { id: 'sox', chosen: true }] }),
    secrets, userId: USER, sandboxHost: host, files: fakeFiles(), onLive: () => {},
    fetchImpl: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { title: 'Convert', command: 'pandoc --version' })) : sse(content('Done.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.equal(host.record.mountedCli.length, 1, 'only Pandoc has a program to bring');
  const [pandoc] = host.record.mountedCli;
  assert.deepEqual([pandoc.id, pandoc.file, pandoc.sha256, pandoc.size], ['pandoc', 'pandoc', '67d7d011fed8c8543306022b985b9b2499ab9b74818df91d8727c7e9ebc5ba06', 35326100]);
  assert.deepEqual({ ...pandoc.archive }, { format: 'tar.gz', member: 'pandoc-3.12/bin/pandoc', size: 165299760 });
  const told = JSON.stringify(bodies[0].messages);
  assert.match(told, /pandoc \/input\/in\.docx/, 'the usage of Pandoc is told');
  assert.match(told, /sox \/input\/in\.wav/, 'and the usage of SoX');
  assert.match(told, /### SoX \(`sox`, version 14\.4\.2\)/, 'SoX is named by its command');
});

test('a sandbox with CLI tools has the sites allowed at first even when the page sent no rules', async () => {
  const host = fakeCliHost();
  await executeReply({ spec: specFor({ cli: [{ id: 'officecli' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(), onLive: () => {}, fetchImpl: callsCommand('officecli --version') });
  assert.equal(host.record.net.mode, 'new');
  assert.equal(host.record.net.rules['github.com'], 'allow');
});

test('the person\'s credentials go into the environment of the commands, never into what the model reads, and what a command prints is scrubbed of them', async () => {
  const TOKEN = 'auth_token_value_1234567890';
  const CT0 = 'ct0_value_abcdefghij';
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: `token is ${TOKEN} and ct0 ${CT0}\n`, stderr: `oops ${TOKEN}`, error: `failed with ${CT0}` }) });
  const bodies = [];
  const live = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli' }] }),
    secrets, userId: USER, sandboxHost: host, files: fakeFiles(),
    credentials: { values: async (userId, names) => { assert.equal(userId, USER); assert.deepEqual(names.sort(), ['TWITTER_AUTH_TOKEN', 'TWITTER_CT0']); return { TWITTER_AUTH_TOKEN: TOKEN, TWITTER_CT0: CT0 }; } },
    onLive: (event) => { if (event.ev) live.push(event.ev); },
    fetchImpl: async (url, options) => {
      bodies.push(options.body);
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { title: 'Look', command: 'twitter feed' })) : sse(content('Done.')));
    }
  });
  const step = host.record.commands.find((command) => command.line === 'twitter feed');
  assert.equal(step.env.TWITTER_AUTH_TOKEN, TOKEN);
  assert.equal(step.secret, true, 'a command with the person\'s credentials says so');
  assert.equal(step.env.TWITTER_CT0, CT0);
  const everything = JSON.stringify(bodies) + JSON.stringify(result.parts) + JSON.stringify(live);
  assert.equal(everything.includes(TOKEN), false, 'a credential is nowhere the model, the page or the saved message could read it');
  assert.equal(everything.includes(CT0), false);
  assert.match(everything, /token is ••••/);
  assert.equal(host.record.commands[0].env.TWITTER_AUTH_TOKEN, undefined, 'not into the install');
});

test('a login file a tool needs is made from the credential for the command only', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: 'ok\n' }) });
  await executeReply({
    spec: specFor({ cli: [{ id: 'rdt-cli' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(),
    credentials: { values: async () => ({ REDDIT_SESSION: 'reddit_session_value_xyz' }) },
    onLive: () => {}, fetchImpl: callsCommand('rdt popular --json')
  });
  const step = host.record.commands.find((command) => command.line.startsWith('rdt'));
  assert.equal(step.files.length, 1);
  assert.equal(step.files[0].path, '.config/rdt-cli/credential.json');
  assert.equal(JSON.parse(step.files[0].content).cookies.reddit_session, 'reddit_session_value_xyz');
  assert.deepEqual(host.record.commands[0].files, [], 'none for the install');
});

test('a credential the person has not set is told to the model as missing, with where to add it, and the tool is not given an empty one', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: 'not logged in\n' }) });
  const bodies = [];
  let round = 0;
  await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(),
    credentials: { values: async () => ({ TWITTER_CT0: 'only_this_one_value' }) },
    onLive: () => {},
    fetchImpl: async (url, options) => { bodies.push(options.body); round += 1; return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { command: 'twitter feed' })) : sse(content('Please add it.'))); }
  });
  assert.match(bodies[0], /Not set yet: TWITTER_AUTH_TOKEN/);
  assert.match(bodies[0], /call request_credentials with tool \\"twitter-cli\\"/, 'a tool the model uses by itself may be asked for through the window');
  assert.equal(host.record.commands.find((command) => command.line === 'twitter feed').env.TWITTER_AUTH_TOKEN, undefined);
});

const SAVED = { TWITTER_AUTH_TOKEN: 'tok_value_123456', TWITTER_CT0: 'ct0_value_123456' };

// The person is asked in a window: `answer` says what they do ('saved' puts the values in the store first, as the page does through /v1/credentials).
function askingSetup({ answer, waitMs } = {}) {
  const events = [];
  const state = { stored: {} };
  const credentialControl = { answer: null };
  return {
    events,
    state,
    credentialControl,
    options: {
      credentials: { values: async () => state.stored },
      credentialControl,
      ...(waitMs ? { credentialWaitMs: waitMs } : {}),
      onLive: ({ ev }) => {
        if (ev?.type !== 'credential') return;
        events.push(ev);
        if (ev.event === 'ask' && answer) {
          if (answer === 'saved') state.stored = SAVED;
          assert.deepEqual(credentialControl.answer(ev.id, answer), { answered: true });
        }
      }
    }
  };
}

test('a tool chosen with "@" whose login is missing asks the person before the model starts, and goes on with what they saved', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: 'timeline\n' }) });
  const setup = askingSetup({ answer: 'saved' });
  const bodies = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli', chosen: true }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(), ...setup.options,
    fetchImpl: async (url, options) => { bodies.push(options.body); round += 1; return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { command: 'twitter feed' })) : sse(content('Here it is.'))); }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(setup.events.map((event) => event.event), ['ask', 'answer']);
  assert.equal(setup.events[0].tool.id, 'twitter-cli');
  assert.deepEqual(setup.events[0].fields.map((field) => [field.env, field.type, field.label, field.site]), [['TWITTER_AUTH_TOKEN', 'token', 'auth_token', 'x.com'], ['TWITTER_CT0', 'cookie', 'ct0', 'x.com']]);
  assert.equal(setup.events[1].decision, 'saved');
  assert.doesNotMatch(bodies[0], /Not set yet/, 'what was saved is in place before the model is told about the tool');
  const command = host.record.commands.find((entry) => entry.line === 'twitter feed');
  assert.equal(command.env.TWITTER_AUTH_TOKEN, SAVED.TWITTER_AUTH_TOKEN);
  assert.equal(command.env.TWITTER_CT0, SAVED.TWITTER_CT0);
  assert.ok(!JSON.stringify(setup.events).includes(SAVED.TWITTER_AUTH_TOKEN), 'no value is ever in an event');
});

test('a person who does not answer in time, or says not now, leaves the tool without its login and the model is told so', async () => {
  for (const [answer, decision] of [[null, 'timeout'], ['cancel', 'cancel']]) {
    const host = fakeCliHost();
    const setup = askingSetup({ answer, waitMs: 20 });
    const bodies = [];
    const result = await executeReply({
      spec: specFor({ cli: [{ id: 'twitter-cli', chosen: true }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(), ...setup.options,
      fetchImpl: async (url, options) => { bodies.push(options.body); return streamResponse(sse(content('I could not log in.'))); }
    });
    assert.equal(result.status, 'done');
    assert.equal(setup.events.at(-1).decision, decision);
    assert.match(bodies[0], /Not set yet: TWITTER_AUTH_TOKEN, TWITTER_CT0/);
    assert.match(bodies[0], /did not provide it/);
    assert.equal(setup.credentialControl.answer('11111111-2222', 'saved').answered, false, 'a question that is over cannot be answered');
  }
});

test('a tool the model uses by itself: it asks for the login with request_credentials, waits for the window, and goes on', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: 'timeline\n' }) });
  const setup = askingSetup({ answer: 'saved' });
  const bodies = [];
  let round = 0;
  await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(), ...setup.options,
    fetchImpl: async (url, options) => {
      bodies.push(options.body);
      round += 1;
      if (round === 1) return streamResponse(sse(toolCall('c1', 'request_credentials', { tool: 'twitter-cli' })));
      if (round === 2) return streamResponse(sse(toolCall('c2', 'run_command', { command: 'twitter feed' })));
      return streamResponse(sse(content('Done.')));
    }
  });
  assert.match(bodies[0], /"request_credentials"/, 'offered to the model');
  assert.deepEqual(setup.events.map((event) => event.event), ['ask', 'answer']);
  assert.match(bodies[1], /The user provided the login for twitter-cli/);
  assert.equal(host.record.commands.find((entry) => entry.line === 'twitter feed').env.TWITTER_CT0, SAVED.TWITTER_CT0);
});

test('request_credentials is not offered when nothing the model may use by itself is missing a login', async () => {
  const host = fakeCliHost();
  const bodies = [];
  await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(),
    credentials: { values: async () => SAVED }, credentialControl: { answer: null }, onLive: () => {},
    fetchImpl: async (url, options) => { bodies.push(options.body); return streamResponse(sse(content('Hi.'))); }
  });
  assert.doesNotMatch(bodies[0], /request_credentials/);
});

test('a credential store that fails does not end the reply: the tool is told its credentials are not set', async () => {
  const host = fakeCliHost();
  const problems = [];
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(),
    credentials: { values: async () => { throw new Error('database down'); } },
    onProblem: (what) => problems.push(what), onLive: () => {}, fetchImpl: callsCommand('twitter feed')
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(problems, ['credentials_failed']);
});

test('a tool that could not be installed is told with the result of the next command, and the others go on', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? { stderr: 'ERROR: No matching distribution\n', error: 'The command exited with code 1.' } : { stdout: 'x\n' }) });
  const bodies = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'csvkit' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(), onLive: () => {},
    fetchImpl: async (url, options) => { bodies.push(options.body); round += 1; return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { command: 'csvstat a.csv' })) : sse(content('It is not installed.'))); }
  });
  assert.equal(result.status, 'done');
  assert.match(bodies[1], /csvkit could not be installed \(ERROR: No matching distribution\)/);
});

test('what the proxy asks the person goes to the page as an event, and the person\'s answer reaches the sandbox that asked', async () => {
  const ask = { stage: 'net', event: 'ask', id: 'ask000000000001', host: 'x.com', port: 443, waitMs: 600000 };
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: 'ok\n', progress: [ask, { stage: 'net', event: 'answer', id: ask.id, decision: 'once' }] }) });
  const events = [];
  const netControl = { answer: null };
  await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli' }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(), netControl,
    credentials: { values: async () => ({}) },
    onLive: (event) => { if (event.ev) events.push(event.ev); }, fetchImpl: callsCommand('twitter feed')
  });
  const heard = events.filter((event) => event.type === 'net');
  assert.deepEqual(heard.map((event) => [event.event, event.id, event.host, event.port, event.decision]), [['ask', ask.id, 'x.com', 443, ''], ['answer', ask.id, '', 0, 'once']]);
  assert.equal(typeof netControl.answer, 'function', 'the run manager has the way to answer');
  assert.deepEqual(await netControl.answer(ask.id, 'always'), { answered: true });
  assert.deepEqual(host.record.answers, [[ask.id, 'always']]);
});

test('what the person chose with "@" is told to the model as chosen, what it may use by itself as not chosen, with the rule to leave it alone for ordinary requests', async () => {
  const bodies = [];
  const run = async (cli) => {
    bodies.length = 0;
    await executeReply({
      spec: specFor({ cli }), secrets, userId: USER, sandboxHost: fakeCliHost(), files: fakeFiles(), onLive: () => {},
      fetchImpl: async (url, options) => { bodies.push(options.body); return streamResponse(sse(content('Hello.'))); }
    });
    return bodies[0];
  };
  const chosen = await run([{ id: 'officecli', chosen: true }]);
  assert.match(chosen, /The user chose this CLI tool for this message with \\"@\\": OfficeCLI/);
  assert.doesNotMatch(chosen, /did NOT choose/);
  const own = await run([{ id: 'ffmpeg', chosen: false }, { id: 'yt-dlp', chosen: false }]);
  assert.match(own, /did NOT choose any for this message: FFmpeg, yt-dlp/);
  assert.match(own, /use no CLI tool and do not call run_command/);
  assert.doesNotMatch(own, /The user chose/, 'the words that pushed the model to use every tool are gone');
  const mixed = await run([{ id: 'officecli', chosen: true }, { id: 'ffmpeg', chosen: false }]);
  assert.match(mixed, /Also available, but NOT chosen for this message: FFmpeg/);
});

test('a Python tool is installed when a command first uses it, once, and not for a reply that only has it among its tools', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: 'ok\n' }) });
  let round = 0;
  await executeReply({
    spec: specFor({ cli: [{ id: 'csvkit', chosen: false }, { id: 'twitter-cli', chosen: false }, { id: 'ffmpeg', chosen: false }] }),
    secrets, userId: USER, sandboxHost: host, files: fakeFiles(), credentials: { values: async () => ({}) }, onLive: () => {},
    fetchImpl: async () => {
      round += 1;
      if (round === 1) return streamResponse(sse(toolCall('c1', 'run_command', { command: 'ffmpeg -version' })));
      if (round === 2) return streamResponse(sse(toolCall('c2', 'run_command', { command: 'cd /output && csvcut -n /input/a.csv | head' })));
      if (round === 3) return streamResponse(sse(toolCall('c3', 'run_command', { command: 'csvstat /input/a.csv' })));
      return streamResponse(sse(content('Done.')));
    }
  });
  const lines = host.record.commands.map((command) => command.line);
  assert.equal(lines.filter((line) => line.startsWith('pip install')).length, 1, 'csvkit once; twitter-cli never');
  assert.match(lines.find((line) => line.startsWith('pip install')), /csvkit==/);
  assert.deepEqual(lines.map((line) => line.split(' ')[0]), ['ffmpeg', 'pip', 'cd', 'csvstat'], 'installed right before the first command that uses it');
});

test('the time spent waiting for the person to enter a login is not counted: the reply\'s clock is set back, pages are told, the time limit is given back', async () => {
  const host = fakeCliHost({ commandFor: (line) => (line.startsWith('pip install') ? {} : { stdout: 'timeline\n' }) });
  let clock = 1_000_000;
  const setup = askingSetup({ answer: 'saved' });
  const live = [];
  const paused = [];
  const originalOnLive = setup.options.onLive;
  setup.options.onLive = (event) => {
    live.push(event);
    // The person takes a minute and a half to type: the clock of the server moves while the reply waits.
    if (event.ev?.type === 'credential' && event.ev.event === 'ask') clock += 90_000;
    originalOnLive(event);
  };
  let round = 0;
  const result = await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli', chosen: true }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(), ...setup.options,
    now: () => clock,
    onPaused: (ms) => paused.push(ms),
    fetchImpl: async () => { round += 1; return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { command: 'twitter feed' })) : sse(content('Here it is.'))); }
  });
  assert.deepEqual(paused, [90_000]);
  const set = live.filter((event) => typeof event.tm === 'number');
  assert.deepEqual(set.map((event) => event.tm), [0], 'the reply had gone on for no time when it began waiting, and still has not');
  assert.ok(live.indexOf(set[0]) < live.findIndex((event) => event.ev?.event === 'answer'), 'pages hear the new clock before the answer');
  assert.equal(result.run.elapsedMs, 0, 'the record of the reply leaves the wait out too');
});


test('a Python tool comes from the host\'s cache of it: asked for once, with the package and version of the store, and no install runs in the sandbox', async () => {
  const host = fakeCliHost({ pip: 'cached', commandFor: (line) => ({ stdout: line.startsWith('pip install') ? '' : 'timeline\n' }) });
  let round = 0;
  await executeReply({
    spec: specFor({ cli: [{ id: 'twitter-cli', chosen: true }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(),
    credentials: { values: async () => ({ TWITTER_AUTH_TOKEN: 'tok_value_123456', TWITTER_CT0: 'ct0_value_123456' }) }, onLive: () => {},
    fetchImpl: async () => { round += 1; return streamResponse(round <= 2 ? sse(toolCall(`c${round}`, 'run_command', { command: 'twitter feed' })) : sse(content('Done.'))); }
  });
  assert.deepEqual(host.record.mountedPip, [{ id: 'twitter-cli', pip: { package: 'twitter-cli', version: '0.8.5', command: 'twitter', commands: ['twitter'] } }], 'once for two commands');
  assert.equal(host.record.commands.some((command) => command.line.startsWith('pip install')), false, 'nothing is installed inside the sandbox');
  assert.equal(host.record.commands.filter((command) => command.line === 'twitter feed').length, 2);
});

test('a Python tool the host cannot give (no wheel, the host unreachable) is installed inside the sandbox as before, and the reply goes on', async () => {
  for (const pip of ['failed', 'throws']) {
    const host = fakeCliHost({ pip, commandFor: (line) => ({ stdout: line.startsWith('pip install') ? '' : 'timeline\n' }) });
    let round = 0;
    const result = await executeReply({
      spec: specFor({ cli: [{ id: 'twitter-cli', chosen: true }] }), secrets, userId: USER, sandboxHost: host, files: fakeFiles(),
      credentials: { values: async () => ({ TWITTER_AUTH_TOKEN: 'tok_value_123456', TWITTER_CT0: 'ct0_value_123456' }) }, onLive: () => {},
      fetchImpl: async () => { round += 1; return streamResponse(round === 1 ? sse(toolCall('c1', 'run_command', { command: 'twitter feed' })) : sse(content('Done.'))); }
    });
    assert.equal(result.status, 'done', pip);
    assert.equal(host.record.mountedPip.length, 1, pip);
    assert.equal(host.record.commands.filter((command) => command.line.startsWith('pip install')).length, 1, `${pip}: the old way`);
  }
});

// ----- skills with scripts in the sandbox (docs/superpowers/specs/2026-10-09-skills-design.md, §14.3)
const SKILL_FILES = [
  { path: 'references/format.md', size: 8, kind: 'text', bytes: new TextEncoder().encode('# Format') },
  { path: 'scripts/summary.py', size: 14, kind: 'script', bytes: new TextEncoder().encode('print("summary")') }
];
const skillRow = { name: 'sales-report', body: 'Run scripts/summary.py.', files: SKILL_FILES.map(({ path, size, kind }) => ({ path, size, kind })) };
function skillHost(record) {
  return {
    configured: true,
    getSandbox: () => ({
      prepare: async () => { record.order.push('prepare'); return {}; },
      clear: async () => ({}),
      mount: async () => { record.order.push('mount'); return {}; },
      mountSkills: async (skills) => { record.order.push('skills'); record.mounts.push(skills); if (record.failMount) throw new Error('host said no'); return { mounted: skills.map((skill) => ({ name: skill.name })) }; },
      run: async () => ({ stdout: { text: 'ok\n', dropped: 0 }, stderr: { text: '', dropped: 0 }, error: '', elapsedMs: 10, files: [], skippedFiles: [] }),
      dispose: async () => {}
    })
  };
}
const skillReply = async ({ rounds, record, skillsSpec = [{ name: 'sales-report', description: 'Builds the sales report.', files: true }], skills, problems = [] }) => {
  let round = 0;
  const bodies = [];
  const result = await executeReply({
    spec: specFor({ skills: skillsSpec }),
    secrets,
    userId: USER,
    sandboxHost: skillHost(record),
    files: fakeFiles(),
    skills: skills || { body: async (userId, name) => (name === 'sales-report' ? skillRow : null), files: async (userId, name) => (name === 'sales-report' ? SKILL_FILES : null), readFile: async () => ({ ok: false, reason: 'failed' }) },
    onProblem: (name, error) => problems.push([name, String(error?.message || '')]),
    fetchImpl: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      const next = rounds[round];
      round += 1;
      return streamResponse(next || sse(content('Done.')));
    }
  });
  return { result, bodies };
};

test('a skill with scripts loaded before any Python: its folder goes into the sandbox when the sandbox is made, and the model is told it can run the scripts there', async () => {
  const record = { order: [], mounts: [] };
  const { result, bodies } = await skillReply({
    record,
    rounds: [
      sse(toolCall('c1', 'load_skill', { name: 'sales-report' })),
      sse(toolCall('c2', 'run_python', { title: 'Run it', code: 'print("ok")' }))
    ]
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(record.order, ['prepare', 'mount', 'skills'], 'put in after the input files, when the sandbox is made');
  assert.equal(record.mounts.length, 1);
  assert.equal(record.mounts[0][0].name, 'sales-report');
  assert.deepEqual(record.mounts[0][0].files.map((file) => [file.path, Buffer.from(file.data, 'base64').toString()]), [['references/format.md', '# Format'], ['scripts/summary.py', 'print("summary")']], 'every file of the skill, as base64');
  assert.match(JSON.stringify(bodies[1].messages), /in \/skills\/sales-report\/: run one with run_command or from Python/);
});

test('a skill loaded after the sandbox exists is put in at once, with every skill loaded so far', async () => {
  const record = { order: [], mounts: [] };
  const { bodies } = await skillReply({
    record,
    rounds: [
      sse(toolCall('c1', 'run_python', { title: 'First', code: 'print(1)' })),
      sse(toolCall('c2', 'load_skill', { name: 'sales-report' }))
    ]
  });
  assert.deepEqual(record.order, ['prepare', 'mount', 'skills'], 'the sandbox first, then the skill when it was loaded');
  assert.deepEqual(record.mounts[0].map((skill) => skill.name), ['sales-report']);
  assert.match(JSON.stringify(bodies.at(-1).messages), /\/skills\/sales-report\//);
});

test('a skill asked for with "/" that has scripts is in the sandbox from the start, though the model never loads it', async () => {
  const record = { order: [], mounts: [] };
  const { result } = await skillReply({
    record,
    skillsSpec: [{ name: 'sales-report', description: 'Builds the sales report.', files: true, given: true }],
    rounds: [sse(toolCall('c1', 'run_python', { title: 'Run it', code: 'print("ok")' }))]
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(record.order, ['prepare', 'mount', 'skills']);
  assert.equal(record.mounts[0][0].name, 'sales-report');
});

test('a skill without a script, or whose folder cannot be had or put in, is loaded with the words that its scripts cannot be run', async () => {
  const noScript = { name: 'notes-only', body: 'Read the notes.', files: [{ path: 'references/a.md', size: 1, kind: 'text' }] };
  const record1 = { order: [], mounts: [] };
  const first = await skillReply({
    record: record1,
    skillsSpec: [{ name: 'notes-only', description: 'Notes.', files: true }],
    skills: { body: async () => noScript, files: async () => [{ path: 'references/a.md', size: 1, kind: 'text', bytes: new Uint8Array([97]) }], readFile: async () => ({ ok: true, text: 'a' }) },
    rounds: [sse(toolCall('c1', 'load_skill', { name: 'notes-only' })), sse(toolCall('c2', 'run_python', { title: 'x', code: 'print(1)' }))]
  });
  assert.deepEqual(record1.mounts, [], 'nothing to put in for a skill without a script');
  assert.doesNotMatch(JSON.stringify(first.bodies[1].messages), /\/skills\/notes-only/);

  // The folder cannot be had (the zip is gone).
  const record2 = { order: [], mounts: [] };
  const second = await skillReply({
    record: record2,
    skills: { body: async () => skillRow, files: async () => null, readFile: async () => ({ ok: false, reason: 'failed' }) },
    rounds: [sse(toolCall('c1', 'load_skill', { name: 'sales-report' })), sse(toolCall('c2', 'run_python', { title: 'x', code: 'print(1)' }))]
  });
  assert.deepEqual(record2.mounts, []);
  assert.match(JSON.stringify(second.bodies[1].messages), /The scripts cannot be run in this reply/);

  // The host refuses it: the reply goes on, the model is told, the log is.
  const record3 = { order: [], mounts: [], failMount: true };
  const problems = [];
  const third = await skillReply({
    record: record3,
    problems,
    rounds: [sse(toolCall('c0', 'run_python', { title: 'x', code: 'print(1)' })), sse(toolCall('c1', 'load_skill', { name: 'sales-report' }))]
  });
  assert.equal(third.result.status, 'done');
  assert.match(JSON.stringify(third.bodies.at(-1).messages), /The scripts cannot be run in this reply/);
  assert.deepEqual(problems.map(([name]) => name), ['skill_folder_failed']);
});

test('a reply with Python may also use a connector: the same tools, and the question about a tool is a card in the steps', async () => {
  const live = [];
  const called = [];
  const control = { answer: null };
  const connectors = {
    forRun: async () => [{ id: 'linear', name: 'Linear', tools: [{ name: 'create_issue', description: 'Creates an issue.', inputSchema: { type: 'object' }, kind: 'write', state: 'ask' }] }],
    clientFor: () => ({ callTool: async (name, args) => { called.push([name, args]); return { text: 'created ENG-2', isError: false, images: 0 }; }, close: async () => {} }),
    setPermissions: async () => {}
  };
  let round = 0;
  const bodies = [];
  const result = await executeReply({
    spec: specFor({ connectors: true }),
    secrets,
    userId: USER,
    sandboxHost: skillHost({ order: [], mounts: [] }),
    files: fakeFiles(),
    connectors,
    connectorControl: control,
    onLive: (event) => {
      live.push(event);
      if (event.ev?.event === 'ask') setImmediate(() => control.answer(event.ev.id, 'once'));
    },
    fetchImpl: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('c1', 'connector_call', { connector: 'linear', tool: 'create_issue', arguments_json: '{"title":"A"}' })) : sse(content('Filed.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(called, [['create_issue', { title: 'A' }]]);
  assert.match(JSON.stringify(bodies[1].messages), /created ENG-2/);
  const events = live.map((event) => event.ev).filter((event) => event?.type === 'connector').map((event) => event.event);
  assert.deepEqual(events, ['call', 'ask', 'answer']);
});

// ----- The web for Python (docs/superpowers/specs/2026-10-24-sandbox-network-design.md)

async function replyWithNet(net) {
  const host = fakeCliHost();
  const bodies = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ net }),
    secrets,
    userId: USER,
    sandboxHost: host,
    files: fakeFiles(),
    fetchImpl: async (url, options) => {
      bodies.push(JSON.parse(options.body));
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'run_python', { title: 'Fetch', code: 'print(1)' })) : sse(content('Done.')));
    }
  });
  return { host, bodies, result };
}

test('Python has the web through the sandbox\'s proxy with no command tool at all: the sites are mounted at the start, and the model is told what to expect', async () => {
  const { host, bodies, result } = await replyWithNet({ mode: 'new', rules: { 'example.org': 'deny' } });
  assert.equal(result.status, 'done');
  assert.deepEqual(host.record.mountedCli, []);
  assert.equal(host.record.net.mode, 'new');
  assert.equal(host.record.net.rules['example.org'], 'deny', 'the person\'s rule is kept');
  assert.equal(host.record.net.rules['pypi.org'], 'allow', 'the sites tools are made of are allowed at first');
  const system = bodies[0].messages[0].content;
  assert.match(system, /Network: your Python can reach the web only through a filter/);
  assert.match(system, /"pip", "install"/);
  assert.match(system, /do not try to build it/);
  assert.match(system, /Save what you download in \/tmp or \/work, never in \/output/);
  assert.match(system, /Keep working files .* in \/tmp or \/work, never in \/output, and delete any scratch file/);
  assert.match(JSON.stringify(bodies[0].tools), /a filter that asks the user about each new site/);
});

test('with the web switched off there is no proxy, and the model is told it has none', async () => {
  const { host, bodies } = await replyWithNet({ mode: 'new', rules: {}, enabled: false });
  assert.equal(host.record.mountedCli, null, 'nothing was mounted');
  assert.equal(host.record.net, null);
  const system = bodies[0].messages[0].content;
  assert.match(system, /No network access and no pip\/micropip installs/);
  assert.doesNotMatch(system, /through a filter/);
  assert.doesNotMatch(JSON.stringify(bodies[0].tools), /filter/);
});

test('a sandbox that cannot give the proxy leaves the reply with Python and no web, and the log is told', async () => {
  const host = fakeCliHost({ failMount: 'The host is old.' });
  const problems = [];
  let round = 0;
  const result = await executeReply({
    spec: specFor({ net: { mode: 'new', rules: {} } }),
    secrets,
    userId: USER,
    sandboxHost: host,
    files: fakeFiles(),
    onProblem: (code) => problems.push(code),
    fetchImpl: async () => {
      round += 1;
      return streamResponse(round === 1 ? sse(toolCall('call_1', 'run_python', { title: 'Fetch', code: 'print(1)' })) : sse(content('Answer.')));
    }
  });
  assert.equal(result.status, 'done');
  assert.ok(problems.includes('sandbox_net_failed'));
});

test('the person ends the browser (the cross of its card) in the middle of the reply: the browser is closed, the reply goes on, the model is told what to do, and the record says it was ended', async () => {
  let round = 0;
  let open = true;
  const requests = [];
  const live = [];
  const browserControl = { answer: null, end: null };
  const browser = {
    mayUse: async () => true,
    maxActions: 0,
    sessions: {
      current: () => (open ? { sessionId: 'b00000001', conversationId: '123e4567-e89b-12d3-a456-426614174000' } : null),
      open: async () => { open = true; return { sessionId: 'b00000001' }; },
      waitReady: async () => ({ state: 'ready' }),
      action: async (id, userId, action) => (action.type === 'navigate' ? { ok: true, url: 'https://shop.example/', title: 'Shop' } : { ok: true }),
      close: async () => { open = false; return true; }
    }
  };
  const result = await executeReply({
    spec: specFor({ browser: true }),
    secrets,
    userId: USER,
    sandboxHost: fakeHost([]),
    files: fakeFiles(),
    browser,
    browserControl,
    onLive: (event) => live.push(event),
    fetchImpl: async (url, options) => {
      requests.push(JSON.parse(options.body));
      round += 1;
      if (round === 1) return streamResponse(sse(toolCall('call_1', 'browser_open', { url: 'https://shop.example/' })));
      if (round === 2) {
        // The person presses the cross while the model is thinking about its next step, and the model still asks for the browser.
        assert.equal(await browserControl.end(), true);
        return streamResponse(sse(toolCall('call_2', 'browser_snapshot', {})));
      }
      return streamResponse(sse(content('You ended the browser. Here is what I found.')));
    }
  });
  assert.equal(result.status, 'done', 'the reply was not stopped');
  assert.equal(open, false, 'the browser is closed');
  assert.match(JSON.stringify(requests[2].messages), /ended the browser themselves/, 'the model is told what happened');
  assert.match(result.parts[0].text, /You ended the browser\. Here is what I found\./);
  const lifted = liftSandboxRunBlock(result.parts[0].text);
  assert.equal(lifted.run.browser.end, 'cancelled');
  const events = live.map((event) => event.ev).filter((event) => event?.type === 'browser').map((event) => event.event);
  assert.ok(events.includes('ended'));
  assert.ok(!events.includes('failed'));
});

test('a stop does not wait for a browser that was still starting: the reply ends at once and the browser is let go in the background', async () => {
  const controller = new AbortController();
  const browser = {
    mayUse: async () => true,
    maxActions: 0,
    sessions: {
      current: () => null,
      open: () => new Promise(() => {}), // the host never answers
      waitReady: async () => ({ state: 'ready' }),
      action: async () => ({ ok: true }),
      close: async () => true,
      discard: async () => true
    }
  };
  const began = Date.now();
  const result = await Promise.race([
    executeReply({
      spec: specFor({ browser: true }),
      secrets,
      userId: USER,
      sandboxHost: fakeHost([]),
      files: fakeFiles(),
      browser,
      signal: controller.signal,
      fetchImpl: async () => { controller.abort('stopped'); return streamResponse(sse(content('Half an answer'))); }
    }),
    new Promise((resolve) => setTimeout(() => resolve('hung'), 4000))
  ]);
  assert.notEqual(result, 'hung', 'the reply did not wait for the host');
  assert.ok(Date.now() - began < 3000);
});
