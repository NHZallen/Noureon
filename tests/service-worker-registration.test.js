import assert from 'node:assert/strict';
import test from 'node:test';

import { lookForNewVersions, registerServiceWorker } from '../src/pwa/register-service-worker.js';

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

test('a new version is looked for when the person comes back to the page, at most every quarter of an hour, and a failed look is no error', async () => {
  let clock = 0;
  let looks = 0;
  let onVisible;
  const page = { visibilityState: 'visible', addEventListener: (type, listener) => { if (type === 'visibilitychange') onVisible = listener; } };
  lookForNewVersions({ update: async () => { looks += 1; throw new Error('offline'); } }, { windowTarget: { document: page, setInterval() {} }, now: () => clock });
  onVisible();
  assert.equal(looks, 0, 'the page has just opened');
  clock = 16 * 60_000;
  page.visibilityState = 'hidden';
  onVisible();
  assert.equal(looks, 0);
  page.visibilityState = 'visible';
  onVisible();
  onVisible();
  assert.equal(looks, 1);
  await flushMicrotasks();
  assert.doesNotThrow(() => lookForNewVersions({ scope: '/' }, { windowTarget: { document: page } }));
});
