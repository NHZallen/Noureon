import { normalizeCloudSequence, validateRemoteBaseline } from './cloud-sync-v2-baseline.js';
import {
  applyPagesToCopy,
  chatsIn,
  cloudCopyFromBaseline,
  conversationsOfHead,
  createCloudCopyStore,
  emptyCloudCopy,
  isCopyMovedOn,
  rowsOfChats
} from './cloud-sync-v2-copy.js';
import {
  getCloudSyncJournalKey,
  normalizeCloudSyncJournal
} from './cloud-sync-journal.js';
import { isCheckDue, watermarkToReadFrom } from './cloud-sync-v2-check.js';
import { withWorkspaceStorageExclusive } from './workspace-storage-coordinator.js';
import { noteStep } from '../runtime/diagnostics/steps.js';

// The copy of the cloud this device keeps, read on from where it stands (cloud-sync-v2-copy.js: one record for each conversation, so that a change costs what it is about and not the account).

// (The copy as one item, as it was kept until 2026-12-30: taken apart at the first read.)
const REMOTE_BASELINE_VERSION = 1;
const REMOTE_BASELINE_KEY_PREFIX = `chatCloudSyncRemoteBaseline_v${REMOTE_BASELINE_VERSION}_`;

// Which conversations the stored copy of the cloud has changes of that are not in the workspace of this device yet: { watermark, ids, waits } (`waits`: something was read that is not in it, a folder perhaps). The copy is stored as it is read, the workspace a moment
// later; a page closed in between left this device with an old conversation that the cloud would never call changed again. It counts only for the copy it was written with (`watermark`), and `ids: null`, like
// a record that is missing, says that it is not known: then every conversation is put together with the cloud's, as at the first sync.
const UNAPPLIED_KEY_PREFIX = 'chatCloudSyncRemoteUnapplied_v1_';
// When the copy was last looked over against the cloud (cloud-sync-v2-check.js).
const CHECKED_KEY_PREFIX = 'chatCloudSyncChecked_v1_';
const READ_TRIES = 6;

