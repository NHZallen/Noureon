// The copy of the cloud as it was kept until 2026-12-30: one item with every row of the account. It is only read now, once, to be taken apart into records (cloud-sync-v2-copy.js).

export const CLOUD_SYNC_BASELINE_VERSION = 1;

const COLLECTIONS = Object.freeze([
  'folders',
  'conversations',
  'messages',
  'astras',
  'tombstones'
]);

function parseValue(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeUserId(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** A number of the cloud's changes as text, or null. */
export function normalizeCloudSequence(value) {
  if (typeof value === 'bigint') return value >= 0n ? value.toString() : null;
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
  }
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null;
  try {
    return BigInt(value.trim()).toString();
  } catch {
    return null;
  }
}

function rowKey(collection, row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  if (collection === 'tombstones') {
    const type = typeof row.entity_type === 'string' ? row.entity_type : null;
    const id = typeof row.entity_id === 'string' ? row.entity_id : null;
    return type && id ? `${type}:${id}` : null;
  }
  return typeof row.id === 'string' && row.id ? row.id : null;
}

// (The number of each row is read once: a baseline is the whole workspace, and it was read anew at every comparison of the sort.)
function inOrder(collection, rows) {
  const placed = rows.map(row => ({ row, sequence: BigInt(row.sync_seq), key: rowKey(collection, row) }));
  const compare = (left, right) => {
    if (left.sequence < right.sequence) return -1;
    if (left.sequence > right.sequence) return 1;
    return left.key.localeCompare(right.key);
  };
  // (Rows that were kept in order are in order.)
  if (placed.every((one, index) => !index || compare(placed[index - 1], one) <= 0)) return rows;
  return placed.sort(compare).map(({ row }) => row);
}

/** `own`: the rows were made for this baseline alone (just parsed), so they are taken and not copied. */
function normalizeRows(rows, { userId, own = false } = {}) {
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) {
    throw new TypeError('Remote baseline rows must be an object.');
  }
  const normalized = {};
  for (const collection of COLLECTIONS) {
    if (!Array.isArray(rows[collection])) {
      throw new TypeError(`Remote baseline collection ${collection} must be an array.`);
    }
    const byKey = new Map();
    for (const sourceRow of rows[collection]) {
      const key = rowKey(collection, sourceRow);
      const sequence = normalizeCloudSequence(sourceRow?.sync_seq);
      if (!key || sequence == null) {
        throw new TypeError(`Remote baseline collection ${collection} contains an invalid row.`);
      }
      if (sourceRow.user_id != null && sourceRow.user_id !== userId) {
        throw new TypeError('Remote baseline row belongs to another user.');
      }
      const current = byKey.get(key);
      if (!current || BigInt(sequence) >= BigInt(current.sync_seq)) {
        const row = own ? sourceRow : structuredClone(sourceRow);
        byKey.set(key, row.sync_seq === sequence ? row : { ...row, sync_seq: sequence });
      }
    }
    normalized[collection] = inOrder(collection, [...byKey.values()]);
  }
  return normalized;
}

function makeBaseline({ userId, rows, watermark, own = false } = {}) {
  const normalizedUserId = normalizeUserId(userId);
  const normalizedWatermark = normalizeCloudSequence(watermark);
  if (!normalizedUserId) throw new TypeError('Remote baseline requires a user ID.');
  if (normalizedWatermark == null) throw new TypeError('Remote baseline requires a valid watermark.');
  return {
    version: CLOUD_SYNC_BASELINE_VERSION,
    userId: normalizedUserId,
    watermark: normalizedWatermark,
    rows: normalizeRows(rows, { userId: normalizedUserId, own })
  };
}

export const createRemoteBaseline = ({ userId, rows, watermark } = {}) => makeBaseline({ userId, rows, watermark });

export function validateRemoteBaseline(value, { userId } = {}) {
  const candidate = parseValue(value);
  const expectedUserId = normalizeUserId(userId);
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
  if (candidate.version !== CLOUD_SYNC_BASELINE_VERSION) return null;
  if (!expectedUserId || normalizeUserId(candidate.userId) !== expectedUserId) return null;
  try {
    return makeBaseline({
      userId: expectedUserId,
      watermark: candidate.watermark,
      rows: candidate.rows,
      own: typeof value === 'string'
    });
  } catch {
    return null;
  }
}
