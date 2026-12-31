import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canCommitHydratedRemote,
  cloudValuesEqual,
  enqueueRecoveringTask,
  mergeConcurrentWorkspaceAppData,
  mergeConversationVersions,
  mergeRemoteWorkspaceAppData,
  mergeWorkspaceAppData,
  settleCloudUpload,
  shouldApplyCloudRemote
} from '../src/app/sync/cloud-sync-versioning.js';

test('realtime task queue continues after an earlier task rejects', async () => {
  const errors = [];
  let ran = false;
  const recovered = enqueueRecoveringTask(
    Promise.reject(new Error('temporary realtime failure')),
    async () => { ran = true; },
    error => errors.push(error.message)
  );

  await recovered;
  assert.equal(ran, true);
  assert.deepEqual(errors, ['temporary realtime failure']);
});

test('hydrated remote snapshot cannot commit after a newer local revision starts', () => {
  assert.equal(canCommitHydratedRemote({
    startedRevision: 'revision-1',
    currentState: { localRevision: 'revision-2', dirty: true }
  }), false);
  assert.equal(canCommitHydratedRemote({
    startedRevision: 'revision-1',
    currentState: { localRevision: 'revision-1', dirty: false }
  }), true);
  assert.equal(canCommitHydratedRemote({
    startedRevision: 'revision-1',
    currentState: { localRevision: 'revision-1', dirty: false },
    activeUpload: true
  }), false);
});

test('an older in-flight upload cannot clear a newer local dirty revision', () => {
  const settled = settleCloudUpload({
    localRevision: 'revision-2',
    dirty: true
  }, 'revision-1', '2026-07-05T10:00:00.000Z');

  assert.equal(settled.complete, false);
  assert.equal(settled.state.localRevision, 'revision-2');
  assert.equal(settled.state.dirty, true);
});

test('the matching upload clears dirty state and records server time', () => {
  const settled = settleCloudUpload({
    localRevision: 'revision-2',
    dirty: true
  }, 'revision-2', '2026-07-05T10:00:01.000Z');

  assert.equal(settled.complete, true);
  assert.equal(settled.state.dirty, false);
  assert.equal(settled.state.remoteUpdatedAt, '2026-07-05T10:00:01.000Z');
});

test('remote ordering uses last server time and never overwrites dirty local state', () => {
  assert.equal(shouldApplyCloudRemote({
    dirty: true,
    remoteUpdatedAt: '2026-07-05T10:00:00.000Z'
  }, '2026-07-05T10:00:02.000Z'), false);
  assert.equal(shouldApplyCloudRemote({
    dirty: false,
    remoteUpdatedAt: '2026-07-05T10:00:00.000Z'
  }, '2026-07-05T10:00:02.000Z'), true);
});

test('sync metadata upgrade preserves a completed local answer over a remote naming snapshot', () => {
  const base = {
    id: 'conversation-1',
    title: 'New chat',
    isNaming: true,
    messages: [{ role: 'user', parts: [{ text: 'Hello' }] }]
  };
  const local = {
    conversations: [{
      ...base,
      title: 'Greeting',
      isNaming: false,
      messages: [...base.messages, { role: 'model', parts: [{ text: 'Hi there' }] }]
    }]
  };
  const remote = { conversations: [base] };

  const merged = mergeWorkspaceAppData(local, remote);
  assert.equal(merged.conversations[0].title, 'Greeting');
  assert.equal(merged.conversations[0].isNaming, false);
  assert.equal(merged.conversations[0].messages.length, 2);
});

test('record-level shadow merge preserves local-only workspace state', () => {
  const memoryState = { profileEntries: [{ id: 'memory-1' }] };
  const local = {
    conversations: [],
    folders: [],
    astras: [],
    personalMemories: [],
    memoryState,
    localUiState: { selectedPanel: 'memory' }
  };

  const merged = mergeWorkspaceAppData(local, {
    conversations: [{ id: 'remote-conversation', messages: [] }],
    folders: [],
    astras: [],
    personalMemories: []
  });

  assert.equal(merged.memoryState, memoryState);
  assert.deepEqual(merged.localUiState, { selectedPanel: 'memory' });
  assert.equal(merged.conversations[0].id, 'remote-conversation');
});

