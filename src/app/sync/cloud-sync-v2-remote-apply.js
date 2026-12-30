// The cloud brought into this device (Sync V2): its state read (the changes since the last watermark, or the whole of it), the cloud's
// workspace made as the page keeps it, put together with the local one and written, and the rows read taken as the baseline of the next
// upload. `ctx` is the sync's own (cloud-sync-v2-controller.js): its state, its options, and setStatus.

import { decodeWorkspaceConversationShadow } from './cloud-sync-v2-codecs.js';
import { applyAstraTombstones, applyWorkspaceTombstones, createAstraTombstoneIndex, createTombstoneIndex } from './cloud-sync-v2-deletions.js';
import { mergeWorkspacePreservingLocalTopLevel } from './cloud-sync-v2-merge.js';
import { cloneShadowRows, normalizeWorkspaceCommitResult } from './cloud-sync-v2-shared.js';
import { noteStep } from '../runtime/diagnostics/steps.js';

// A workspace without what was deleted forever (conversations and folders by their markers, Nouras by theirs).
export const withoutDeleted = (workspace, tombstoneIndex, astraTombstoneIds) => applyAstraTombstones(
  applyWorkspaceTombstones(workspace, tombstoneIndex),
  astraTombstoneIds
);

export function createRemoteApply(ctx) {
  const { state, options } = ctx;
  const { repository } = options;

  const loadRemoteState = async (assertCurrent = () => {}, { check = null } = {}) => {
    if (typeof options.fetchRemoteState === 'function') {
      const remoteState = await options.fetchRemoteState({ assertCurrent, check });
      assertCurrent();
      if (!remoteState || !remoteState.rows || !Array.isArray(remoteState.tombstones)) {
        const error = new Error('Cloud remote state reader returned an invalid snapshot.');
        error.code = 'ASTRA_SHADOW_INVALID_REMOTE_STATE';
        throw error;
      }
      if (remoteState.snapshotFallback === true) state.fullSnapshotFallbackCount += 1;
      // Which conversations the cloud changed since the last read (null: not known); the commit that follows takes it.
      state.touchedConversationIds = Array.isArray(remoteState.touchedConversationIds) ? remoteState.touchedConversationIds : null;
      state.markRemoteApplied = remoteState.markApplied || null;
      ctx.setStatus({
        deltaSupported: typeof remoteState.deltaSupported === 'boolean' ? remoteState.deltaSupported : state.status.deltaSupported,
        deltaPages: Number.isInteger(remoteState.pageCount) ? remoteState.pageCount : 0,
        deltaRows: Number.isInteger(remoteState.rowCount) ? remoteState.rowCount : 0,
        baselineReset: remoteState.baselineReset === true,
        fullSnapshotFallbackCount: state.fullSnapshotFallbackCount,
        lastSnapshotFallbackReason: remoteState.snapshotFallback === true
          ? (remoteState.fallbackReason || 'unspecified')
          : state.status.lastSnapshotFallbackReason,
        currentRemoteWatermark: remoteState.watermark ?? null
      });
      return remoteState;
    }
    state.touchedConversationIds = null;
    state.markRemoteApplied = null;
    const tombstones = await repository.fetchTombstones();
    assertCurrent();
    const rows = await repository.fetchWorkspace();
    assertCurrent();
    state.fullSnapshotFallbackCount += 1;
    ctx.setStatus({
      deltaSupported: false,
      deltaPages: 0,
      deltaRows: 0,
      baselineReset: false,
      fullSnapshotFallbackCount: state.fullSnapshotFallbackCount,
      lastSnapshotFallbackReason: 'legacy-reader',
      currentRemoteWatermark: null
    });
    return { tombstones, rows };
  };

  // The rows read are what the cloud holds, so the next upload sends only what differs from them (when the reader is known to give all rows).
  const acceptFetchedUploadBaseline = rows => {
    if (repository?.paginatedSnapshotsAreComplete !== true) {
      ctx.invalidateUploadBaseline();
      return false;
    }
    state.uploadBaseline = cloneShadowRows(rows);
    state.baselineTrusted = true;
    ctx.setStatus({ baselineTrusted: true });
    return true;
  };

  const adopt = (tombstoneIndex, astraTombstoneIds, rows) => {
    state.tombstoneIndex = tombstoneIndex;
    state.astraTombstoneIds = astraTombstoneIds;
    acceptFetchedUploadBaseline(rows);
  };

  const refreshCompleteUploadBaseline = async assertCurrent => {
    if (repository?.paginatedSnapshotsAreComplete !== true) return false;
    const { tombstones, rows } = await loadRemoteState(assertCurrent);
    assertCurrent();
    state.tombstoneIndex = createTombstoneIndex(tombstones);
    state.astraTombstoneIds = createAstraTombstoneIndex(rows.astras);
    return acceptFetchedUploadBaseline(rows);
  };

  // The cloud's workspace as the page keeps it: decoded, its files brought here, without what was deleted forever.
  const readRemoteWorkspace = async (rows, tombstoneIndex, astraTombstoneIds, assertCurrent) => {
    noteStep('decode');
    const hydrated = await options.hydrateRemoteWorkspace(decodeWorkspaceConversationShadow(rows), { allowNetwork: true });
    assertCurrent();
    return withoutDeleted(hydrated, tombstoneIndex, astraTombstoneIds);
  };

  const announce = (workspace, tombstoneIndex, astraTombstoneIds, deletedMessageIds, failureMessage) => {
    noteStep('tell');
    try {
      options.onWorkspaceCommitted({
        workspace,
        tombstones: {
          conversationIds: [...tombstoneIndex.conversations],
          folderIds: [...tombstoneIndex.folders],
          astraIds: [...astraTombstoneIds]
        },
        deletedMessageIds
      });
    } catch (error) {
      options.logger.warn(failureMessage, error);
    }
  };

  /**
   * Puts the cloud's state (`tombstones`, `rows`) together with the local workspace and writes it, then takes the rows as the next upload's
   * baseline and tells the live page. `localWorkspace` (already normalized) is used when there is no `commitWorkspace`; without it, it is read.
   * `announceUnchanged`: the page is told even when the commit changed nothing (the first time). Resolves the committed workspace.
   */
  async function commitRemoteState({ tombstones, rows, assertCurrent, localWorkspace = null, announceUnchanged = false, failureMessage }) {
    const tombstoneIndex = createTombstoneIndex(tombstones);
    assertCurrent();
    const astraTombstoneIds = createAstraTombstoneIndex(rows.astras);
    const remoteWorkspace = await readRemoteWorkspace(rows, tombstoneIndex, astraTombstoneIds, assertCurrent);
    let committedWorkspace;
    let changed = true;
    const deletedMessageIds = new Set((rows.messages || []).filter(message => message?.deleted_at && message.id).map(message => message.id));
    if (options.commitWorkspace) {
      // For a device that keeps some conversations as stubs: what it needs to know to read only the conversations the cloud's state could change.
      const remoteMessageCounts = new Map();
      for (const message of rows.messages || []) {
        if (message?.deleted_at || !message?.conversation_id) continue;
        remoteMessageCounts.set(message.conversation_id, (remoteMessageCounts.get(message.conversation_id) || 0) + 1);
      }
      const touchedConversationIds = state.touchedConversationIds ?? null;
      state.touchedConversationIds = null;
      const markRemoteApplied = state.markRemoteApplied;
      state.markRemoteApplied = null;
      noteStep(`write ${touchedConversationIds?.length ?? 'all'}`);
      const commitResult = await options.commitWorkspace({ remoteWorkspace, tombstoneIndex, astraTombstoneIds, assertCurrent, touchedConversationIds, remoteMessageCounts, deletedMessageIds });
      ({ workspace: committedWorkspace, changed } = normalizeWorkspaceCommitResult(commitResult));
      // (It is written: the next start need not put these in again. Left unsaid, it does.)
      try { await markRemoteApplied?.(); } catch (error) { options.logger.warn('What was brought in from the cloud could not be noted; it is brought in again at the next start.', error); }
    } else {
      const local = localWorkspace || await options.normalizeWorkspace(await options.readWorkspace() || {});
      assertCurrent();
      committedWorkspace = withoutDeleted(
        mergeWorkspacePreservingLocalTopLevel(withoutDeleted(local, tombstoneIndex, astraTombstoneIds), remoteWorkspace),
        tombstoneIndex,
        astraTombstoneIds
      );
      await options.writeWorkspace(committedWorkspace);
    }
    assertCurrent();
    adopt(tombstoneIndex, astraTombstoneIds, rows);
    if (changed || announceUnchanged) announce(committedWorkspace, tombstoneIndex, astraTombstoneIds, deletedMessageIds, failureMessage);
    return committedWorkspace;
  }

  // The cloud read again now and written into the local workspace. `check`: whether this device has all the cloud holds is looked at too ('due': once a day; 'now').
  async function refreshWorkspaceNow(assertCurrent = () => {}, { check = 'due' } = {}) {
    const { tombstones, rows } = await loadRemoteState(assertCurrent, { check });
    return commitRemoteState({
      tombstones,
      rows,
      assertCurrent,
      failureMessage: 'Noureon could not hand the refreshed cloud workspace to the live runtime.'
    });
  }

  // The cloud put together with `localWorkspace` and given back (nothing is written).
  async function pullWorkspace(localWorkspace = {}) {
    const assertCurrent = ctx.guard();
    try {
      let tombstones;
      let rows;
      if (typeof options.fetchRemoteState === 'function') {
        ({ tombstones, rows } = await loadRemoteState(assertCurrent));
      } else {
        tombstones = await repository.fetchTombstones();
        assertCurrent();
      }
      const tombstoneIndex = createTombstoneIndex(tombstones);
      const conversationSanitizedLocal = applyWorkspaceTombstones(localWorkspace, tombstoneIndex);
      if (typeof options.fetchRemoteState !== 'function') {
        rows = await repository.fetchWorkspace();
      }
      assertCurrent();
      const astraTombstoneIds = createAstraTombstoneIndex(rows.astras);
      const sanitizedLocal = applyAstraTombstones(conversationSanitizedLocal, astraTombstoneIds);
      const remoteWorkspace = await readRemoteWorkspace(rows, tombstoneIndex, astraTombstoneIds, assertCurrent);
      const merged = mergeWorkspacePreservingLocalTopLevel(sanitizedLocal, remoteWorkspace);
      assertCurrent();
      adopt(tombstoneIndex, astraTombstoneIds, rows);
      return withoutDeleted(merged, state.tombstoneIndex, state.astraTombstoneIds);
    } catch (error) {
      ctx.invalidateUploadBaseline();
      throw error;
    }
  }

  return {
    loadRemoteState,
    acceptFetchedUploadBaseline,
    refreshCompleteUploadBaseline,
    commitRemoteState,
    refreshWorkspaceNow,
    pullWorkspace
  };
}
