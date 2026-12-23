const ASSET_MARKER = '__astraCloudAsset';
const DEFAULT_BUCKET = 'user-assets';
const ASSET_CACHE_PREFIX = 'noureon:cloud-asset-cache:v1:';

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function dataUrlToBlob(value) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(value);
  if (!match) return null;
  const mimeType = match[1] || 'application/octet-stream';
  const bytes = match[2]
    ? base64ToBytes(match[3])
    : new TextEncoder().encode(decodeURIComponent(match[3]));
  return new Blob([bytes], { type: mimeType });
}

async function blobToEncodedValue(blob, encoding) {
  const base64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
  return encoding === 'data-url' ? `data:${blob.type || 'application/octet-stream'};base64,${base64}` : base64;
}

async function sha256(blob, cryptoProvider) {
  const digest = await cryptoProvider.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function marker(path, mimeType, encoding) {
  return { [ASSET_MARKER]: { path, mimeType, encoding } };
}

function getMarker(value) {
  return value && typeof value === 'object' && value[ASSET_MARKER] ? value[ASSET_MARKER] : null;
}

function countAssetMarkers(value) {
  if (getMarker(value)) return 1;
  if (!value || typeof value !== 'object' || value instanceof Blob) return 0;
  const children = Array.isArray(value) ? value : Object.values(value);
  return children.reduce((total, child) => total + countAssetMarkers(child), 0);
}

function isBlobLike(value) {
  return value instanceof Blob || Boolean(value && typeof value.arrayBuffer === 'function' && typeof value.size === 'number');
}

function encodeStoragePath(path) {
  return String(path || '').split('/').map(segment => encodeURIComponent(segment)).join('/');
}

// How long a list of the kept files that could not be had is not asked for again.
const LIST_RETRY_MS = 30_000;
// How long a file that could not be had (the connection, the service) is not asked for again. A file that is not there is not asked for at all.
const DOWNLOAD_RETRY_MS = 60_000;
// What is remembered of the files that went through here, at most (each of the lists below on its own): the ones not used for longest go first. Without a limit a long visit kept every picture it had seen.
const CACHE_MAX_BYTES = 48 * 1024 * 1024;

/** A Map with a limit on the size of what it holds: `sizeOf(value, key)`; the least recently used go first (the newest always stays). */
export function createSizedCache(maxBytes, sizeOf) {
  const entries = new Map();
  let total = 0;
  const remove = (key) => {
    total -= entries.get(key).size;
    entries.delete(key);
  };
  return {
    has: (key) => entries.has(key),
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      if (entries.has(key)) remove(key);
      const size = Math.max(0, Number(sizeOf(value, key)) || 0);
      entries.set(key, { value, size });
      total += size;
      for (const oldest of entries.keys()) {
        if (total <= maxBytes || entries.size <= 1) break;
        remove(oldest);
      }
    },
    get bytes() { return total; }
  };
}

/** Whether Storage says the file is not there (and not that it could not be asked). */
export function isMissingAssetError(error) {
  return [error?.statusCode, error?.status].some((status) => String(status) === '404')
    || /not.?found|does not exist/i.test(`${error?.code || ''} ${error?.error || ''} ${error?.message || ''}`);
}

function getAssetCacheKey(userId, path) {
  return `${ASSET_CACHE_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(path)}`;
}

