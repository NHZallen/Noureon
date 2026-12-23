import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';

import { createCloudAssetTransport, createSizedCache, isMissingAssetError } from '../src/app/sync/cloud-assets.js';

function createFixture() {
  const remoteFiles = new Map();
  const localFiles = new Map();
  const downloadCounts = new Map();
  const bucket = {
    async upload(path, blob) {
      if (remoteFiles.has(path)) return { error: { statusCode: '409', message: 'already exists' } };
      remoteFiles.set(path, blob);
      return { error: null };
    },
    async download(path) {
      downloadCounts.set(path, (downloadCounts.get(path) || 0) + 1);
      return remoteFiles.has(path)
        ? { data: remoteFiles.get(path), error: null }
        : { data: null, error: new Error('missing') };
    }
  };
  return {
    remoteFiles,
    localFiles,
    downloadCounts,
    supabase: { storage: { from: () => bucket } },
    storage: {
      getItem: async key => localFiles.get(key) ?? null,
      setItem: async (key, value) => localFiles.set(key, value)
    }
  };
}

async function sha256Hex(bytes) {
  const digest = await webcrypto.subtle.digest('SHA-256', Uint8Array.from(bytes));
  return [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

test('cloud assets externalize and restore data URLs and inline attachment bytes', async () => {
  const fixture = createFixture();
  const transport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto
  });
  const value = {
    avatarUrl: 'data:image/png;base64,AQID',
    part: { mimeType: 'application/pdf', data: 'BAUG' }
  };

  const cloudValue = await transport.externalize(value);
  assert.equal(fixture.remoteFiles.size, 2);
  assert.ok(cloudValue.avatarUrl.__astraCloudAsset);
  assert.ok(cloudValue.part.data.__astraCloudAsset);
  assert.deepEqual(await transport.hydrate(cloudValue), value);
});

test('cloud assets reuse a persistent download cache across transport instances', async () => {
  const fixture = createFixture();
  const path = 'user-1/persisted-asset';
  fixture.remoteFiles.set(path, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }));
  const value = {
    part: {
      mimeType: 'image/png',
      data: { __astraCloudAsset: { path, mimeType: 'image/png', encoding: 'base64' } }
    }
  };
  const firstTransport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  assert.equal((await firstTransport.hydrate(value, { allowNetwork: true })).part.data, 'AQID');

  const secondTransport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto
  });
  const restored = await secondTransport.hydrate(value, { allowNetwork: false });

  assert.equal(restored.part.data, 'AQID');
  assert.equal(fixture.downloadCounts.get(path), 1);
});

test('cloud assets preserve uncached markers during cache-only hydration', async () => {
  const fixture = createFixture();
  const path = 'user-1/uncached-asset';
  fixture.remoteFiles.set(path, new Blob([new Uint8Array([4, 5, 6])], { type: 'image/png' }));
  const value = {
    part: {
      mimeType: 'image/png',
      data: { __astraCloudAsset: { path, mimeType: 'image/png', encoding: 'base64' } }
    }
  };
  const transport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  const hydrated = await transport.hydrate(value, { allowNetwork: false });

  assert.deepEqual(hydrated, value);
  assert.equal(fixture.downloadCounts.size, 0);
});

test('cloud assets hydrate only the requested conversation and report resolved markers', async () => {
  const fixture = createFixture();
  const activePath = 'user-1/active-conversation-asset';
  const inactivePath = 'user-1/inactive-conversation-asset';
  fixture.remoteFiles.set(activePath, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }));
  fixture.remoteFiles.set(inactivePath, new Blob([new Uint8Array([4, 5, 6])], { type: 'image/png' }));
  const activeConversation = {
    id: 'active',
    messages: [{ parts: [{ inlineData: {
      mimeType: 'image/png',
      data: { __astraCloudAsset: { path: activePath, mimeType: 'image/png', encoding: 'base64' } }
    } }] }]
  };
  const transport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  const result = await transport.hydrateConversation(activeConversation);

  assert.equal(result.conversation.messages[0].parts[0].inlineData.data, 'AQID');
  assert.equal(result.resolvedCount, 1);
  assert.equal(fixture.downloadCounts.get(activePath), 1);
  assert.equal(fixture.downloadCounts.has(inactivePath), false);
});