test('live remote merge cannot remove a more complete local assistant response', () => {
  const liveConversation = {
    id: 'conversation-1',
    title: 'Question',
    isNaming: true,
    messages: [
      { role: 'user', parts: [{ text: 'Question' }] },
      { role: 'model', parts: [{ text: 'Completed answer' }] }
    ]
  };
  const remoteConversation = {
    id: 'conversation-1',
    title: 'Remote title',
    isNaming: false,
    messages: [{ role: 'user', parts: [{ text: 'Question' }] }]
  };

  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [liveConversation] },
    { conversations: [remoteConversation], folders: [], astras: [], personalMemories: [] }
  );

  assert.equal(merged.conversations[0], liveConversation);
  assert.equal(merged.conversations[0].messages[1].parts[0].text, 'Completed answer');
});

test('live remote merge retains protected responses and device-only empty drafts', () => {
  const protectedConversation = { id: 'active', messages: [{ role: 'model', parts: [{ text: 'Answer' }] }] };
  const deviceOnlyDraft = { id: 'draft', isTemporary: true, deletedAt: null, messages: [] };
  const staleConversation = { id: 'deleted', messages: [] };
  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [protectedConversation, deviceOnlyDraft, staleConversation] },
    { conversations: [], folders: [], astras: [], personalMemories: [] },
    protectedConversation
  );

  assert.deepEqual(merged.conversations, [protectedConversation, deviceOnlyDraft]);
});

test('equal-content remote conversations win so folder metadata can synchronize', () => {
  const local = { id: 'conversation-1', folderId: null, messages: [{ role: 'user', parts: [{ text: 'Hi' }] }] };
  const remote = { ...local, folderId: 'folder-1' };
  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [local] },
    { conversations: [remote], folders: [], astras: [], personalMemories: [] }
  );

  assert.equal(merged.conversations[0], remote);
  assert.equal(merged.conversations[0].folderId, 'folder-1');
});

test('remote trash move wins over stale local visible conversation', () => {
  const local = {
    id: 'conversation-1',
    title: 'Visible locally',
    createdAt: '2026-07-06T01:00:00.000Z',
    lastUpdatedAt: '2026-07-06T01:05:00.000Z',
    deletedAt: null,
    messages: [{ role: 'user', parts: [{ text: 'Hi' }] }]
  };
  const remote = {
    ...local,
    deletedAt: '2026-07-06T01:10:00.000Z',
    lastUpdatedAt: '2026-07-06T01:10:00.000Z'
  };

  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [local] },
    { conversations: [remote], folders: [], astras: [], personalMemories: [] }
  );

  assert.equal(merged.conversations[0], remote);
  assert.equal(merged.conversations[0].deletedAt, '2026-07-06T01:10:00.000Z');
});

test('remote trash restore wins over stale local trashed conversation', () => {
  const local = {
    id: 'conversation-1',
    title: 'Still trashed locally',
    createdAt: '2026-07-06T01:00:00.000Z',
    lastUpdatedAt: '2026-07-06T01:10:00.000Z',
    deletedAt: '2026-07-06T01:10:00.000Z',
    messages: [{ role: 'user', parts: [{ text: 'Hi' }] }]
  };
  const remote = {
    ...local,
    deletedAt: null,
    lastUpdatedAt: '2026-07-06T01:05:00.000Z',
    stateUpdatedAt: '2026-07-06T01:15:00.000Z',
    trashStateUpdatedAt: '2026-07-06T01:15:00.000Z'
  };

  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [local] },
    { conversations: [remote], folders: [], astras: [], personalMemories: [] }
  );

  assert.equal(merged.conversations[0].deletedAt, null);
  assert.equal(merged.conversations[0].trashStateUpdatedAt, '2026-07-06T01:15:00.000Z');
  assert.equal(merged.conversations[0].lastUpdatedAt, '2026-07-06T01:10:00.000Z');
});

