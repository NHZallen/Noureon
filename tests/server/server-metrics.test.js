import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { createMetrics, routeLabel } from '../../server/metrics.js';

const TOKEN = 'm'.repeat(32);
const env = { SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon', SOURCE_COMMIT: 'abc123' };

test('the route of a request is its shape: ids, hashes and numbers do not make a line each', () => {
  assert.equal(routeLabel('post', '/v1/runs/123e4567-e89b-12d3-a456-426614174000/stop'), 'POST /v1/runs/:id/stop');
  assert.equal(routeLabel('GET', '/v1/projects/123e4567-e89b-12d3-a456-426614174000/assets/' + 'a'.repeat(64)), 'GET /v1/projects/:id/assets/:id');
  assert.equal(routeLabel('GET', '/v1/page/12'), 'GET /v1/page/:id');
  assert.equal(routeLabel(undefined, undefined), 'GET /');
  assert.ok(routeLabel('GET', `/${'x'.repeat(500)}`).length <= 130);
});

test('requests are counted by route and status class, times go into buckets, errors are counted, and the picture stays bounded', () => {
  const metrics = createMetrics();
  metrics.recordRequest({ route: 'GET /healthz', status: 200, ms: 3 });
  metrics.recordRequest({ route: 'GET /healthz', status: 200, ms: 700 });
  metrics.recordRequest({ route: 'POST /v1/runs', status: 429, ms: 20 });
  metrics.recordError('request_failed');
  const text = metrics.render();
  assert.match(text, /noureon_requests_total\{route="GET \/healthz",status="2xx"\} 2/);
  assert.match(text, /noureon_requests_total\{route="POST \/v1\/runs",status="4xx"\} 1/);
  assert.match(text, /noureon_request_duration_ms_bucket\{route="GET \/healthz",le="10"\} 1/);
  assert.match(text, /noureon_request_duration_ms_bucket\{route="GET \/healthz",le="1000"\} 2/);
  assert.match(text, /noureon_request_duration_ms_count\{route="GET \/healthz"\} 2/);
  assert.match(text, /noureon_errors_total\{kind="request_failed"\} 1/);
  for (let index = 0; index < 1000; index += 1) metrics.recordRequest({ route: `GET /r${index}`, status: 200, ms: 1 });
  assert.ok(Object.keys(metrics.snapshot().requests).length <= 400);
  assert.match(metrics.render(), /noureon_metrics_dropped_series_total [1-9]/);
  assert.equal(createMetrics().render().includes('undefined'), false);
});

async function withApp(extraEnv, run) {
  const config = loadConfig({ ...env, ...extraEnv });
  const metrics = createMetrics();
  const server = createServer(createApp({ config, metrics, log: () => {} }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(`http://127.0.0.1:${server.address().port}`, metrics);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('/metricsz does not exist without a token, and answers only the one who holds it', async () => {
  await withApp({}, async (base) => {
    assert.equal((await fetch(`${base}/metricsz`)).status, 404);
  });
  await withApp({ METRICS_TOKEN: TOKEN }, async (base) => {
    await fetch(`${base}/healthz`);
    assert.equal((await fetch(`${base}/metricsz`)).status, 401);
    assert.equal((await fetch(`${base}/metricsz`, { headers: { Authorization: 'Bearer wrong-wrong-wrong-wrong-wrong' } })).status, 401);
    const response = await fetch(`${base}/metricsz`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/plain/);
    const text = await response.text();
    assert.match(text, /noureon_requests_total\{route="GET \/healthz",status="2xx"\} 1/);
    assert.ok(!text.includes(TOKEN), 'the token is never in the numbers');
  });
});

test('a token that is too short is refused at the start', () => {
  assert.throws(() => loadConfig({ ...env, METRICS_TOKEN: 'short' }), /METRICS_TOKEN/);
});

test('the routes that answer a question read their bodies by one schema: the same answers, the same refusals', async () => {
  const { BODIES } = await import('../../server/route-bodies.js');
  const { parse } = await import('../../src/app/runtime/utils/schema.js');
  assert.deepEqual(parse(BODIES.permissionAnswer, { askId: 'ask-12345678', decision: 'deny', more: 1 }), { ok: true, value: { askId: 'ask-12345678', decision: 'deny' } });
  for (const bad of [null, [], { askId: 'short', decision: 'once' }, { askId: 'ask-12345678', decision: 'saved' }, { askId: 'ask-12345678' }]) assert.equal(parse(BODIES.permissionAnswer, bad).ok, false, JSON.stringify(bad));
  assert.equal(parse(BODIES.credentialAnswer, { askId: 'ask-12345678', decision: 'saved' }).ok, true);
  assert.equal(parse(BODIES.imageAnswer, { askId: 'ask-12345678', answer: 'x'.repeat(321) }).ok, false);
  assert.equal(parse(BODIES.councilMember, { modelId: '' }).ok, false);
});

test('/healthz says which process answered when it was given a name', async () => {
  const config = loadConfig(env);
  const server = createServer(createApp({ config, instance: 'ab12cd34', log: () => {} }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const body = await (await fetch(`http://127.0.0.1:${server.address().port}/healthz`)).json();
    assert.equal(body.instance, 'ab12cd34');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  await withApp({}, async (base) => assert.equal('instance' in (await (await fetch(`${base}/healthz`)).json()), false));
});
