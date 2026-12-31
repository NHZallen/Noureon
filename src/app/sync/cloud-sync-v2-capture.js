// An upload of the local workspace (Sync V2): the workspace as it is now (with its journal), encoded into cloud rows, its message ids
// matched to the cloud's, only what differs from the baseline sent (all of it when there is no trusted baseline), read back to check, and
// the journal told what was sent. `ctx` is the sync's own (cloud-sync-v2-controller.js); `remote` is cloud-sync-v2-remote-apply.js.

import { encodeWorkspaceConversationShadow, getSentFieldsMissing } from './cloud-sync-v2-codecs.js';
import { filterEncodedWorkspaceByTombstones } from './cloud-sync-v2-deletions.js';
import { countShadowUploadRows, createShadowUploadDelta, isStoredAsHere, markCutMessagesDeleted, withChangedFields } from './cloud-sync-v2-delta.js';
import { preserveDeferredConversationFolderRows, reconcileEncodedMessageIds } from './cloud-sync-v2-merge.js';
import { MESSAGE_PLACE_TAKEN, emptyShadowRows } from './cloud-sync-v2-shared.js';
import { isStub } from '../runtime/kernel/conversation-stub.js';

// The workspace without the conversations that are only stubs (their messages are not in memory, they have no change to send): encoding one would read it as a conversation
// with no messages, and a conversation that was cut back (`messagesCutAt`) would then have all its messages deleted in the cloud.
const withoutStubs = workspace => (Array.isArray(workspace?.conversations) && workspace.conversations.some(isStub)
  ? { ...workspace, conversations: workspace.conversations.filter(conversation => !isStub(conversation)) }
  : workspace);

// What an upload counts, for the status (the same while it runs and when it is done).
const uploadCounts = (encoded, uploadRows) => ({
  conversations: encoded.conversations.length,
  messages: encoded.messages.length,
  folders: encoded.folders.length,
  astras: encoded.astras.length,
  fullConversations: encoded.conversations.length,
  fullMessages: encoded.messages.length,
  fullFolders: encoded.folders.length,
  fullAstras: encoded.astras.length,
  uploadedConversations: uploadRows.conversations.length,
  uploadedMessages: uploadRows.messages.length,
  uploadedFolders: uploadRows.folders.length,
  uploadedAstras: uploadRows.astras.length,
  uploadedRows: countShadowUploadRows(uploadRows)
});

// Whether the cloud holds what was sent, told from what it says it stored (as repository.verify tells it from the rows read back).
function checkReceipt(sent, receipt) {
  const live = new Set(receipt.messages.filter(entry => entry.live).map(entry => entry.row.id));
  for (const [collection, rows] of [['folders', receipt.folders], ['conversations', receipt.conversations], ['messages', receipt.messages.map(entry => entry.row)]]) {
    const storedById = new Map(rows.map(row => [row.id, row]));
    for (const row of sent[collection]) {
      const differingFields = getSentFieldsMissing(row, withoutUnsent(row, storedById.get(row.id)));
      if (differingFields.length && !(collection === 'messages' && live.has(row.id))) return { verified: false, mismatch: { collection, id: row.id, differingFields } };
    }
  }
  return { verified: true, mismatch: null };
}
// (A column of the cloud that this page does not know is no difference.)
const withoutUnsent = (sent, stored) => (stored ? Object.fromEntries(Object.entries(stored).filter(([key]) => key in sent)) : stored);

// What of it this device has already, just as it is stored: the only changes it need not be told of. (Another device's change may be in the same row; the server may have kept its own.)
function ownChanges(receipt, encoded, baseline, localMessageIds) {
  const byId = rows => new Map(rows.map(row => [row.id, row]));
  const here = {
    folders: byId(encoded.folders),
    // (One that only got a message is as it was.)
    conversations: new Map([...byId(baseline.conversations), ...byId(encoded.conversations)]),
    messages: byId(encoded.messages)
  };
  const own = (collection, row) => here[collection].has(row.id) && isStoredAsHere(collection, here[collection].get(row.id), row);
  return [
    ...receipt.folders.filter(row => own('folders', row)).map(row => ({ collection: 'folders', row })),
    ...receipt.conversations.filter(row => own('conversations', row)).map(row => ({ collection: 'conversations', row })),
    ...receipt.messages.filter(({ row, live }) => !live && (row.deleted_at || localMessageIds.has(row.id)) && own('messages', row)).map(({ row }) => ({ collection: 'messages', row }))
  ];
}