test('newer remote trash state wins without discarding richer local messages', () => {
  const local = {
    id: 'conversation-1',
    title: 'Completed locally',
    folderId: 'folder-1',
    archived: true,
    deletedAt: null,
    trashStateUpdatedAt: '2026-07-06T01:00:00.000Z',
    messages: [
      { role: 'user', parts: [{ text: 'Question' }] },
      { role: 'model', parts: [{ text: 'Completed local answer' }] }
    ]
  };
  const remote = {
    ...local,
    title: 'Deleted remotely',
    folderId: null,
    archived: false,
    deletedAt: '2026-07-06T01:10:00.000Z',
    stateUpdatedAt: '2026-07-06T01:10:00.000Z',
    trashStateUpdatedAt: '2026-07-06T01:10:00.000Z',
    messages: [local.messages[0]]
  };

  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [local] },
    { conversations: [remote], folders: [], astras: [], personalMemories: [] }
  ).conversations[0];

  assert.equal(merged.title, 'Completed locally');
  assert.equal(merged.messages.length, 2);
  assert.equal(merged.deletedAt, remote.deletedAt);
  assert.equal(merged.trashStateUpdatedAt, remote.trashStateUpdatedAt);
  assert.equal(merged.folderId, null);
  assert.equal(merged.archived, false);
});

test('an explicit newer restore wins over an older remote delete', () => {
  const remote = {
    id: 'conversation-1',
    deletedAt: '2026-07-06T01:10:00.000Z',
    stateUpdatedAt: '2026-07-06T01:10:00.000Z',
    trashStateUpdatedAt: '2026-07-06T01:10:00.000Z',
    messages: [{ role: 'user', parts: [{ text: 'Question' }] }]
  };
  const local = {
    ...remote,
    deletedAt: null,
    stateUpdatedAt: '2026-07-06T01:20:00.000Z',
    trashStateUpdatedAt: '2026-07-06T01:20:00.000Z'
  };

  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [local] },
    { conversations: [remote], folders: [], astras: [], personalMemories: [] }
  ).conversations[0];

  assert.equal(merged.deletedAt, null);
  assert.equal(merged.trashStateUpdatedAt, local.trashStateUpdatedAt);
});

test('delete wins equal or unknown trash clocks and invalid markers fall back to deletedAt', () => {
  const active = {
    id: 'conversation-1',
    deletedAt: null,
    trashStateUpdatedAt: '2026-07-06T01:10:00.000Z',
    messages: []
  };
  const equalDelete = {
    ...active,
    deletedAt: '2026-07-06T01:10:00.000Z'
  };
  const equalMerged = mergeRemoteWorkspaceAppData(
    { conversations: [active] },
    { conversations: [equalDelete], folders: [], astras: [], personalMemories: [] }
  ).conversations[0];
  assert.equal(equalMerged.deletedAt, equalDelete.deletedAt);

  const unknownActive = { id: 'conversation-2', deletedAt: null, trashStateUpdatedAt: 'invalid', messages: [] };
  const unknownDelete = { ...unknownActive, deletedAt: 'also-invalid' };
  const unknownMerged = mergeRemoteWorkspaceAppData(
    { conversations: [unknownActive] },
    { conversations: [unknownDelete], folders: [], astras: [], personalMemories: [] }
  ).conversations[0];
  assert.equal(unknownMerged.deletedAt, 'also-invalid');

  const newerDelete = {
    ...active,
    trashStateUpdatedAt: 'invalid',
    deletedAt: '2026-07-06T01:20:00.000Z'
  };
  const fallbackMerged = mergeRemoteWorkspaceAppData(
    { conversations: [active] },
    { conversations: [newerDelete], folders: [], astras: [], personalMemories: [] }
  ).conversations[0];
  assert.equal(fallbackMerged.deletedAt, newerDelete.deletedAt);
});