test('cloud assets skip upload when the content hash already exists in Storage', async () => {
  const hash = await sha256Hex([1, 2, 3]);
  const calls = { lists: [], uploads: [] };
  const transport = createCloudAssetTransport({
    supabase: { storage: { from: () => ({
      async list(folder, options) {
        calls.lists.push({ folder, options });
        return { data: [{ name: hash }], error: null };
      },
      async upload(path) {
        calls.uploads.push(path);
        return { error: null };
      },
      async download() { return { data: null, error: new Error('not used') }; }
    }) } },
    storage: { getItem: async () => null, setItem: async () => {} },
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  const cloudValue = await transport.externalize({
    part: { mimeType: 'image/png', data: 'AQID' }
  });

  assert.equal(calls.lists.length, 1);
  assert.equal(calls.lists[0].folder, 'user-1');
  assert.deepEqual(calls.uploads, []);
  assert.equal(cloudValue.part.data.__astraCloudAsset.path, `user-1/${hash}`);
});

test('cloud assets share one paginated existing-object index across concurrent assets', async () => {
  const calls = { lists: [], uploads: [] };
  const firstPage = Array.from({ length: 1000 }, (_, index) => ({ name: `existing-${index}` }));
  const transport = createCloudAssetTransport({
    supabase: { storage: { from: () => ({
      async list(folder, options) {
        calls.lists.push({ folder, options });
        return options.offset === 0
          ? { data: firstPage, error: null }
          : { data: [], error: null };
      },
      async upload(path, _blob, options) {
        calls.uploads.push({ path, options });
        return { error: null };
      },
      async download() { return { data: null, error: new Error('not used') }; }
    }) } },
    storage: { getItem: async () => null, setItem: async () => {} },
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  await transport.externalize([
    { mimeType: 'image/png', data: 'AQID' },
    { mimeType: 'image/png', data: 'BAUG' }
  ]);

  assert.deepEqual(calls.lists.map(call => call.options.offset), [0, 1000]);
  assert.equal(calls.uploads.length, 2);
  assert.equal(calls.uploads.every(call => call.options.upsert === false), true);
});

test('cloud assets fall back to duplicate-safe upload when the object index fails', async () => {
  const uploads = [];
  const transport = createCloudAssetTransport({
    supabase: { storage: { from: () => ({
      async list() { return { data: null, error: new Error('list denied') }; },
      async upload(path) {
        uploads.push(path);
        return { error: { statusCode: '409', message: 'already exists' } };
      },
      async download() { return { data: null, error: new Error('not used') }; }
    }) } },
    storage: { getItem: async () => null, setItem: async () => {} },
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  const cloudValue = await transport.externalize({
    part: { mimeType: 'image/png', data: 'AQID' }
  });

  assert.equal(uploads.length, 1);
  assert.ok(cloudValue.part.data.__astraCloudAsset);
});

test('cloud assets prefer authenticated REST raw upload when Supabase session exists', async () => {
  const fixture = createFixture();
  let sdkUploadCalled = false;
  const requests = [];
  const transport = createCloudAssetTransport({
    ...fixture,
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'session-token' } }, error: null })
      },
      storage: {
        from: () => ({
          upload: async () => {
            sdkUploadCalled = true;
            return { error: null };
          },
          download: fixture.supabase.storage.from().download
        })
      }
    },
    userId: 'user-1',
    supabaseUrl: 'https://project.supabase.co',
    supabasePublishableKey: 'publishable-key',
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return new Response('', { status: 200 });
    },
    cryptoProvider: webcrypto
  });

  const cloudValue = await transport.externalize({
    part: { mimeType: 'image/png', data: 'AQID' }
  });

  assert.equal(sdkUploadCalled, false);
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /^https:\/\/project\.supabase\.co\/storage\/v1\/object\/user-assets\/user-1\//);
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.headers.apikey, 'publishable-key');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer session-token');
  assert.equal(requests[0].options.headers['content-type'], 'image/png');
  assert.equal(requests[0].options.headers['cache-control'], 'max-age=31536000, immutable');
  assert.equal(requests[0].options.headers['x-upsert'], 'false');
  assert.ok(requests[0].options.body instanceof Blob);
  assert.ok(cloudValue.part.data.__astraCloudAsset);
});

