import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

import { stampServiceWorker } from '../scripts/stamp-service-worker.mjs';

const serviceWorkerUrl = new URL('../public/service-worker.js', import.meta.url);

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createResponse(label, { ok = true, contentType = 'text/html', jsonValue = {}, textValue = '' } = {}) {
  return {
    label,
    ok,
    headers: { get: name => name.toLowerCase() === 'content-type' ? contentType : null },
    clone() { return createResponse(`${label}:clone`, { ok, contentType, jsonValue, textValue }); },
    async json() { return jsonValue; },
    async text() { return textValue; }
  };
}

async function createHarness({
  fetchImpl,
  cacheMatches = new Map(),
  cacheNames = [],
  currentCacheMatches = new Map([['/__noureon-shell-ready__', createResponse('precache-shell')]]),
  keptUrls = []
} = {}) {
  const source = await readFile(serviceWorkerUrl, 'utf8');
  const handlers = new Map();
  const timers = [];
  const cachePuts = [];
  const cacheAddAll = [];
  const cacheDeletes = [];
  const clientMessages = [];
  const fetchCalls = [];
  const cache = {
    addAll: async paths => { cacheAddAll.push([...paths]); },
    match: async key => currentCacheMatches.get(key),
    keys: async () => keptUrls.map(url => ({ url })),
    put: async (key, response) => { cachePuts.push([key, response]); }
  };
  const caches = {
    open: async () => cache,
    match: async key => cacheMatches.get(typeof key === 'string' ? key : key.url),
    keys: async () => [...cacheNames],
    delete: async name => { cacheDeletes.push(name); return true; }
  };
  const self = {
    location: { origin: 'https://noureon.test' },
    addEventListener(type, handler) { handlers.set(type, handler); },
    skipWaiting() { this.skipWaitingCalls = (this.skipWaitingCalls || 0) + 1; },
    clients: {
      claim: async () => {},
      matchAll: async () => [{ postMessage: message => clientMessages.push(message) }]
    }
  };
  const context = vm.createContext({
    URL,
    Symbol,
    Promise,
    console: { warn() {} },
    self,
    caches,
    fetch: request => {
      fetchCalls.push(request);
      return fetchImpl ? fetchImpl(request) : Promise.resolve(createResponse('network'));
    },
    setTimeout(callback, delay) {
      const timer = { callback, delay, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimeout(timer) {
      if (timer) timer.cleared = true;
    }
  });
  vm.runInContext(source, context, { filename: serviceWorkerUrl.pathname });
  return { handlers, timers, cachePuts, cacheAddAll, cacheDeletes, clientMessages, fetchCalls, self };
}

function createFetchEvent(url, {
  method = 'GET',
  mode = 'cors',
  headers = []
} = {}) {
  const pendingTasks = [];
  const request = {
    url,
    method,
    mode,
    headers: { has: name => headers.some(header => header.toLowerCase() === name.toLowerCase()) }
  };
  return {
    request,
    pendingTasks,
    response: null,
    respondWith(value) { this.response = Promise.resolve(value); },
    waitUntil(value) { pendingTasks.push(Promise.resolve(value)); }
  };
}

test('navigation timeout returns the cached shell while the successful network HTML revalidates it', async () => {
  const network = deferred();
  const cachedShell = createResponse('cached-shell');
  const harness = await createHarness({
    fetchImpl: () => network.promise,
    cacheMatches: new Map([['/', cachedShell]])
  });
  const event = createFetchEvent('https://noureon.test/chat', { mode: 'navigate' });

  harness.handlers.get('fetch')(event);
  assert.equal(harness.fetchCalls.length, 1);
  assert.equal(harness.timers.length, 1);
  assert.equal(harness.timers[0].delay, 2500);

  harness.timers[0].callback();
  assert.equal(await event.response, cachedShell);

  network.resolve(createResponse('fresh-html'));
  await Promise.all(event.pendingTasks);
  assert.equal(harness.cachePuts.length, 1);
  assert.equal(harness.cachePuts[0][0], '/');
  assert.equal(harness.cachePuts[0][1].label, 'fresh-html:clone');
});

test('fast navigation returns the network response and refreshes the cached shell', async () => {
  const fresh = createResponse('fresh-html');
  const harness = await createHarness({ fetchImpl: async () => fresh });
  const event = createFetchEvent('https://noureon.test/', { mode: 'navigate' });

  harness.handlers.get('fetch')(event);

  assert.equal(await event.response, fresh);
  await Promise.all(event.pendingTasks);
  assert.equal(harness.timers[0].cleared, true);
  assert.equal(harness.cachePuts[0][0], '/');
});

test('a fast server error falls back to the cached application shell', async () => {
  const cachedShell = createResponse('cached-shell');
  const harness = await createHarness({
    fetchImpl: async () => createResponse('server-error', { ok: false }),
    cacheMatches: new Map([['/', cachedShell]])
  });
  const event = createFetchEvent('https://noureon.test/', { mode: 'navigate' });

  harness.handlers.get('fetch')(event);

  assert.equal(await event.response, cachedShell);
});

test('API, authenticated, and Supabase requests bypass the service worker cache', async () => {
  const harness = await createHarness();
  const events = [
    createFetchEvent('https://noureon.test/api/tavily-search'),
    createFetchEvent('https://noureon.test/assets/private-data.json', { headers: ['Authorization'] }),
    createFetchEvent('https://project.supabase.co/rest/v1/workspace_messages'),
    createFetchEvent('https://noureon.test/auth/v1/token')
  ];

  for (const event of events) {
    harness.handlers.get('fetch')(event);
    assert.equal(event.response, null);
  }
  assert.equal(harness.fetchCalls.length, 0);
});

test('hashed same-origin assets remain cache-first', async () => {
  const requestUrl = 'https://noureon.test/assets/index-Ab12_cd3.js';
  const cachedAsset = createResponse('cached-asset', { contentType: 'text/javascript' });
  const harness = await createHarness({ cacheMatches: new Map([[requestUrl, cachedAsset]]) });
  const event = createFetchEvent(requestUrl);

  harness.handlers.get('fetch')(event);

  assert.equal(await event.response, cachedAsset);
  assert.equal(harness.fetchCalls.length, 0);
});

test('the non-hashed mhchem startup dependency remains explicitly cache-first', async () => {
  const requestUrl = 'https://noureon.test/vendor/mhchem.min.js';
  const cachedAsset = createResponse('cached-mhchem', { contentType: 'text/javascript' });
  const harness = await createHarness({ cacheMatches: new Map([[requestUrl, cachedAsset]]) });
  const event = createFetchEvent(requestUrl);

  harness.handlers.get('fetch')(event);

  assert.equal(await event.response, cachedAsset);
  assert.equal(harness.fetchCalls.length, 0);
});

test('a missing hashed asset is fetched once and stored in the current version cache', async () => {
  const requestUrl = 'https://noureon.test/assets/index-Ab12_cd3.js';
  const fetchedAsset = createResponse('fetched-asset', { contentType: 'text/javascript' });
  const harness = await createHarness({ fetchImpl: async () => fetchedAsset });
  const event = createFetchEvent(requestUrl);

  harness.handlers.get('fetch')(event);

  assert.equal(await event.response, fetchedAsset);
  await Promise.all(event.pendingTasks);
  assert.equal(harness.fetchCalls.length, 1);
  assert.equal(harness.cachePuts.length, 1);
  assert.equal(harness.cachePuts[0][0], event.request);
  assert.equal(harness.cachePuts[0][1].label, 'fetched-asset:clone');
});

test('activation keeps the cache of the version before (pages may still be open from it), removes the older ones, and says nothing to the person', async () => {
  const harness = await createHarness({
    cacheNames: ['noureon-cache-v24', 'noureon-cache-1a2b', 'noureon-cache-0f9e', 'noureon-cache-__BUILD_ID__', 'another-app-cache']
  });
  const completion = [];

  harness.handlers.get('activate')({ waitUntil: value => completion.push(Promise.resolve(value)) });
  await Promise.all(completion);

  assert.deepEqual(harness.cacheDeletes, ['noureon-cache-v24', 'noureon-cache-1a2b']);
  assert.deepEqual(harness.clientMessages, []);
});

test('activation retains the previous Noureon cache when the new shell was not precached', async () => {
  const harness = await createHarness({
    cacheNames: ['noureon-cache-1a2b', 'noureon-cache-0f9e', 'noureon-cache-__BUILD_ID__'],
    currentCacheMatches: new Map()
  });
  const completion = [];

  harness.handlers.get('activate')({ waitUntil: value => completion.push(Promise.resolve(value)) });
  await Promise.all(completion);

  assert.deepEqual(harness.cacheDeletes, []);
  assert.deepEqual(harness.clientMessages, []);
});

test('install fetches only what the application starts with; the parts that are opened later are kept when they are used', async () => {
  const manifest = {
    'index.html': {
      file: 'assets/index-Ab12_cd3.js',
      css: ['assets/index-Zx98_yw7.css'],
      assets: ['assets/ui-font-Aa12_bb3.woff2'],
      imports: ['_vendor.js'],
      dynamicImports: ['src/cloud.js'],
      isEntry: true
    },
    '_vendor.js': { file: 'assets/vendor-Mn34_op5.js', imports: ['index.html'] },
    'src/cloud.js': { file: 'assets/cloud-Qw12_er3.js' }
  };
  const harness = await createHarness({
    fetchImpl: async request => String(request).includes('/build-manifest.json')
      ? createResponse('manifest', { contentType: 'application/json', jsonValue: manifest })
      : createResponse('shell', { textValue: '<main data-startup-skeleton data-app-files="/assets/chat-app-Ty12_ui3.js /assets/chat-app-Ty12_ui3.css https://evil.example/x.js" aria-label="">' })
  });
  const completion = [];

  harness.handlers.get('install')({ waitUntil: value => completion.push(Promise.resolve(value)) });
  await Promise.all(completion);

  assert.equal(harness.self.skipWaitingCalls, 1);
  assert.ok(harness.cacheAddAll[0].includes('/assets/chat-app-Ty12_ui3.js') && harness.cacheAddAll[0].includes('/assets/chat-app-Ty12_ui3.css'), 'the files the page names: the first visit after a new version finds them here');
  assert.equal(harness.cacheAddAll[0].some((path) => path.includes('evil')), false);
  assert.ok(harness.cacheAddAll[0].includes('/assets/index-Ab12_cd3.js'));
  assert.ok(harness.cacheAddAll[0].includes('/assets/index-Zx98_yw7.css'));
  assert.ok(harness.cacheAddAll[0].includes('/assets/vendor-Mn34_op5.js'));
  assert.equal(harness.cacheAddAll[0].includes('/assets/cloud-Qw12_er3.js'), false);
  assert.equal(harness.cacheAddAll[0].includes('/assets/ui-font-Aa12_bb3.woff2'), false);
  assert.ok(harness.cachePuts.some(([key]) => key === '/__noureon-shell-ready__'));
});

test('the small files the page waits for are kept once their address has the mark of the build, and the words of the languages this device uses are fetched ahead', async () => {
  const shell = '<script src="/theme-init.js?v=0123456789"></script><link rel="stylesheet" href="/home.css?v=abcdef0123" /><img src="/logo.png?v=0123456789" /><main data-startup-skeleton data-app-files="/assets/a-Ab12_cd3.js" data-app-texts="en=/assets/texts-en-Nn12_cd3.js zh-TW=/assets/texts-zh-TW-Nn12_cd3.js">';
  const harness = await createHarness({
    cacheNames: ['noureon-cache-before'], keptUrls: ['https://noureon.test/assets/texts-zh-TW-Oo12_cd3.js', 'https://noureon.test/'],
    fetchImpl: async request => String(request).includes('/build-manifest.json') ? createResponse('manifest', { jsonValue: {} }) : createResponse('shell', { textValue: shell }),
    cacheMatches: new Map([['https://noureon.test/theme-init.js?v=0123456789', createResponse('kept')]])
  });
  const completion = [];
  harness.handlers.get('install')({ waitUntil: value => completion.push(Promise.resolve(value)) });
  await Promise.all(completion);
  for (const path of ['/theme-init.js?v=0123456789', '/home.css?v=abcdef0123', '/assets/texts-zh-TW-Nn12_cd3.js']) assert.ok(harness.cacheAddAll[0].includes(path), path);
  assert.equal(harness.cacheAddAll[0].some(path => path.includes('texts-en') || path.includes('logo.png?')), false);

  const asked = harness.fetchCalls.length;
  const marked = createFetchEvent('https://noureon.test/theme-init.js?v=0123456789');
  harness.handlers.get('fetch')(marked);
  assert.equal((await marked.response).label, 'kept');
  assert.equal(harness.fetchCalls.length, asked);
  const plain = createFetchEvent('https://noureon.test/theme-init.js');
  harness.handlers.get('fetch')(plain);
  assert.equal(plain.response, null, 'without the mark the file may be another one the next time: the network answers');
});

test('a navigation to a public page (terms, privacy, updates) goes to the network alone and never replaces the cached shell', async () => {
  const harness = await createHarness({ fetchImpl: async () => createResponse('terms-html') });
  for (const path of ['/terms', '/privacy', '/updates', '/terms/']) {
    const event = createFetchEvent(`https://noureon.test${path}`, { mode: 'navigate' });
    harness.handlers.get('fetch')(event);
    await Promise.all(event.pendingTasks);
    assert.equal(event.response, null, `${path} is not answered by the worker`);
  }
  assert.equal(harness.cachePuts.length, 0, 'nothing is stored as the shell');
  assert.equal(harness.fetchCalls.length, 0);
  const app = createFetchEvent('https://noureon.test/cli', { mode: 'navigate' });
  harness.handlers.get('fetch')(app);
  await Promise.all(app.pendingTasks);
  assert.ok(app.response, 'an application address is still answered by the worker');
  assert.equal(harness.cachePuts.length, 1);
});

test('the files a page has loaded are kept for the next visit: each once, only the ones of the build', async () => {
  const kept = 'https://noureon.test/assets/texts-fr-C_9wtLx8.js';
  const harness = await createHarness({
    fetchImpl: async () => createResponse('asset', { contentType: 'text/javascript' }),
    cacheMatches: new Map([['/assets/index-Ab12_cd3.js', createResponse('there')]])
  });
  const completion = [];
  harness.handlers.get('message')({
    data: { type: 'KEEP_ASSETS', urls: [kept, 'https://noureon.test/assets/index-Ab12_cd3.js', 'https://evil.test/assets/x-Ab12_cd3.js', 'https://noureon.test/api/x', 'not an address::'] },
    waitUntil: value => completion.push(Promise.resolve(value))
  });
  await Promise.all(completion);
  assert.deepEqual(harness.fetchCalls, ['/assets/texts-fr-C_9wtLx8.js']);
  assert.deepEqual(harness.cachePuts.map(([key]) => key), ['/assets/texts-fr-C_9wtLx8.js']);
  harness.handlers.get('message')({ data: null, waitUntil: () => { throw new Error('nothing to do'); } });
});

test('the build gives the worker a mark of its own, which changes with the files of the build and stays without a change', async () => {
  const source = await readFile(serviceWorkerUrl, 'utf8');
  const first = stampServiceWorker(source, '{"a":1}');
  assert.match(first.id, /^[0-9a-f]{12}$/);
  assert.ok(first.worker.includes(`const BUILD_ID = '${first.id}';`));
  assert.equal(stampServiceWorker(source, '{"a":1}').id, first.id);
  assert.notEqual(stampServiceWorker(source, '{"a":2}').id, first.id);
  assert.throws(() => stampServiceWorker('no place', '{}'), /no place/);
});