test('newer same-state trash clock is retained while richer content stays local', () => {
  const local = {
    id: 'conversation-1',
    deletedAt: null,
    stateUpdatedAt: '2026-07-06T01:10:00.000Z',
    trashStateUpdatedAt: '2026-07-06T01:10:00.000Z',
    messages: [
      { role: 'user', parts: [{ text: 'Question' }] },
      { role: 'model', parts: [{ text: 'Local answer' }] }
    ]
  };
  const remote = {
    ...local,
    stateUpdatedAt: '2026-07-06T01:20:00.000Z',
    trashStateUpdatedAt: '2026-07-06T01:20:00.000Z',
    messages: [local.messages[0]]
  };

  const merged = mergeRemoteWorkspaceAppData(
    { conversations: [local] },
    { conversations: [remote], folders: [], astras: [], personalMemories: [] }
  ).conversations[0];

  assert.equal(merged.messages.length, 2);
  assert.equal(merged.deletedAt, null);
  assert.equal(merged.trashStateUpdatedAt, remote.trashStateUpdatedAt);
  assert.equal(merged.stateUpdatedAt, remote.stateUpdatedAt);
});

test('three-way workspace merge keeps remote AI and move-out while preserving unrelated local folder state', () => {
  const baseConversation = {
    id: 'conversation-1',
    folderId: 'folder-1',
    messages: [{ role: 'user', parts: [{ text: 'Question' }] }]
  };
  const baseFolder = { id: 'folder-1', isOpen: false, conversationIds: ['conversation-1'] };
  const base = { conversations: [baseConversation], folders: [baseFolder], astras: [], personalMemories: [] };
  const local = {
    ...base,
    folders: [{ ...baseFolder, isOpen: true }]
  };
  const remote = {
    ...base,
    conversations: [{
      ...baseConversation,
      folderId: null,
      messages: [...baseConversation.messages, { role: 'model', parts: [{ text: 'Answer' }] }]
    }],
    folders: [{ ...baseFolder, conversationIds: [] }]
  };

  const merged = mergeConcurrentWorkspaceAppData(base, local, remote);

  assert.equal(merged.conversations[0].folderId, null);
  assert.equal(merged.conversations[0].messages[1].parts[0].text, 'Answer');
  assert.equal(merged.folders[0].isOpen, true);
  assert.deepEqual(merged.folders[0].conversationIds, []);
});

test('three-way merge also preserves local-only top-level workspace fields', () => {
  const base = { conversations: [], folders: [], astras: [], personalMemories: [] };
  const local = { ...base, memoryState: { legacyInbox: [{ id: 'local-only' }] } };
  const remote = { ...base };

  const merged = mergeConcurrentWorkspaceAppData(base, local, remote);

  assert.deepEqual(merged.memoryState, local.memoryState);
});

test('cloud value comparison ignores object property insertion order', () => {
  assert.equal(cloudValuesEqual(
    { conversations: [{ id: '1', title: 'Hello' }], folders: [] },
    { folders: [], conversations: [{ title: 'Hello', id: '1' }] }
  ), true);
});