test('cloud assets use immutable metadata for SDK upload fallback', async () => {
  const fixture = createFixture();
  let uploadOptions = null;
  const transport = createCloudAssetTransport({
    ...fixture,
    supabase: {
      storage: {
        from: () => ({
          upload: async (_path, _blob, options) => {
            uploadOptions = options;
            return { error: null };
          },
          download: fixture.supabase.storage.from().download
        })
      }
    },
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  await transport.externalize({ part: { mimeType: 'image/png', data: 'AQID' } });

  assert.equal(uploadOptions.cacheControl, '31536000, immutable');
  assert.equal(uploadOptions.upsert, false);
});

test('cloud assets reuse existing Storage objects after duplicate raw upload failures', async () => {
  const fixture = createFixture();
  const downloads = [];
  const transport = createCloudAssetTransport({
    ...fixture,
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'session-token' } }, error: null })
      },
      storage: {
        from: () => ({
          upload: async () => assert.fail('raw upload should be used before SDK upload'),
          download: async (path) => {
            downloads.push(path);
            return { data: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), error: null };
          }
        })
      }
    },
    userId: 'user-1',
    supabaseUrl: 'https://project.supabase.co',
    supabasePublishableKey: 'publishable-key',
    fetchImpl: async () => new Response(JSON.stringify({
      code: '23505',
      message: 'duplicate key value violates unique constraint "bucketid_objname"'
    }), { status: 400 }),
    cryptoProvider: webcrypto
  });

  const cloudValue = await transport.externalize({
    part: { mimeType: 'image/png', data: 'AQID' }
  });

  assert.equal(downloads.length, 0);
  assert.ok(cloudValue.part.data.__astraCloudAsset);
});

test('cloud assets verify object existence before failing ambiguous raw upload errors', async () => {
  const fixture = createFixture();
  const listings = [];
  let rawUploads = 0;
  const transport = createCloudAssetTransport({
    ...fixture,
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'session-token' } }, error: null })
      },
      storage: {
        from: () => ({
          upload: async () => assert.fail('raw upload should be used before SDK upload'),
          download: async () => assert.fail('object existence checks must not download the body'),
          list: async (folder, options) => {
            listings.push({ folder, options });
            return Object.hasOwn(options, 'offset')
              ? { data: [], error: null }
              : { data: [{ name: options.search }], error: null };
          }
        })
      }
    },
    userId: 'user-1',
    supabaseUrl: 'https://project.supabase.co',
    supabasePublishableKey: 'publishable-key',
    fetchImpl: async () => {
      rawUploads += 1;
      return new Response('<html><body><h1>400 Bad Request</h1></body></html>', { status: 400 });
    },
    cryptoProvider: webcrypto
  });

  const cloudValue = await transport.externalize({
    part: { mimeType: 'image/png', data: 'AQID' }
  });

  assert.equal(rawUploads, 1);
  assert.equal(listings.length, 2);
  assert.equal(listings[0].folder, 'user-1');
  assert.equal(listings[0].options.offset, 0);
  assert.match(listings[1].options.search, /^[a-f0-9]{64}$/);
  assert.ok(cloudValue.part.data.__astraCloudAsset);
});

