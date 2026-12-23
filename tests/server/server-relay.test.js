// The relay to OpenCode Go and NVIDIA (server/relay.js) and the page's fetch that uses it (src/shared/run-record/relay.js), over a real connection.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { createLogger } from '../../server/log.js';
import { createRelay, RELAY_LIMITS } from '../../server/relay.js';
import { RELAY_HEADER, createRelayFetch } from '../../src/shared/run-record/relay.js';

const ORIGIN = 'https://noureon.com';
const KEY = 'oc_sk_person_key';
const encode = (text) => new TextEncoder().encode(text);

const listen = async (handler, run) => {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
};
async function withServer(service, run) {
  const lines = [];
  const asked = [];
  const config = loadConfig({ SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon' });
  const fetchImpl = async (url, options) => { asked.push({ url: String(url), ...options }); return service(url, options); };
  return listen(createApp({ config, fetchImpl, log: createLogger((line) => lines.push(line)) }), (base) => run({ base, asked, lines }));
}
const ask = (base, path, { body = '{"model":"m","messages":[]}', headers = {}, ...rest } = {}) => fetch(`${base}${path}`, { method: 'POST', headers: { Origin: ORIGIN, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...headers }, body, ...rest });

test('a request goes to the service as it is, with the key and the id of the conversation, and the answer comes back as it is, piece by piece', async () => {
  let sendRest;
  const service = async () => new Response(new ReadableStream({
    async start(controller) {
      controller.enqueue(encode('data: one\n\n'));
      await new Promise((resolve) => { sendRest = resolve; });
      controller.enqueue(encode('data: two\n\n'));
      controller.close();
    }
  }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  await withServer(service, async ({ base, asked, lines }) => {
    const response = await ask(base, '/v1/relay/opencode?format=messages', { headers: { 'x-opencode-session': 'conv-1' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get(RELAY_HEADER), '1');
    assert.equal(response.headers.get('access-control-allow-origin'), ORIGIN);
    assert.match(response.headers.get('access-control-expose-headers'), new RegExp(RELAY_HEADER));
    const reader = response.body.getReader();
    assert.equal(new TextDecoder().decode((await reader.read()).value), 'data: one\n\n', 'the first piece is here before the second is written');
    sendRest();
    assert.equal(new TextDecoder().decode((await reader.read()).value), 'data: two\n\n');
    assert.equal((await reader.read()).done, true);
    assert.equal(asked[0].url, 'https://opencode.ai/inference/go/v1/messages');
    assert.equal(asked[0].headers.Authorization, `Bearer ${KEY}`);
    assert.equal(asked[0].headers['x-opencode-session'], 'conv-1');
    assert.equal(asked[0].body, '{"model":"m","messages":[]}');
    assert.equal(lines.join('\n').includes(KEY) || lines.join('\n').includes('messages":'), false, 'neither the key nor the words are in the log');
  });
});

test('NVIDIA has its own address, and an error of the service comes back as the service said it', async () => {
  await withServer(async () => new Response('{"error":{"message":"no credits"}}', { status: 402, headers: { 'content-type': 'application/json' } }), async ({ base, asked }) => {
    const response = await ask(base, '/v1/relay/nvidia');
    assert.equal(response.status, 402);
    assert.equal(response.headers.get(RELAY_HEADER), '1');
    assert.equal((await response.json()).error.message, 'no credits');
    assert.equal(asked[0].url, 'https://integrate.api.nvidia.com/v1/chat/completions');
  });
});

test('nothing is asked of a service for another site, without a key, for another address or with a request that is too large', async () => {
  await withServer(async () => new Response('{}'), async ({ base, asked }) => {
    const preflight = await fetch(`${base}/v1/relay/opencode`, { method: 'OPTIONS', headers: { Origin: ORIGIN } });
    assert.match(preflight.headers.get('access-control-allow-headers'), /x-opencode-session/);
    assert.equal((await ask(base, '/v1/relay/opencode', { headers: { Origin: 'https://evil.example' } })).status, 403);
    assert.equal((await fetch(`${base}/v1/relay/nvidia`, { method: 'POST', headers: { Origin: ORIGIN }, body: '{}' })).status, 401);
    assert.equal((await ask(base, '/v1/relay/other')).status, 404);
    assert.equal((await ask(base, '/v1/relay/constructor')).status, 404);
    const large = await ask(base, '/v1/relay/nvidia', { body: Buffer.alloc(RELAY_LIMITS.maxBytes + 1, 32) }).catch(() => null);
    if (large) assert.equal(large.status, 413);
    assert.equal(asked.length, 0);
  });
});

const small = (limits, fetchImpl) => {
  const relay = createRelay({ fetchImpl, allowedOrigins: [ORIGIN], limits: { ...RELAY_LIMITS, ...limits } });
  return (request, response) => relay(request, response, { url: new URL(request.url, 'http://local'), address: request.headers['x-from'] || 'a', origin: request.headers.origin, corsHeaders: {}, securityHeaders: {} });
};

test('one address may ask so often and have so many open; another one is not held up by it', async () => {
  await listen(small({ perMinute: 2 }, async () => new Response('{}')), async (base) => {
    assert.deepEqual([(await ask(base, '/v1/relay/nvidia')).status, (await ask(base, '/v1/relay/nvidia')).status, (await ask(base, '/v1/relay/nvidia')).status], [200, 200, 429]);
    assert.equal((await ask(base, '/v1/relay/nvidia', { headers: { 'x-from': 'b' } })).status, 200);
  });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await listen(small({ openPerAddress: 1 }, async () => { await held; return new Response('{}'); }), async (base) => {
    const first = ask(base, '/v1/relay/nvidia');
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal((await ask(base, '/v1/relay/nvidia')).status, 429);
    release();
    assert.equal((await first).status, 200);
    assert.equal((await ask(base, '/v1/relay/nvidia')).status, 200, 'the place is free again');
  });
});

test('the page going away stops the service; an answer that breaks off or falls silent is cut, never ended as if it were whole', async () => {
  let stopped;
  const gone = new Promise((resolve) => { stopped = resolve; });
  const hanging = (options) => new Response(new ReadableStream({ start(controller) { controller.enqueue(encode('data: 1\n\n')); options.signal.addEventListener('abort', () => { stopped(); controller.error(options.signal.reason); }); } }));
  await listen(small({}, async (url, options) => hanging(options)), async (base) => {
    const controller = new AbortController();
    const response = await ask(base, '/v1/relay/nvidia', { signal: controller.signal });
    await response.body.getReader().read();
    controller.abort();
    await gone;
  });
  for (const [limits, service] of [
    [{ silentMs: 40 }, async (url, options) => hanging(options)],
    [{ totalMs: 40 }, async (url, options) => hanging(options)],
    [{}, async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(encode('data: 1\n\n')); }, pull(controller) { setTimeout(() => controller.error(new Error('reset')), 10); return new Promise(() => {}); } }))]
  ]) {
    await listen(small(limits, service), async (base) => {
      const response = await ask(base, '/v1/relay/nvidia');
      await assert.rejects(response.text());
    });
  }
  await listen(small({}, async () => { throw new Error('offline'); }), async (base) => assert.equal((await ask(base, '/v1/relay/nvidia')).status, 502));
});

test('a page asks our server, and the web host\'s function when the server cannot be reached or refuses; anything else goes where it says', async () => {
  const run = async (answer, input = '/api/opencode-chat?format=chat', init = { method: 'POST', body: '{}' }) => {
    const asked = [];
    const relayed = createRelayFetch({ serverUrl: 'https://api.example', fetchImpl: async (url) => { asked.push(url); return String(url).startsWith('https://api.example') ? answer() : new Response('from the function'); } });
    const text = await relayed(input, init).then((response) => response.text(), (error) => error.name);
    return [asked, text];
  };
  const own = () => new Response('from the service', { status: 402, headers: { [RELAY_HEADER]: '1' } });
  assert.deepEqual(await run(own), [['https://api.example/v1/relay/opencode?format=chat'], 'from the service'], 'an error of the service is not asked a second time');
  assert.deepEqual(await run(own, '/api/nvidia-chat'), [['https://api.example/v1/relay/nvidia'], 'from the service']);
  for (const answer of [() => { throw new TypeError('Failed to fetch'); }, () => new Response('{}', { status: 429 }), () => new Response('{}', { status: 404 })]) {
    assert.deepEqual(await run(answer), [['https://api.example/v1/relay/opencode?format=chat', '/api/opencode-chat?format=chat'], 'from the function']);
  }
  const stopped = AbortSignal.abort();
  assert.deepEqual(await run(() => { throw stopped.reason; }, '/api/nvidia-chat', { signal: stopped }), [['https://api.example/v1/relay/nvidia'], 'AbortError'], 'a stop is a stop');
  assert.deepEqual((await run(own, 'https://openrouter.ai/api/v1/chat/completions'))[0], ['https://openrouter.ai/api/v1/chat/completions']);
});

test('a page that leaves while it is sent what is written so far does not stop the server, and its place is given back', async () => {
  let watching = 0;
  const runs = {
    isLive: () => true,
    watch: ({ send, close }) => {
      watching += 1;
      send({ snapshot: true });
      close();
      send({ late: true });
      let left = false;
      return () => { if (!left) watching -= 1; left = true; };
    }
  };
  const config = loadConfig({ SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon' });
  const fetchImpl = async () => new Response(JSON.stringify({ id: '123e4567-e89b-12d3-a456-426614174000' }));
  await listen(createApp({ config, fetchImpl, runs, log: createLogger(() => {}) }), async (base) => {
    const response = await fetch(`${base}/v1/runs/123e4567-e89b-12d3-a456-426614174000/stream`, { headers: { Authorization: 'Bearer good-token-good-token-good-token' } });
    assert.equal(await response.text(), 'data: {"snapshot":true}\n\n');
    assert.equal(watching, 0);
    assert.equal((await fetch(`${base}/healthz`)).status, 200);
  });
});