test('a conversation cut back by an edit wins over the longer copy it was cut from, and the longer one wins where nothing was cut', () => {
  const message = (text) => ({ role: 'user', parts: [{ text }] });
  const longer = { id: 'c', lastUpdatedAt: '2026-10-01T11:00:00.000Z', messages: ['A', 'a', 'B', 'b', 'C', 'c'].map(message) };
  const cut = { id: 'c', lastUpdatedAt: '2026-10-01T12:00:00.000Z', messagesCutAt: '2026-10-01T12:00:00.000Z', messages: ['A', 'a', 'B*', 'b*'].map(message) };

  assert.equal(mergeWorkspaceAppData({ conversations: [cut] }, { conversations: [longer] }).conversations[0].messages.length, 4, 'local was cut: it is kept');
  assert.equal(mergeRemoteWorkspaceAppData({ conversations: [cut] }, { conversations: [longer] }).conversations[0].messages.length, 4, 'the copy refreshed from the cloud does not bring them back');
  assert.equal(mergeWorkspaceAppData({ conversations: [longer] }, { conversations: [cut] }).conversations[0].messages.length, 4, 'another device that has the longer one takes the cut');
  const plainShort = { ...cut, messagesCutAt: undefined };
  assert.equal(mergeWorkspaceAppData({ conversations: [plainShort] }, { conversations: [longer] }).conversations[0].messages.length, 6, 'no cut: more messages still win, as before');
  const later = { ...cut, messagesCutAt: '2026-10-01T13:00:00.000Z', messages: ['A', 'a'].map(message) };
  assert.equal(mergeWorkspaceAppData({ conversations: [cut] }, { conversations: [later] }).conversations[0].messages.length, 2, 'the later cut wins');
  const grown = { ...cut, messages: [...cut.messages, message('D'), message('d')] };
  assert.equal(mergeWorkspaceAppData({ conversations: [cut] }, { conversations: [grown] }).conversations[0].messages.length, 6, 'the same cut: more messages win again');
});

test('a chat written in at two places at once keeps the messages of both, in the order of the cloud, with a question before its answer', () => {
  const at = (seconds) => new Date(Date.UTC(2026, 11, 26, 12, 0, seconds)).toISOString();
  const m = (id, role, text, seconds) => ({ id, role, parts: [{ text }], createdAt: at(seconds) });
  const start = [m('q1', 'user', 'one', 1), m('a1', 'model', 'first', 2)];
  const chat = (messages, rest = {}) => ({ id: 'c', messages, lastUpdatedAt: at(9), ...rest });
  const merged = (local, remote) => mergeWorkspaceAppData({ conversations: [local] }, { conversations: [remote] }).conversations[0];
  const ids = (local, remote) => merged(local, remote).messages.map((message) => message.id);
  const mine = [m('q2', 'user', 'two', 5), m('a2', 'model', 'second', 6)];
  const theirs = [m('q3', 'user', 'three', 5), m('a3', 'model', 'third', 6)];

  assert.deepEqual(ids(chat([...start, ...mine]), chat([...start, ...theirs])), ['q1', 'a1', 'q3', 'a3', 'q2', 'a2']);
  assert.deepEqual(ids(chat([...start, ...mine]), chat([...start, ...theirs, mine[1]])), ['q1', 'a1', 'q3', 'a3', 'q2', 'a2'], 'the server had written the answer already: the question comes before it');
  assert.deepEqual(ids(chat([...start, mine[0]]), chat([...start, m('task', 'model', 'The news of today', 5)])), ['q1', 'a1', 'task', 'q2'], 'the result of a scheduled task stays');
  assert.deepEqual(ids(chat([...start, ...mine]), chat(start)), ['q1', 'a1', 'q2', 'a2']);
  assert.deepEqual(ids(chat(start), chat([...start, ...theirs])), ['q1', 'a1', 'q3', 'a3']);
  // What an edit cut away does not come back; what was written after the cut stays.
  const cut = [m('q1b', 'user', 'one, edited', 7), m('a1b', 'model', 'again', 8)];
  assert.deepEqual(ids(chat(cut, { messagesCutAt: at(6) }), chat([...start, ...theirs])), ['q1b', 'a1b']);
  assert.deepEqual(ids(chat([...start, ...theirs]), chat(cut, { messagesCutAt: at(6) })), ['q1b', 'a1b']);
  assert.deepEqual(ids(chat([...start, m('late', 'user', 'after', 9)]), chat(cut, { messagesCutAt: at(6) })), ['q1b', 'a1b', 'late']);
  // A cut both have heard of says nothing about a new message, whatever the clock of the device says.
  assert.deepEqual(ids(chat([...cut, m('slow', 'user', 'a clock that is behind', 2)], { messagesCutAt: at(6) }), chat([...cut, ...theirs.map((message) => ({ ...message, createdAt: at(9) }))], { messagesCutAt: at(6) })), ['q1b', 'a1b', 'q3', 'a3', 'slow']);
  // A message that had no id yet is the one that came back from the cloud with one, and takes it.
  const { id: _none, ...plain } = mine[0];
  const again = merged(chat([...start, plain, m('a2', 'model', 'second, and longer than before', 6)]), chat([...start, mine[0], theirs[0]]));
  assert.deepEqual(again.messages.map((message) => message.id), ['q1', 'a1', 'q2', 'q3', 'a2']);
  // Two people never write in the same millisecond, two devices can: other words are another message.
  assert.deepEqual(ids(chat([...start, mine[0]]), chat([...start, theirs[0]])), ['q1', 'a1', 'q3', 'q2']);
});