export function createCapture(ctx, remote) {
  const { state, options } = ctx;
  const { repository } = options;

  // The workspace to upload with its journal and revision (the storage's own reader when there is one).
  async function resolveCaptureState(workspace, metadata, assertCurrent) {
    if (typeof options.readCaptureState !== 'function') {
      return { workspace, revision: metadata?.revision || null, journal: null };
    }
    // A full upload needs every conversation in full (the cloud's state is not known): the state says so.
    const resolved = await options.readCaptureState({ workspace, metadata, assertCurrent, needsFull: !(state.baselineTrusted && state.uploadBaseline), knownIds: state.uploadBaseline?.ids || null });
    assertCurrent();
    return {
      ...resolved,
      workspace: resolved?.workspace ?? workspace,
      revision: resolved?.revision ?? resolved?.journal?.workspaceRevision ?? null
    };
  }

  // The workspace as cloud rows, its message ids matched to the baseline's, with what waits (a folder change) and what was cut kept as the
  // cloud has it. Resolves { encoded, hadTrustedBaseline, baseline (the cloud's rows of the conversations that are encoded) }. Throws when the message ids cannot be matched safely (the baseline is then
  // dropped, and the next upload sends everything).
  async function encodeForUpload(uploadWorkspace, assertCurrent) {
    const initiallyEncoded = filterEncodedWorkspaceByTombstones(
      await encodeWorkspaceConversationShadow({ workspace: uploadWorkspace, userId: options.userId, cryptoProvider: options.cryptoProvider }),
      state.tombstoneIndex,
      state.astraTombstoneIds
    );
    assertCurrent();
    if (initiallyEncoded.skippedConversationIds.length) {
      options.logger.warn('Noureon Sync V2 shadow skipped conversations with invalid IDs.', {
        count: initiallyEncoded.skippedConversationIds.length,
        ids: initiallyEncoded.skippedConversationIds.slice(0, 10)
      });
    }
    const hadTrustedBaseline = Boolean(state.baselineTrusted && state.uploadBaseline);
    const baseline = hadTrustedBaseline ? await state.uploadBaseline.rowsFor(initiallyEncoded.conversations.map(row => row.id)) : emptyShadowRows();
    assertCurrent();
    const reconciliation = hadTrustedBaseline
      ? reconcileEncodedMessageIds(initiallyEncoded, baseline)
      : { encoded: initiallyEncoded, safe: true, reason: null };
    if (!reconciliation.safe) {
      ctx.invalidateUploadBaseline();
      const error = new Error('Cloud message IDs could not be reconciled safely.');
      error.code = reconciliation.reason === 'place-taken' ? MESSAGE_PLACE_TAKEN : 'ASTRA_MESSAGE_ID_RECONCILIATION_AMBIGUOUS';
      error.details = { reason: reconciliation.reason };
      throw error;
    }
    const encoded = markCutMessagesDeleted(preserveDeferredConversationFolderRows(
      reconciliation.encoded,
      baseline,
      state.deferredConversationFolderIds
    ), baseline);
    return { encoded, hadTrustedBaseline, baseline };
  }

  // The rows sent and read back. The baseline becomes what the cloud now holds (when it was trusted before), else it is dropped.
  // `onSent`: they are in the cloud (whoever only needs that does not wait for the reading back).
  async function sendRows(uploadRows, { writeMigrationState, hadTrustedBaseline, baselineBeforeUpload, encoded, localMessageIds, assertCurrent, onSent }) {
    const sent = hadTrustedBaseline ? withChangedFields(uploadRows, baselineBeforeUpload) : uploadRows;
    try {
      if (writeMigrationState) {
        await repository.setMigrationState('shadow', state.backupMarker);
        assertCurrent();
      }
      // (In one go when the database can: it tells what it wrote, and nothing has to be read back.)
      const receipt = hadTrustedBaseline && repository.save && ['folders', 'conversations', 'messages'].some(kind => uploadRows[kind].length) ? await repository.save(sent) : null;
      assertCurrent();
      if (!receipt && uploadRows.folders.length) {
        await repository.upsertFolders(sent.folders);
        assertCurrent();
      }
      if (!receipt && uploadRows.conversations.length) {
        await repository.upsertConversations(sent.conversations);
        assertCurrent();
      }
      if (!receipt && uploadRows.messages.length) {
        await repository.upsertMessages(uploadRows.messages, { idsReconciled: Boolean(hadTrustedBaseline) });
        assertCurrent();
      }
      if (uploadRows.astras.length) {
        await repository.upsertAstras(uploadRows.astras);
        assertCurrent();
      }
      onSent();
      const verification = receipt ? checkReceipt(sent, receipt) : null;
      const readBack = verification?.verified === false ? verification : receipt && !sent.astras.length ? verification : await repository.verify(receipt ? { astras: sent.astras } : sent);
      assertCurrent();
      const verified = typeof readBack === 'boolean' ? readBack : readBack?.verified === true;
      if (!verified) {
        const error = new Error('Sync V2 shadow verification did not match the local workspace.');
        error.code = 'ASTRA_SHADOW_VERIFY_MISMATCH';
        if (readBack?.mismatch) error.details = readBack.mismatch;
        throw error;
      }
      if (writeMigrationState) {
        await repository.setMigrationState('ready');
        assertCurrent();
        state.migrationPending = false;
        state.backupMarker = null;
      }
      if (hadTrustedBaseline) {
        if (receipt) repository.rememberWritten(ownChanges(receipt, encoded, baselineBeforeUpload, localMessageIds));
        // (What was sent, and not what the cloud says it has now: another device's change in the same row is not in the workspace yet, and would look like one of this device the other way round at the next save.)
        state.uploadBaseline = state.uploadBaseline.withSent(baselineBeforeUpload, uploadRows);
        state.baselineTrusted = true;
      } else {
        ctx.invalidateUploadBaseline();
      }
    } catch (error) {
      ctx.invalidateUploadBaseline();
      throw error;
    }
  }

  /**
   * Uploads `workspace` now. `allowDisabled`: while the sync starts (it is not enabled yet). `resolvedCapture`: the capture state already
   * read. Resolves the status; throws when the upload failed (the caller puts the sync in 'retry').
   */
  async function captureNow(workspace, allowDisabled = false, assertCurrent = () => {}, resolvedCapture = null, metadata = null, onSent = () => {}) {
    if ((!state.enabled && !allowDisabled) || !workspace || !options.online()) {
      return ctx.setStatus({ state: options.online() ? 'idle' : 'offline' });
    }
    assertCurrent();
    // It is not known what the cloud holds (an upload failed): what it holds is brought in first, and what is sent is read after that. Compared with the cloud alone, what another device changed meanwhile
    // looked like a change of this one, and was sent back as it had been (NOU-284).
    const readsForItself = typeof options.readCaptureState === 'function' && typeof options.commitWorkspace === 'function';
    let brought = false;
    if (readsForItself && !resolvedCapture && !(state.baselineTrusted && state.uploadBaseline)) {
      await remote.refreshWorkspaceNow(assertCurrent, { check: null });
      brought = true;
    }
    const capture = resolvedCapture || await resolveCaptureState(workspace, brought ? null : metadata, assertCurrent);
    const latestWorkspace = capture.workspace;
    const attemptedRevision = capture.revision;
    assertCurrent();
    ctx.setStatus({ state: 'uploading' });
    assertCurrent();
    const normalizedWorkspace = withoutStubs(await options.normalizeWorkspace(latestWorkspace));
    assertCurrent();
    const uploadWorkspace = await options.prepareWorkspaceForUpload(normalizedWorkspace);
    assertCurrent();
    const baselineMissingAtStart = !(state.baselineTrusted && state.uploadBaseline);
    if (baselineMissingAtStart) {
      try {
        await remote.refreshCompleteUploadBaseline(assertCurrent);
      } catch (error) {
        ctx.invalidateUploadBaseline();
        throw error;
      }
      assertCurrent();
    }
    const { encoded, hadTrustedBaseline, baseline: baselineBeforeUpload } = await encodeForUpload(uploadWorkspace, assertCurrent);
    const deferredFolderSyncCount = state.deferredConversationFolderIds.size;
    const fullResyncRequired = capture.journal?.fullResyncRequired === true;
    // (A baseline that was missing has just been read from the cloud, all of it: what differs from it is all there is to send. Sending everything again cost a new device its whole history twice.)
    // Nor when the journal does not know what changed here: every conversation is looked at then, and compared with what the cloud holds. (A device that signed in for the first time sent the whole account back as it
    // had come, and every other device fetched it again.)
    const forceFullUpload = !hadTrustedBaseline;
    const uploadRows = createShadowUploadDelta(encoded, baselineBeforeUpload, { forceFull: forceFullUpload });
    const writeMigrationState = state.migrationPending || forceFullUpload;
    ctx.setStatus({
      state: 'uploading',
      enabled: state.enabled,
      pending: false,
      ...uploadCounts(encoded, uploadRows),
      fullUpload: forceFullUpload,
      fullUploadReason: forceFullUpload ? 'missing-trusted-baseline' : fullResyncRequired ? 'journal-full-resync' : null,
      baselineTrusted: Boolean(hadTrustedBaseline),
      deferredFolderSyncCount,
      skipped: encoded.skippedConversationIds.length,
      skippedConversationIds: encoded.skippedConversationIds.slice(0, 10),
      lastUploadStartedAt: options.now(),
      error: undefined,
      code: undefined,
      status: undefined,
      details: undefined,
      hint: undefined
    });
    assertCurrent();
    // (A message without an id here is given one on the way: this device learns it from the cloud.)
    const localMessageIds = new Set((uploadWorkspace.conversations || []).flatMap(conversation => (conversation.messages || []).map(message => message?.id)));
    await sendRows(uploadRows, { writeMigrationState, hadTrustedBaseline, baselineBeforeUpload, encoded, localMessageIds, assertCurrent, onSent });
    // The journal is told what was sent (not while a folder change waits: that one is not in the cloud yet). A journal changed meanwhile
    // keeps its dirty mark, and the workspace is queued again.
    let acknowledgement = null;
    if (typeof options.acknowledgeCapture === 'function' && attemptedRevision && deferredFolderSyncCount === 0) {
      acknowledgement = await options.acknowledgeCapture({ attemptedRevision, capture, assertCurrent });
      assertCurrent();
      if (acknowledgement?.acknowledged === false && !state.pendingWorkspace) {
        state.pendingWorkspace = { workspace: latestWorkspace, metadata: null, generation: state.generation };
        if (state.enabled && state.timer == null) ctx.scheduleDrain();
      }
    }
    const readyStatus = ctx.setStatus({
      state: 'ready',
      enabled: state.enabled,
      pending: Boolean(state.pendingWorkspace),
      ...uploadCounts(encoded, uploadRows),
      fullUpload: forceFullUpload,
      baselineTrusted: state.baselineTrusted,
      deferredFolderSyncCount,
      skipped: encoded.skippedConversationIds.length,
      journalAcknowledged: acknowledgement?.acknowledged,
      lastCompletedAt: options.now()
    });
    assertCurrent();
    return readyStatus;
  }

  return { resolveCaptureState, captureNow };
}
