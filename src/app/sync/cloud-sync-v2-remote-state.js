import {
  applyRemoteDeltaPage,
  createRemoteBaseline,
  rewindRemoteBaseline,
  validateRemoteBaseline
} from './cloud-sync-v2-baseline.js';
import {
  getCloudSyncJournalKey,
  normalizeCloudSyncJournal
} from './cloud-sync-journal.js';
import { isCheckDue, watermarkToReadFrom } from './cloud-sync-v2-check.js';
import { withWorkspaceStorageExclusive } from './workspace-storage-coordinator.js';
import { noteStep } from '../runtime/diagnostics/steps.js';

const REMOTE_BASELINE_VERSION = 1;
const REMOTE_BASELINE_KEY_PREFIX = `chatCloudSyncRemoteBaseline_v${REMOTE_BASELINE_VERSION}_`;

// Which conversations the stored copy of the cloud (the baseline) has changes of that are not in the workspace of this device yet: { watermark, ids }. The copy is stored as it is read, the workspace a moment
// later; a page closed in between left this device with an old conversation that the cloud would never call changed again. It counts only for the copy it was written with (`watermark`), and `ids: null`, like
// a record that is missing, says that it is not known: then every conversation is put together with the cloud's, as at the first sync.
const UNAPPLIED_KEY_PREFIX = 'chatCloudSyncRemoteUnapplied_v1_';
// When the copy was last looked over against the cloud (cloud-sync-v2-check.js).
const CHECKED_KEY_PREFIX = 'chatCloudSyncChecked_v1_';

function unappliedOf(raw, watermark) {
  try {
    const { watermark: of, ids } = JSON.parse(raw) || {};
    return of === watermark && Array.isArray(ids) && ids.every(id => typeof id === 'string') ? ids : null;
  } catch {
    return null;
  }
}