test('cloud assets do not create remote markers when authenticated REST upload fails', async () => {
  const fixture = createFixture();
  const transport = createCloudAssetTransport({
    ...fixture,
    supabase: {
      auth: {
        getSession: async () => ({ data: { session: { access_token: 'session-token' } }, error: null })
      },
      storage: fixture.supabase.storage
    },
    userId: 'user-1',
    supabaseUrl: 'https://project.supabase.co',
    supabasePublishableKey: 'publishable-key',
    fetchImpl: async () => new Response('<html><body><h1>400 Bad Request</h1></body></html>', { status: 400 }),
    cryptoProvider: webcrypto
  });

  await assert.rejects(
    () => transport.externalize({ part: { mimeType: 'image/png', data: 'AQID' } }),
    /400 Bad Request/
  );
});

test('cloud assets restore generated image blobs to their IndexedDB storage key', async () => {
  const fixture = createFixture();
  const storageKey = 'generatedImage:supabase:user-1:image-1';
  fixture.localFiles.set(storageKey, new Blob([new Uint8Array([7, 8, 9])], { type: 'image/webp' }));
  const transport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto
  });
  const localValue = { generatedImage: { id: 'image-1', storageKey, mediaType: 'image/webp' } };
  const cloudValue = await transport.externalize(localValue);

  assert.ok(cloudValue.generatedImage.cloudAsset.__astraCloudAsset);
  fixture.localFiles.delete(storageKey);
  const restored = await transport.hydrate(cloudValue);
  assert.equal('cloudAsset' in restored.generatedImage, false);
  assert.deepEqual(
    new Uint8Array(await fixture.localFiles.get(storageKey).arrayBuffer()),
    new Uint8Array([7, 8, 9])
  );
});

test('cloud assets prefer an existing generated image blob over Storage download', async () => {
  const fixture = createFixture();
  const storageKey = 'generatedImage:supabase:user-1:image-existing';
  fixture.localFiles.set(storageKey, new Blob([new Uint8Array([9, 8, 7])], { type: 'image/webp' }));
  const transport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto
  });
  const value = {
    generatedImage: {
      id: 'image-existing',
      storageKey,
      mediaType: 'image/webp',
      cloudAsset: {
        __astraCloudAsset: {
          path: 'user-1/generated-image-existing',
          mimeType: 'image/webp',
          encoding: 'blob'
        }
      }
    }
  };

  const hydrated = await transport.hydrate(value, { allowNetwork: true });

  assert.equal('cloudAsset' in hydrated.generatedImage, false);
  assert.equal(fixture.downloadCounts.size, 0);
});

test('missing cloud assets preserve their retry marker without retrying the same path in-session', async () => {
  const fixture = createFixture();
  const warnings = [];
  const transport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto,
    logger: { warn: (...args) => warnings.push(args) }
  });
  const value = {
    conversations: [{
      id: 'conversation-1',
      messages: [{ role: 'user', parts: [{ inlineData: {
        mimeType: 'image/png',
        data: { __astraCloudAsset: { path: 'user-1/missing', encoding: 'base64' } }
      } }] }]
    }]
  };

  const first = await transport.hydrate(value);
  const second = await transport.hydrate(value);

  assert.deepEqual(
    first.conversations[0].messages[0].parts[0].inlineData.data,
    value.conversations[0].messages[0].parts[0].inlineData.data
  );
  assert.deepEqual(
    second.conversations[0].messages[0].parts[0].inlineData.data,
    value.conversations[0].messages[0].parts[0].inlineData.data
  );
  assert.equal(warnings.length, 1);
  assert.equal(fixture.downloadCounts.get('user-1/missing'), 1);
});

test('missing generated image assets keep their cloud marker for a later retry', async () => {
  const fixture = createFixture();
  const transport = createCloudAssetTransport({
    ...fixture,
    userId: 'user-1',
    cryptoProvider: webcrypto,
    logger: { warn() {} }
  });
  const cloudAsset = {
    __astraCloudAsset: {
      path: 'user-1/missing-generated-image',
      mimeType: 'image/png',
      encoding: 'blob'
    }
  };
  const value = {
    conversations: [{
      id: 'conversation-1',
      messages: [{ role: 'model', parts: [{ generatedImage: {
        id: 'image-1',
        storageKey: 'generatedImage:supabase:user-1:image-1',
        cloudAsset
      } }] }]
    }]
  };

  const hydrated = await transport.hydrate(value);

  assert.deepEqual(
    hydrated.conversations[0].messages[0].parts[0].generatedImage.cloudAsset,
    cloudAsset
  );
  assert.equal(fixture.downloadCounts.get('user-1/missing-generated-image'), 1);
});