function unappliedOf(raw, watermark) {
  try {
    const { watermark: of, ids, waits = false } = JSON.parse(raw) || {};
    return of === watermark && Array.isArray(ids) && ids.every(id => typeof id === 'string') ? { ids, waits: waits || ids.length > 0 } : null;
  } catch {
    return null;
  }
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

  const copyStore = createCloudCopyStore({ storage, userId, username: username.trim() });
  const invalid = message => Object.assign(new Error(message), { code: 'ASTRA_WORKSPACE_DELTA_INVALID' });

  const nothing = () => ({ ...emptyCloudCopy(userId), sharedChanged: true, chats: new Map() });
  const watermarkOf = journalRaw => normalizeCloudSequence(normalizeCloudSyncJournal(journalRaw, { username }).lastRemoteWatermark);

  // What is stored: { copy, trusted, unapplied, watermark (the journal's), removes (the records that go when the copy is written whole), old (the single item is there) }.
  async function readStored() {
    const [headRaw, sharedRaw, journalRaw, unappliedRaw] = await copyStore.readMany([copyStore.keys.head, copyStore.keys.shared, journalKey, unappliedKey]);
    const watermark = watermarkOf(journalRaw);
    // (The journal and the copy are written together: one that does not say the same was not written by this.)
    const isTrusted = copy => Boolean(copy) && copy.head.watermark === watermark;
    let stored = copyStore.open(headRaw, sharedRaw);
    let old = false;
    let removes = [];
    if (!isTrusted(stored)) {
      if (headRaw != null) removes = (await storage.getKeys?.() || []).filter(key => String(key).startsWith(copyStore.prefix));
      const oldRaw = await storage.getItem(baselineKey);
      old = oldRaw != null;
      if (old) removes.push(baselineKey);
      const baseline = old ? validateRemoteBaseline(oldRaw, { userId }) : null;
      if (baseline?.watermark === watermark) stored = cloudCopyFromBaseline(baseline);
    }
    const trusted = isTrusted(stored);
    return { copy: { sharedChanged: false, chats: new Map(), ...(trusted ? stored : nothing()) }, trusted, unapplied: trusted ? unappliedOf(unappliedRaw, watermark) : null, watermark, removes, old };
  }

  // The copy with these pages put in: the chats they are about are read, the others are not touched. `chats` gathers those that are to be written.
  async function putIn(copy, pages) {
    const known = await copyStore.readChats(copy.head, [...chatsIn(pages)].filter(id => !copy.chats.has(id)));
    const next = applyPagesToCopy(copy, pages, new Map([...known, ...copy.chats]));
    return { ...next, sharedChanged: copy.sharedChanged || next.sharedChanged, chats: new Map([...copy.chats, ...next.chats]) };
  }

  // Everything that changed, with the journal's watermark, in one step. False when another tab has read further since this one began: what was read here is then behind, and is read again.
  const persist = ({ copy, watermark, before, removes, unapplied, waits }, assertCurrent) => withLock(async () => {
    assertCurrent();
    const journalRaw = await storage.getItem(journalKey);
    if (watermarkOf(journalRaw) !== watermark) return false;
    const journal = { ...normalizeCloudSyncJournal(journalRaw, { username }), lastRemoteWatermark: copy.head.watermark };
    const changes = copyStore.changesFor(copy, { before });
    const written = new Set(changes.puts.map(({ key }) => key));
    assertCurrent();
    await copyStore.write({
      puts: [
        ...changes.puts,
        { key: journalKey, value: JSON.stringify(journal) },
        { key: unappliedKey, value: JSON.stringify({ watermark: copy.head.watermark, ids: unapplied ? [...unapplied] : null, waits }) }
      ],
      removes: [...new Set([...changes.removes, ...removes])].filter(key => !written.has(key))
    });
    assertCurrent();
    return true;
  });

  // What was read up to `watermark` is in the workspace now. (Not when another tab has read further meanwhile: what it read may not be.)
  const markApplied = watermark => withLock(async () => {
    if (watermarkOf(await storage.getItem(journalKey)) !== watermark) return;
    if (unappliedOf(await storage.getItem(unappliedKey), watermark)?.waits === false) return;
    await storage.setItem(unappliedKey, JSON.stringify({ watermark, ids: [] }));
  });

  /**
   * Looks the copy over against the cloud and reads again what differs. Resolves { copy, pages, whole, note } (the pages read again, put in like any others, and what notes the look once they are stored), or null when there is nothing to do. A look that fails
   * is no reason for the sync to fail: it is made again at the next read.
   */
  async function lookOver(copy, assertCurrent) {
    const readFrom = async start => {
      const delta = await repository.fetchWorkspaceDelta(start.head.watermark);
      assertCurrent();
      return { copy: await putIn(start, delta.pages), pages: delta.pages };
    };
    const differs = async held => {
      const summary = await repository.fetchSyncSummary();
      assertCurrent();
      return summary ? watermarkToReadFrom(held, summary) : undefined;
    };
    const noteDone = off => storage.setItem(checkedKey, JSON.stringify({ at: now(), ...(off ? { off: true } : {}) }));
    const from = await differs(copy);
    if (from === undefined) return null;
    if (from === null) {
      await noteDone();
      return null;
    }
    logger.warn('Noureon Sync V2 found that this device had missed changes of the cloud; they are read again.');
    let again = await readFrom(from === '0' ? nothing() : { ...copy, head: { ...copy.head, watermark: from } });
    if (from !== '0' && typeof await differs(again.copy) === 'string') again = { ...await readFrom(nothing()), whole: true };
    const off = typeof await differs(again.copy) === 'string';
    return { whole: from === '0', ...again, note: () => noteDone(off) };
  }

  /**
   * One read. Null when another tab read further meanwhile (it is made again). `fromNothing`: what is stored is not to be used (a record of it cannot be read).
   */
  async function readOnce({ assertCurrent, check, whole, fromNothing }) {
    const stored = await readStored();
    noteStep('copy');
    assertCurrent();
    const trusted = stored.trusted && !fromNothing;
    let copy = trusted ? stored.copy : nothing();
    const before = stored.copy.head;

    const delta = await repository.fetchWorkspaceDelta(copy.head.watermark);
    assertCurrent();
    if (!delta || !Array.isArray(delta.pages)) throw invalid('Workspace delta reader returned an invalid result.');
    copy = await putIn(copy, delta.pages);
    if (normalizeCloudSequence(delta.nextSeq) !== copy.head.watermark) throw invalid('Workspace delta summary watermark does not match its pages.');
    assertCurrent();
    const pages = [...delta.pages];
    // What this page wrote itself (`own`) came from there: it goes in the copy, and there is nothing to do about it.
    const ofOthers = pages.map(page => ({ changes: page.changes.filter(change => !change.own) })).filter(page => page.changes.length);
    // The conversations the cloud changed since they were last put in the workspace (a row of one, one of its messages, or its deletion), with those an earlier read left unapplied: the only ones there is
    // anything to do about. Unknown (null) when the copy was not trusted: then it is all of them.
    let touched = trusted && stored.unapplied ? new Set([...stored.unapplied.ids, ...chatsIn(ofOthers)]) : null;
    let again = null;
    if (trusted && typeof repository.fetchSyncSummary === 'function' && (check === 'now' || (check === 'due' && isCheckDue(await storage.getItem(checkedKey), now())))) {
      again = await lookOver(copy, assertCurrent).catch(error => {
        assertCurrent();
        if (isCopyMovedOn(error)) throw error;
        logger.warn('Noureon Sync V2 could not look its copy of the cloud over; it is tried again.', error);
        return null;
      });
      if (again) {
        for (const id of chatsIn(again.pages)) touched?.add(id);
        pages.push(...again.pages);
        // (All of it read again: every conversation is put together with the cloud's.)
        if (again.whole) touched = null;
        copy = again.copy;
      }
    }
    const rowCount = pages.reduce((count, page) => count + page.changes.length, 0);
    const waits = !touched || stored.unapplied.waits || ofOthers.length > 0 || Boolean(again);
    if (!trusted || stored.old || rowCount > 0) {
      if (!await persist({ copy, watermark: stored.watermark, before, removes: stored.removes, unapplied: touched, waits }, assertCurrent)) return null;
      assertCurrent();
    }
    await again?.note();
    const { head, shared, chats: inHand } = copy;
    // (What was just read is given from memory, not kept: what is asked for later comes from the records.)
    const wanted = whole || !touched ? Object.keys(head.chats) : [...touched];
    const chats = new Map([...await copyStore.readChats(head, wanted.filter(id => !inHand.has(id))), ...wanted.filter(id => inHand.get(id)).map(id => [id, inHand.get(id)])]);
    const { conversations, messages } = rowsOfChats(chats);
    return {
      rows: { folders: shared.folders, conversations, messages, astras: shared.astras },
      tombstones: shared.tombstones,
      deltaSupported: true,
      snapshotFallback: false,
      baselineReset: !trusted,
      touchedConversationIds: touched ? [...touched] : null,
      // The cloud has nothing this device has not put in its workspace already.
      unchanged: !waits,
      // `rows` has only the conversations there is something to do about; these are all the cloud has (id -> how many messages), and how to get their rows.
      copy: { conversations: conversationsOfHead(head), folders: shared.folders, astras: shared.astras, foldersGone: new Set(shared.tombstones.filter(row => row.entity_type === 'folder').map(row => row.entity_id)), readRows: async ids => rowsOfChats(await copyStore.readChats(head, ids)) },
      markApplied: () => markApplied(head.watermark),
      pageCount: pages.length,
      rowCount,
      watermark: head.watermark
    };
  }

  // `check`: look the copy over against the cloud too ('due': at most once a day; 'now'). `whole`: the rows of every conversation are wanted.
  async function read({ assertCurrent = () => {}, check = null, whole = false } = {}) {
    try {
      let broken = 0;
      for (let tries = 0; tries < READ_TRIES; tries += 1) {
        // (A record that is not what its head says: another tab was writing. Twice in a row: it is broken, and all of it is read from the cloud.)
        const state = await readOnce({ assertCurrent, check, whole, fromNothing: broken > 1 }).catch(error => {
          if (!isCopyMovedOn(error)) throw error;
          broken += 1;
          return null;
        });
        if (state) return state;
        assertCurrent();
      }
      throw new Error('The copy of the cloud was read further by another tab each time.');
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