export function createCloudAssetTransport({
  supabase,
  storage,
  userId,
  bucket = DEFAULT_BUCKET,
  supabaseUrl = import.meta.env?.VITE_SUPABASE_URL?.trim() || '',
  supabasePublishableKey = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || '',
  fetchImpl = globalThis.fetch?.bind(globalThis),
  cryptoProvider = globalThis.crypto,
  now = Date.now,
  cacheMaxBytes = CACHE_MAX_BYTES,
  logger = console
} = {}) {
  const uploadedPaths = new Set();
  let existingObjectPathsPromise = null;
  const downloadedBlobs = createSizedCache(cacheMaxBytes, (blob) => blob?.size);
  // (Known by the whole text of the file: the text is what takes the room.)
  const dataUrlMarkers = createSizedCache(cacheMaxBytes, (_marker, text) => text.length);
  const base64Markers = createSizedCache(cacheMaxBytes, (_marker, text) => text.length);
  const generatedImageMarkers = new Map();
  const hydratedValues = createSizedCache(cacheMaxBytes, (value) => value.size);
  const restoredGeneratedImages = new Set();
  const unavailablePaths = new Set();
  const failedUntil = new Map();
  const pendingDownloads = new Map();
  const storageBucket = supabase.storage.from(bucket);
  const storageRestBaseUrl = String(supabaseUrl || '').replace(/\/$/, '');
  const canUseAuthenticatedStorageRest = Boolean(
    storageRestBaseUrl
    && supabasePublishableKey
    && fetchImpl
    && supabase?.auth?.getSession
  );

  async function loadExistingObjectPaths() {
    if (typeof storageBucket.list !== 'function') return null;
    const paths = new Set();
    const limit = 1000;
    let offset = 0;
    while (true) {
      const { data, error } = await storageBucket.list(userId, {
        limit,
        offset,
        sortBy: { column: 'name', order: 'asc' }
      });
      if (error || !Array.isArray(data)) return null;
      for (const item of data) {
        if (item?.name) paths.add(`${userId}/${item.name}`);
      }
      if (data.length < limit) return paths;
      offset += data.length;
    }
  }

  // The list of the files already kept: asked once, and asked again (not before LIST_RETRY_MS) when it could not be had, so one slow answer
  // of Storage (544) does not make the whole visit upload every file again (2026-10-20: 78 files sent whole, each refused as a duplicate).
  let existingObjectPathsFailedAt = 0;
  function getExistingObjectPaths() {
    if (existingObjectPathsPromise === null && existingObjectPathsFailedAt && Date.now() - existingObjectPathsFailedAt < LIST_RETRY_MS) {
      return Promise.resolve(null);
    }
    if (!existingObjectPathsPromise) {
      const promise = loadExistingObjectPaths().catch(() => null).then((paths) => {
        if (!paths && existingObjectPathsPromise === promise) {
          existingObjectPathsPromise = null;
          existingObjectPathsFailedAt = Date.now();
        }
        return paths;
      });
      existingObjectPathsPromise = promise;
    }
    return existingObjectPathsPromise;
  }

  // Without the list, whether one file is there is asked before it is sent (a request with no body, instead of the whole file).
  async function objectIsKept(path) {
    if (typeof storageBucket.exists !== 'function') return false;
    try {
      const { data } = await storageBucket.exists(path);
      return data === true;
    } catch {
      return false;
    }
  }

  function describeStorageError(error) {
    return {
      status: error?.statusCode || error?.status,
      code: error?.code || undefined,
      message: error?.message || String(error),
      details: error?.details || undefined
    };
  }

  async function getAccessToken() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const token = data?.session?.access_token;
    if (!token) {
      const missing = new Error('Supabase session is unavailable for Storage request.');
      missing.code = 'session_missing';
      throw missing;
    }
    return token;
  }

  async function storageRestError(response) {
    const text = await response.text().catch(() => '');
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch {}
    const error = new Error(json?.message || text || `HTTP ${response.status} error`);
    error.status = String(response.status);
    error.statusCode = String(response.status);
    error.code = json?.code || json?.error || undefined;
    error.details = json?.details || text || undefined;
    return error;
  }

  async function uploadObject(path, blob) {
    if (canUseAuthenticatedStorageRest) {
      const token = await getAccessToken();
      const response = await fetchImpl(
        `${storageRestBaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeStoragePath(path)}`,
        {
          method: 'POST',
          headers: {
            apikey: supabasePublishableKey,
            Authorization: `Bearer ${token}`,
            'content-type': blob.type || 'application/octet-stream',
            'cache-control': 'max-age=31536000, immutable',
            'x-upsert': 'false'
          },
          body: blob
        }
      );
      return response.ok ? { error: null } : { error: await storageRestError(response) };
    }
    return storageBucket.upload(path, blob, {
      cacheControl: '31536000, immutable',
      contentType: blob.type || 'application/octet-stream',
      upsert: false
    });
  }

  async function objectAlreadyExists(path) {
    if (typeof storageBucket.list !== 'function') return false;
    const segments = String(path || '').split('/');
    const filename = segments.pop();
    const folder = segments.join('/');
    if (!filename || !folder) return false;
    const { data, error } = await storageBucket.list(folder, {
      limit: 1,
      search: filename
    });
    return Boolean(!error && data?.some(item => item?.name === filename));
  }

  async function uploadBlob(blob, encoding) {
    const hash = await sha256(blob, cryptoProvider);
    const path = `${userId}/${hash}`;
    if (!uploadedPaths.has(path)) {
      const existingObjectPaths = await getExistingObjectPaths();
      if (!existingObjectPaths?.has(path) && !(existingObjectPaths === null && await objectIsKept(path))) {
        const { error } = await uploadObject(path, blob);
        const duplicate = error && (
          String(error.statusCode) === '409'
          || String(error.code) === '23505'
          || /already exists|duplicate|bucketid_objname/i.test(`${error.message || ''}\n${error.details || ''}`)
        );
        if (error && !duplicate && !(await objectAlreadyExists(path))) throw error;
        existingObjectPaths?.add(path);
      }
      uploadedPaths.add(path);
    }
    return marker(path, blob.type || 'application/octet-stream', encoding);
  }

  function normalizeDownloadedBlob(source, assetMarker) {
    if (!source) return null;
    return source.type ? source : new Blob([source], {
      type: assetMarker.mimeType || 'application/octet-stream'
    });
  }

  async function readPersistentBlob(assetMarker) {
    try {
      const cached = await storage.getItem(getAssetCacheKey(userId, assetMarker.path));
      return isBlobLike(cached?.blob)
        ? normalizeDownloadedBlob(cached.blob, assetMarker)
        : null;
    } catch {
      return null;
    }
  }

  async function persistBlob(assetMarker, blob) {
    try {
      await storage.setItem(getAssetCacheKey(userId, assetMarker.path), {
        blob,
        mimeType: assetMarker.mimeType || blob.type || 'application/octet-stream',
        encoding: assetMarker.encoding
      });
    } catch {
      // Persistent caching is best-effort; the in-memory value remains usable.
    }
  }

  async function downloadMarker(assetMarker, { allowNetwork = true } = {}) {
    const { path } = assetMarker;
    if (unavailablePaths.has(path)) return null;
    let blob = downloadedBlobs.get(path) || await readPersistentBlob(assetMarker);
    if (!blob) {
      if (!allowNetwork || (failedUntil.get(path) || 0) > now()) return null;
      if (!pendingDownloads.has(path)) {
        pendingDownloads.set(path, Promise.resolve().then(() => storageBucket.download(path)).catch((error) => ({ data: null, error })).finally(() => pendingDownloads.delete(path)));
      }
      const { data, error } = await pendingDownloads.get(path);
      if (error || !data) {
        const missing = isMissingAssetError(error);
        const first = !unavailablePaths.has(path) && !failedUntil.has(path);
        // Only a file that is not there is given up for this visit; one that could not be had just now is asked for again a little later.
        if (missing) unavailablePaths.add(path);
        else failedUntil.set(path, now() + DOWNLOAD_RETRY_MS);
        if (first) {
          logger.warn('Noureon cloud asset is unavailable; continuing workspace sync without it.', {
            path,
            ...describeStorageError(error)
          });
        }
        return null;
      }
      failedUntil.delete(path);
      blob = normalizeDownloadedBlob(data, assetMarker);
      await persistBlob(assetMarker, blob);
    }
    downloadedBlobs.set(path, blob);
    return normalizeDownloadedBlob(blob, assetMarker);
  }

  async function externalize(value) {
    if (typeof value === 'string' && value.startsWith('data:')) {
      const known = dataUrlMarkers.get(value);
      if (known) return known;
      const blob = dataUrlToBlob(value);
      if (!blob) return value;
      const assetMarker = await uploadBlob(blob, 'data-url');
      dataUrlMarkers.set(value, assetMarker);
      return assetMarker;
    }
    if (!value || typeof value !== 'object' || value instanceof Blob) return value;
    if (getMarker(value)) return value;
    if (Array.isArray(value)) return Promise.all(value.map(externalize));

    const output = {};
    for (const [key, child] of Object.entries(value)) {
      if (key === 'data' && typeof child === 'string' && typeof value.mimeType === 'string') {
        // (The text itself is the key, not a copy of it with the kind in front: it is large, and the workspace holds it already.)
        const known = base64Markers.get(child);
        let assetMarker = known?.mimeType === value.mimeType ? known.marker : null;
        if (!assetMarker) {
          const blob = new Blob([base64ToBytes(child)], { type: value.mimeType || 'application/octet-stream' });
          assetMarker = await uploadBlob(blob, 'base64');
          base64Markers.set(child, { mimeType: value.mimeType, marker: assetMarker });
        }
        output[key] = assetMarker;
      } else {
        output[key] = await externalize(child);
      }
    }

    if (value.generatedImage?.storageKey) {
      const expectedKey = `generatedImage:supabase:${userId}:${value.generatedImage.id}`;
      let storageKey = value.generatedImage.storageKey;
      let blob = await storage.getItem(storageKey);
      if (!isBlobLike(blob) && storageKey !== expectedKey) {
        blob = await storage.getItem(expectedKey);
        if (isBlobLike(blob)) storageKey = expectedKey;
      }
      if (isBlobLike(blob)) {
        let assetMarker = generatedImageMarkers.get(storageKey);
        if (!assetMarker) {
          assetMarker = await uploadBlob(blob, 'blob');
          generatedImageMarkers.set(storageKey, assetMarker);
        }
        output.generatedImage = {
          ...output.generatedImage,
          storageKey,
          cloudAsset: assetMarker
        };
      }
    }
    return output;
  }

  async function hydrate(value, { allowNetwork = true } = {}) {
    const assetMarker = getMarker(value);
    if (assetMarker) {
      const blob = await downloadMarker(assetMarker, { allowNetwork });
      if (!blob) return value;
      if (assetMarker.encoding === 'blob') return blob;
      const cacheKey = `${assetMarker.path}:${assetMarker.encoding}`;
      const known = hydratedValues.get(cacheKey);
      if (known) return known.promise;
      const promise = blobToEncodedValue(blob, assetMarker.encoding);
      hydratedValues.set(cacheKey, { promise, size: Math.ceil(blob.size * 4 / 3) });
      return promise;
    }
    if (!value || typeof value !== 'object' || value instanceof Blob) return value;
    if (Array.isArray(value)) {
      return Promise.all(value.map(child => hydrate(child, { allowNetwork })));
    }

    const output = {};
    for (const [key, child] of Object.entries(value)) {
      if (key === 'generatedImage' && child?.cloudAsset && child?.storageKey) {
        const generatedImage = { ...child };
        const generatedMarker = getMarker(child.cloudAsset);
        const restoreKey = generatedMarker && `${generatedMarker.path}:${child.storageKey}`;
        let restored = Boolean(restoreKey && restoredGeneratedImages.has(restoreKey));
        if (!restored) {
          try {
            restored = isBlobLike(await storage.getItem(child.storageKey));
          } catch {
            restored = false;
          }
          if (restored && restoreKey) restoredGeneratedImages.add(restoreKey);
        }
        if (restoreKey && !restored) {
          const blob = await downloadMarker(generatedMarker, { allowNetwork });
          if (blob) {
            await storage.setItem(child.storageKey, blob);
            restoredGeneratedImages.add(restoreKey);
            restored = true;
          }
        }
        if (restored) delete generatedImage.cloudAsset;
        output[key] = await hydrate(generatedImage, { allowNetwork });
      } else {
        output[key] = await hydrate(child, { allowNetwork });
      }
    }
    return output;
  }

  async function hydrateConversation(conversation) {
    const markerCount = countAssetMarkers(conversation);
    const hydratedConversation = await hydrate(conversation, { allowNetwork: true });
    return {
      conversation: hydratedConversation,
      resolvedCount: Math.max(0, markerCount - countAssetMarkers(hydratedConversation))
    };
  }

  return { externalize, hydrate, hydrateConversation };
}

export const cloudAssetPolicy = Object.freeze({ bucket: DEFAULT_BUCKET, marker: ASSET_MARKER });
