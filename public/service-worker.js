const CACHE_PREFIX = 'noureon-cache-';
// The build writes its own mark here (scripts/stamp-service-worker.mjs): every release has a cache of its own, made and cleaned up without anyone changing a number.
const BUILD_ID = '__BUILD_ID__';
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_ID}`;
const SHELL_READY_KEY = '/__noureon-shell-ready__';
const BUILD_MANIFEST_PATH = '/build-manifest.json';
const NAVIGATION_TIMEOUT_MS = 2500;
const NAVIGATION_TIMEOUT = Symbol('navigation-timeout');

const STATIC_ASSETS = [
  '/',
  '/manifest.json',
  '/logo-mark.webp',
  '/icon-192.png',
  '/vendor/mhchem.min.js'
];

const NETWORK_ONLY_PATH_PREFIXES = [
  '/api/',
  '/auth/',
  '/rest/v1/',
  '/realtime/v1/',
  '/storage/v1/',
  '/functions/v1/',
  '/graphql/v1/'
];

// The public pages (help, terms, privacy, updates) are plain HTML files, not the application. A navigation to one of them must go to the network
// alone: the worker stores every successful HTML navigation as the cached shell ('/'), and a terms page stored there would open in
// place of the application when the network is slow or away.
// The addresses of one language (/fr, /fr/help) are kept from the cache for the same reason: each is a page written in that language.
const PUBLIC_PAGE_PATHS = ['/help', '/terms', '/privacy', '/updates'];
const LANGUAGE_PAGE_PATH = /^\/(?:zh-tw|en|fr|ru|es)(?:\/(?:help|terms|privacy|updates))?$/;

function isPublicPageRequest(url) {
  const path = url.pathname.replace(/\/+$/, '');
  return PUBLIC_PAGE_PATHS.includes(path) || LANGUAGE_PAGE_PATH.test(path);
}

function pathMatchesPrefix(pathname, prefix) {
  const withoutTrailingSlash = prefix.slice(0, -1);
  return pathname === withoutTrailingSlash || pathname.startsWith(prefix);
}

function isNetworkOnlyRequest(request, url) {
  if (request.method !== 'GET' || url.origin !== self.location.origin) return true;
  if (NETWORK_ONLY_PATH_PREFIXES.some(prefix => pathMatchesPrefix(url.pathname, prefix))) return true;
  return Boolean(request.headers?.has('authorization') || request.headers?.has('apikey'));
}

// The small files the page waits for before it shows anything (the theme, the lines of the cover, home.css): the build writes a mark into their address (scripts/list-app-files.mjs), so each address is
// always the same file.
const MARKED_FILE = /^\/[\w-]+\.(?:js|css)\?v=[0-9a-f]{10}$/;

function isCacheableStaticAsset(url) {
  if (MARKED_FILE.test(url.pathname + url.search)) return true;
  if (STATIC_ASSETS.includes(url.pathname)) return true;
  return /^\/assets\/.+-[A-Za-z0-9_-]{6,}\.[A-Za-z0-9]+$/.test(url.pathname);
}

function isSuccessfulHtml(response) {
  return Boolean(
    response?.ok
    && response.headers?.get('content-type')?.toLowerCase().includes('text/html')
  );
}

// What is fetched on every device beforehand: the files the application starts with (the entry of the build and what it imports at once). Everything else, the languages, the libraries that read or make
// documents, speech to text, the update notes, is kept when it is first used (KEEP_ASSETS, and the cache-first path below): about 1 MB instead of 7. A part of the application that was never opened needs a
// connection the first time.
function collectStartAssets(manifest) {
  const entries = manifest || {};
  const assets = new Set();
  const seen = new Set();
  const add = (key) => {
    const entry = entries[key];
    if (!entry || seen.has(key)) return;
    seen.add(key);
    for (const path of [entry.file, ...(entry.css || [])]) if (/\.(?:js|css)$/i.test(path || '')) assets.add(`/${path.replace(/^\//, '')}`);
    for (const imported of entry.imports || []) add(imported);
  };
  for (const [key, entry] of Object.entries(entries)) if (entry?.isEntry) add(key);
  return [...assets];
}

// The files the application goes on with after that (the chat page and what it starts by itself): the build lists them in the page (scripts/list-app-files.mjs). They are fetched ahead too, so that the first visit
// after a new version finds them here and does not wait for them (Allen, 2026-12-24). The page has loaded most of them already: those come out of the browser's own cache.
function appFilesOfShell(html) {
  const listed = /\sdata-app-files="([^"]*)"/.exec(html);
  return listed ? listed[1].split(' ').filter(path => /^\/assets\/[\w.-]+$/.test(path)) : [];
}

const markedFilesOfShell = (html) => [...html.matchAll(/\s(?:src|href)="([^"]+)"/g)].map(match => match[1]).filter(path => MARKED_FILE.test(path));