function normalizeWatermark(value) {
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

function emptyRemoteRows() {
  return { folders: [], conversations: [], messages: [], astras: [], tombstones: [] };
}

export function getCloudSyncRemoteBaselineKey(username) {
  if (typeof username !== 'string' || !username.trim()) {
    throw new TypeError('Cloud sync remote baseline requires a username.');
  }
  return `${REMOTE_BASELINE_KEY_PREFIX}${username.trim()}`;
}

export function createPersistentWorkspaceRemoteReader({
  repository,
  storage,
  userId,
  username,
  withLock = withWorkspaceStorageExclusive,
  now = Date.now,
  logger = console
} = {}) {
  const baselineKey = getCloudSyncRemoteBaselineKey(username);
  const journalKey = getCloudSyncJournalKey(username);
  const unappliedKey = `${UNAPPLIED_KEY_PREFIX}${username.trim()}`;
  const checkedKey = `${CHECKED_KEY_PREFIX}${username.trim()}`;

  const readBaselineAndJournal = async () => (
    typeof storage.readItems === 'function'
      ? storage.readItems([baselineKey, journalKey, unappliedKey])
      : Promise.all([
          storage.getItem(baselineKey),
          storage.getItem(journalKey),
          storage.getItem(unappliedKey)
        ])
  );

  const persistBaselineAndWatermark = async (baseline, unapplied, assertCurrent) => withLock(async () => {
    assertCurrent();
    const journalRaw = await storage.getItem(journalKey);
    const journal = normalizeCloudSyncJournal(journalRaw, { username });
    const nextJournal = {
      ...journal,
      lastRemoteWatermark: baseline.watermark
    };
    const entries = [
      { key: baselineKey, value: JSON.stringify(baseline) },
      { key: journalKey, value: JSON.stringify(nextJournal) },
      { key: unappliedKey, value: JSON.stringify({ watermark: baseline.watermark, ids: unapplied ? [...unapplied] : null }) }
    ];
    assertCurrent();
    if (typeof storage.setItemsAtomic === 'function') {
      await storage.setItemsAtomic(entries);
    } else {
      for (const { key, value } of entries) await storage.setItem(key, value);
    }
    assertCurrent();
  });

  // What was read up to `watermark` is in the workspace now. (Not when another tab has read further meanwhile: what it read may not be.)
  const markApplied = watermark => withLock(async () => {
    const journal = normalizeCloudSyncJournal(await storage.getItem(journalKey), { username });
    if (normalizeWatermark(journal.lastRemoteWatermark) !== watermark) return;
    if (unappliedOf(await storage.getItem(unappliedKey), watermark)?.length === 0) return;
    await storage.setItem(unappliedKey, JSON.stringify({ watermark, ids: [] }));
  });

  /**
   * Looks the copy over against the cloud and reads again what differs. Resolves { baseline, pages, whole, note } (the pages read again, to be put in like any others, and what notes the look once they are stored), or null when there is nothing to do. A look that fails
   * is no reason for the sync to fail: it is made again at the next read.
   */
  async function lookOver(baseline, assertCurrent) {
    const readFrom = async start => {
      let read = start;
      const delta = await repository.fetchWorkspaceDelta(read.watermark);
      assertCurrent();
      for (const page of delta.pages) read = applyRemoteDeltaPage(read, page);
      return { baseline: read, pages: delta.pages };
    };
    const differs = async copy => {
      const summary = await repository.fetchSyncSummary();
      assertCurrent();
      return summary ? watermarkToReadFrom(copy, summary) : undefined;
    };
    const noteDone = off => storage.setItem(checkedKey, JSON.stringify({ at: now(), ...(off ? { off: true } : {}) }));
    const nothing = createRemoteBaseline({ userId, watermark: '0', rows: emptyRemoteRows() });
    const from = await differs(baseline);
    if (from === undefined) return null;
    if (from === null) {
      await noteDone();
      return null;
    }
    logger.warn('Noureon Sync V2 found that this device had missed changes of the cloud; they are read again.');
    let again = await readFrom(from === '0' ? nothing : rewindRemoteBaseline(baseline, from));
    if (from !== '0' && typeof await differs(again.baseline) === 'string') again = { ...await readFrom(nothing), whole: true };
    const off = typeof await differs(again.baseline) === 'string';
    return { whole: from === '0', ...again, note: () => noteDone(off) };
  }

  // `check`: look the copy over against the cloud too ('due': at most once a day; 'now').
  async function read({ assertCurrent = () => {}, check = null } = {}) {
    const [baselineRaw, journalRaw, unappliedRaw] = await readBaselineAndJournal();
    noteStep('copy');
    assertCurrent();
    const journal = normalizeCloudSyncJournal(journalRaw, { username });
    const storedBaseline = validateRemoteBaseline(baselineRaw, { userId });
    const journalWatermark = normalizeWatermark(journal.lastRemoteWatermark);
    const baselineTrusted = Boolean(
      storedBaseline
      && journalWatermark === storedBaseline.watermark
    );
    let baseline = baselineTrusted
      ? storedBaseline
      : createRemoteBaseline({ userId, watermark: '0', rows: emptyRemoteRows() });

    try {
      const delta = await repository.fetchWorkspaceDelta(baseline.watermark);
      assertCurrent();
      if (!delta || !Array.isArray(delta.pages)) {
        const error = new Error('Workspace delta reader returned an invalid result.');
        error.code = 'ASTRA_WORKSPACE_DELTA_INVALID';
        throw error;
      }
      let rowCount = 0;
      // The conversations the cloud changed since the baseline (a row of it, one of its messages, or its deletion): the ones a device that keeps
      // some of its conversations as stubs has to read in full to put the cloud's change in, with those an earlier read left unapplied. Unknown (null) when the baseline was not trusted.
      const unapplied = baselineTrusted ? unappliedOf(unappliedRaw, baseline.watermark) : null;
      let touchedConversationIds = unapplied && new Set(unapplied);
      const pages = [...delta.pages];
      const takePage = page => {
        rowCount += Array.isArray(page?.changes) ? page.changes.length : 0;
        if (touchedConversationIds) {
          for (const change of Array.isArray(page?.changes) ? page.changes : []) {
            const row = change?.row || {};
            const id = change?.collection === 'conversations' ? row.id
              : change?.collection === 'messages' ? row.conversation_id
              : change?.collection === 'tombstones' && row.entity_type === 'conversation' ? row.entity_id
              : null;
            if (id) touchedConversationIds.add(id);
          }
        }
      };
      for (const page of delta.pages) {
        takePage(page);
        baseline = applyRemoteDeltaPage(baseline, page);
      }
      if (normalizeWatermark(delta.nextSeq) !== baseline.watermark) {
        const error = new Error('Workspace delta summary watermark does not match its pages.');
        error.code = 'ASTRA_WORKSPACE_DELTA_INVALID';
        throw error;
      }
      assertCurrent();
      let again = null;
      if (baselineTrusted && typeof repository.fetchSyncSummary === 'function' && (check === 'now' || (check === 'due' && isCheckDue(await storage.getItem(checkedKey), now())))) {
        again = await lookOver(baseline, assertCurrent).catch(error => {
          assertCurrent();
          logger.warn('Noureon Sync V2 could not look its copy of the cloud over; it is tried again.', error);
          return null;
        });
        if (again) {
          for (const page of again.pages) takePage(page);
          pages.push(...again.pages);
          // (All of it read again: every conversation is put together with the cloud's.)
          if (again.whole) touchedConversationIds = null;
          baseline = again.baseline;
        }
      }
      if (!baselineTrusted || rowCount > 0) {
        await persistBaselineAndWatermark(baseline, touchedConversationIds, assertCurrent);
        assertCurrent();
      }
      await again?.note();
      return {
        rows: {
          folders: baseline.rows.folders,
          conversations: baseline.rows.conversations,
          messages: baseline.rows.messages,
          astras: baseline.rows.astras
        },
        tombstones: baseline.rows.tombstones,
        deltaSupported: true,
        snapshotFallback: false,
        baselineReset: !baselineTrusted,
        touchedConversationIds: touchedConversationIds ? [...touchedConversationIds] : null,
        markApplied: () => markApplied(baseline.watermark),
        pageCount: pages.length,
        rowCount,
        watermark: baseline.watermark
      };
    } catch (error) {
      if (error?.code !== 'ASTRA_WORKSPACE_DELTA_UNSUPPORTED') throw error;
      const tombstones = await repository.fetchTombstones();
      assertCurrent();
      const rows = await repository.fetchWorkspace();
      assertCurrent();
      return {
        rows,
        tombstones,
        deltaSupported: false,
        snapshotFallback: true,
        fallbackReason: 'delta-unsupported',
        baselineReset: false,
        pageCount: 0,
        rowCount: 0,
        watermark: null
      };
    }
  }

  return { read, baselineKey, journalKey };
}