// ---- field by field (NOU-284) ----
const chatOf = more => ({ id: 'c', title: 'Old', pinned: false, archived: false, folderId: null, createdAt: '2026-12-30T00:00:00.000Z', lastUpdatedAt: '2026-12-30T00:00:00.000Z', messages: [{ id: '1', role: 'user', parts: [{ text: 'hi' }], createdAt: '2026-12-30T00:00:00.000Z' }], ...more });

test('with what a chat was like before, a rename on one side and a pin on the other are both kept, whichever side has more messages', () => {
  const more = [...chatOf().messages, { id: '2', role: 'user', parts: [{ text: 'more' }], createdAt: '2026-12-30T00:01:00.000Z' }];
  for (const [mine, theirs] of [[{}, {}], [{ messages: more }, {}], [{}, { messages: more }]]) {
    const merged = mergeConversationVersions(chatOf({ title: 'New', ...mine }), chatOf({ pinned: true, ...theirs }), chatOf());
    assert.deepEqual([merged.title, merged.pinned, merged.messages.length], ['New', true, mine.messages || theirs.messages ? 2 : 1]);
  }
});

test('a chat nothing was changed in here takes every field of the cloud, and keeps the messages only it has', () => {
  const mine = chatOf({ messages: [...chatOf().messages, { id: '2', role: 'user', parts: [{ text: 'mine' }], createdAt: '2026-12-30T00:01:00.000Z' }] });
  const merged = mergeConversationVersions(mine, chatOf({ title: 'Theirs', archived: true }), mine);
  assert.deepEqual([merged.title, merged.archived, merged.messages.map(message => message.id)], ['Theirs', true, ['1', '2']]);
  // Both say the same, each in its own way: this side's stays, the very object, so that nobody takes it for a change and writes it again.
  const here = chatOf();
  const [message] = here.messages;
  const cloud = chatOf({ pinned: undefined, council: null, isNaming: false, stateUpdatedAt: here.lastUpdatedAt, messages: [{ ...message, status: 'complete', deletedAt: null }] });
  assert.equal(mergeConversationVersions(here, cloud, here), here);
  assert.equal(mergeConversationVersions(here, cloud), here);
  for (const said of [{ status: 'error' }, { parts: [{ text: 'else' }] }, { metadata: { serverError: { code: 1 } } }, { id: '9' }]) assert.notEqual(mergeConversationVersions(here, { ...cloud, messages: [{ ...cloud.messages[0], ...said }] }, here), here, JSON.stringify(said));
});

test('a field both changed stays as it is here, and an empty field is empty however it is written', () => {
  const merged = mergeConversationVersions(chatOf({ title: 'Mine', council: undefined }), chatOf({ title: 'Theirs', council: { members: ['a'] } }), chatOf({ council: null }));
  assert.equal(merged.title, 'Mine');
  assert.deepEqual(merged.council, { members: ['a'] });
});