test('cloud assets that cannot get the list of kept files ask for each file before sending it, and do not ask for the list again at once', async () => {
  const kept = await sha256Hex([1, 2, 3]);
  const calls = { lists: 0, exists: [], uploads: [] };
  const transport = createCloudAssetTransport({
    supabase: { storage: { from: () => ({
      // Storage too slow to list (as on 2026-10-20: 544).
      async list() {
        calls.lists += 1;
        return { data: null, error: { statusCode: '544', message: 'timeout' } };
      },
      async exists(path) {
        calls.exists.push(path);
        return { data: path === `user-1/${kept}`, error: null };
      },
      async upload(path) {
        calls.uploads.push(path);
        return { error: null };
      },
      async download() { return { data: null, error: new Error('not used') }; }
    }) } },
    storage: { getItem: async () => null, setItem: async () => {} },
    userId: 'user-1',
    cryptoProvider: webcrypto
  });

  await transport.externalize({ part: { mimeType: 'image/png', data: 'AQID' } });
  await transport.externalize({ part: { mimeType: 'image/png', data: 'BAUG' } });

  assert.equal(calls.lists, 1, 'the list is not asked for again right after it failed');
  assert.equal(calls.exists.length, 2);
  assert.deepEqual(calls.uploads, [`user-1/${await sha256Hex([4, 5, 6])}`], 'only the file that is not kept is sent');
});

test('a file that could not be had just now is asked for again a little later; only one that is not there is given up for the visit', async () => {
  const fixture = createFixture();
  let clock = 0;
  let asked = 0;
  let answer = { data: null, error: { message: 'Internal error', status: 500 } };
  const supabase = { storage: { from: () => ({ download: async () => { asked += 1; if (answer instanceof Error) throw answer; return answer; } }) } };
  const transport = createCloudAssetTransport({ ...fixture, supabase, userId: 'user-1', cryptoProvider: webcrypto, now: () => clock, logger: { warn() {} } });
  const value = { mimeType: 'image/png', data: { __astraCloudAsset: { path: 'user-1/a', mimeType: 'image/png', encoding: 'base64' } } };
  assert.deepEqual(await transport.hydrate(value), value);
  await transport.hydrate(value);
  assert.equal(asked, 1, 'not again at once');
  clock = 61_000;
  answer = new TypeError('Failed to fetch');
  assert.deepEqual(await transport.hydrate(value), value, 'a connection that is lost is not an error of the sync');
  clock = 122_000;
  answer = { data: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), error: null };
  assert.equal((await transport.hydrate(value)).data, 'AQID');
  assert.equal(asked, 3);
  assert.deepEqual([isMissingAssetError({ status: 400, message: 'Object not found' }), isMissingAssetError({ statusCode: '404' }), isMissingAssetError({ status: 500, message: 'Internal' }), isMissingAssetError(new TypeError('Failed to fetch')), isMissingAssetError(null)], [true, true, false, false, false]);
});

test('what is remembered of the files has a limit: the one not used for longest goes first, and the newest always stays', () => {
  const cache = createSizedCache(10, (value) => value.length);
  cache.set('a', '1234');
  cache.set('b', '1234');
  assert.equal(cache.get('a'), '1234');
  cache.set('c', '1234');
  assert.deepEqual([cache.has('a'), cache.has('b'), cache.has('c'), cache.bytes], [true, false, true, 8]);
  cache.set('a', '12');
  assert.equal(cache.bytes, 6);
  cache.set('large', 'x'.repeat(50));
  assert.deepEqual([cache.has('large'), cache.has('a'), cache.bytes], [true, false, 50]);
});