// The words of the languages this device has used (they are in a cache of an earlier version): the new ones are fetched ahead too.
async function textFilesOfShell(html) {
  const listed = /\sdata-app-texts="([^"]*)"/.exec(html);
  if (!listed) return [];
  const used = new Set();
  for (const name of (await caches.keys()).filter(cacheName => cacheName.startsWith(CACHE_PREFIX))) {
    for (const request of await (await caches.open(name)).keys()) {
      const language = /\/assets\/texts-(zh-TW|en|fr|ru|es)-[\w-]{8}\.js$/.exec(request.url);
      if (language) used.add(language[1]);
    }
  }
  return listed[1].split(' ').map(pair => pair.split('=')).filter(([language, path]) => used.has(language) && /^\/assets\/[\w.-]+$/.test(path || '')).map(([, path]) => path);
}

async function precacheCurrentShell() {
  const cache = await caches.open(CACHE_NAME);
  const shellResponse = await fetch('/');
  if (!isSuccessfulHtml(shellResponse)) throw new Error('The current application shell is unavailable.');

  const manifestResponse = await fetch(BUILD_MANIFEST_PATH);
  if (!manifestResponse?.ok) throw new Error('The current build manifest is unavailable.');
  const shell = await shellResponse.clone().text();
  const buildAssets = new Set([...collectStartAssets(await manifestResponse.json()), ...appFilesOfShell(shell), ...markedFilesOfShell(shell), ...await textFilesOfShell(shell).catch(() => [])]);
  await cache.addAll([
    ...STATIC_ASSETS.filter(path => path !== '/'),
    ...buildAssets
  ]);
  await cache.put('/', shellResponse.clone());
  await cache.put(SHELL_READY_KEY, shellResponse.clone());
}

async function cacheNavigationResponse(response) {
  if (!isSuccessfulHtml(response)) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put('/', response.clone());
}

async function matchCachedShell() {
  const currentCache = await caches.open(CACHE_NAME);
  const currentRoot = await currentCache.match('/') || await currentCache.match('/index.html');
  if (currentRoot) return currentRoot;
  const root = await caches.match('/');
  return root || caches.match('/index.html');
}

async function networkFirstNavigation(event) {
  const networkResponse = fetch(event.request);
  event.waitUntil(
    networkResponse
      .then(response => cacheNavigationResponse(response))
      .catch(() => undefined)
  );

  let timeoutId;
  const timeout = new Promise(resolve => {
    timeoutId = setTimeout(() => resolve(NAVIGATION_TIMEOUT), NAVIGATION_TIMEOUT_MS);
  });

  try {
    const response = await Promise.race([networkResponse, timeout]);
    if (response !== NAVIGATION_TIMEOUT) {
      clearTimeout(timeoutId);
      if (!response?.ok) {
        const cached = await matchCachedShell();
        if (cached) return cached;
      }
      return response;
    }

    const cached = await matchCachedShell();
    if (cached) return cached;
    return await networkResponse;
  } catch (error) {
    clearTimeout(timeoutId);
    const cached = await matchCachedShell();
    if (cached) return cached;
    throw error;
  }
}

function cacheFirstStaticAsset(event) {
  const cachedResponse = caches.match(event.request);
  const networkResponse = cachedResponse.then(cached => (
    cached ? null : fetch(event.request)
  ));
  const response = Promise.all([cachedResponse, networkResponse])
    .then(([cached, fetched]) => cached || fetched);

  event.waitUntil(
    networkResponse
      .then(async fetched => {
        if (!fetched?.ok) return;
        const cache = await caches.open(CACHE_NAME);
        await cache.put(event.request, fetched.clone());
      })
      .catch(() => undefined)
  );
  return response;
}

// The page says what it has loaded (src/pwa/register-service-worker.js): kept for the next visit without a connection. Only files of this build's folder, each once.
async function keepAssets(urls) {
  const cache = await caches.open(CACHE_NAME);
  for (const address of (Array.isArray(urls) ? urls : []).slice(0, 400)) {
    try {
      const url = new URL(address, self.location.origin);
      if (url.origin !== self.location.origin || !url.pathname.startsWith('/assets/') || !isCacheableStaticAsset(url)) continue;
      if (await caches.match(url.pathname)) continue;
      const response = await fetch(url.pathname);
      if (response?.ok) await cache.put(url.pathname, response.clone());
    } catch {
      // Kept the next time it is used.
    }
  }
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'KEEP_ASSETS') event.waitUntil?.(keepAssets(event.data.urls));
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheCurrentShell()
      .then(() => self.skipWaiting())
      .catch((error) => {
        console.warn('Service Worker install retained the previous offline shell:', error);
        throw error;
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // The caches come in the order they were made: the one before this is kept for pages that are still open from the last version, the older ones go. (A cache whose shell did not arrive whole takes nothing away.)
    const staleCaches = (await caches.keys()).filter((cacheName) => cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME);
    const currentCache = await caches.open(CACHE_NAME);
    if (await currentCache.match(SHELL_READY_KEY)) await Promise.all(staleCaches.slice(0, -1).map((cacheName) => caches.delete(cacheName)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (isNetworkOnlyRequest(request, url)) return;

  // (The empty page the spaces run in has a policy of its own, and is no page of the app; so has the page in the side panel of the extension, whose headers must not be kept for the app nor the app's for it.)
  if (request.mode === 'navigate' && (isPublicPageRequest(url) || ['/space-frame.html', '/panel'].includes(url.pathname))) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(event));
    return;
  }

  if (!isCacheableStaticAsset(url)) return;

  event.respondWith(cacheFirstStaticAsset(event));
});
