import assert from 'node:assert/strict';
import test from 'node:test';

import { registerServiceWorker } from '../src/pwa/register-service-worker.js';

const flushMicrotasks = () => new Promise(resolve => setTimeout(resolve, 0));

function createHarness(readyState) {
  const calls = [];
  const listeners = new Map();
  const serviceWorker = {
    register: async path => {
      calls.push(['register', path]);
      return { scope: '/' };
    },
    addEventListener: (type, listener) => listeners.set(type, listener)
  };
  const windowTarget = {
    document: { readyState },
    addEventListener(type, listener, options) {
      calls.push(['listen', type, options]);
      listeners.set(type, listener);
    },
    location: { reload() {} }
  };
  const logger = { log() {}, warn() {}, info() {} };
  return {
    calls,
    listeners,
    serviceWorker,
    windowTarget,
    navigatorTarget: { serviceWorker },
    logger
  };
}

test('service worker registers immediately when runtime startup finishes after window load', async () => {
  const harness = createHarness('complete');

  registerServiceWorker(harness);
  await flushMicrotasks();

  assert.deepEqual(harness.calls, [['register', '/service-worker.js']]);
  assert.equal(harness.listeners.get('message'), undefined, 'a new version says nothing');
});

test('service worker waits for load exactly once when the document is not complete', async () => {
  const harness = createHarness('interactive');

  registerServiceWorker(harness);
  assert.deepEqual(harness.calls, [['listen', 'load', { once: true }]]);

  await harness.listeners.get('load')();
  assert.deepEqual(harness.calls, [
    ['listen', 'load', { once: true }],
    ['register', '/service-worker.js']
  ]);
});

test('service worker registration stays disabled in development or unsupported browsers', () => {
  const developmentHarness = createHarness('complete');
  registerServiceWorker({ ...developmentHarness, development: true });
  assert.deepEqual(developmentHarness.calls, []);

  const unsupportedHarness = createHarness('complete');
  registerServiceWorker({
    ...unsupportedHarness,
    navigatorTarget: {},
    development: false
  });
  assert.deepEqual(unsupportedHarness.calls, []);
});

test('the page tells the worker which files of the build it has loaded, so they are there without a connection the next time', async () => {
  const harness = createHarness('complete');
  const sent = [];
  harness.serviceWorker.ready = Promise.resolve({ active: { postMessage: (message) => sent.push(message) } });
  harness.windowTarget.setTimeout = (work) => work();
  harness.windowTarget.performance = { getEntriesByType: () => ['https://noureon.test/assets/a-Ab12_cd3.js', 'https://noureon.test/assets/a-Ab12_cd3.js', 'https://noureon.test/assets/a-Ab12_cd3.css', 'https://noureon.test/logo.png', 'https://api.example/x.js'].map((name) => ({ name })) };
  registerServiceWorker(harness);
  await flushMicrotasks();
  assert.deepEqual(sent, [{ type: 'KEEP_ASSETS', urls: ['https://noureon.test/assets/a-Ab12_cd3.js', 'https://noureon.test/assets/a-Ab12_cd3.css'] }]);
});
