import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countShadowUploadRows,
  createShadowUploadDelta,
  markCutMessagesDeleted,
  mergeShadowUploadIntoBaseline
} from '../src/app/sync/cloud-sync-v2-delta.js';

const encodedWorkspace = () => ({
  folders: [{
    id: 'folder-1',
    user_id: 'user-1',
    name: 'Folder',
    color: 'blue',
    icon: 'default',
    text_color: 'white',
    deleted_at: null
  }],
  conversations: [{
    id: 'conversation-1',
    user_id: 'user-1',
    folder_id: 'folder-1',
    title: 'Title',
    summary: '',
    model: 'model',
    provider: 'provider',
    metadata: { pinnedBy: 'client' },
    archived: false,
    pinned: false,
    created_at: '2026-07-15T00:00:00.000Z',
    deleted_at: null
  }],
  messages: [{
    id: 'message-1',
    user_id: 'user-1',
    conversation_id: 'conversation-1',
    role: 'user',
    parts: [{ text: 'Hello' }],
    metadata: {},
    status: 'complete',
    sequence: 0,
    created_at: '2026-07-15T00:00:00.000Z',
    deleted_at: null
  }],
  astras: [{
    id: 'astra-1',
    user_id: 'user-1',
    name: 'Noura',
    description: '',
    instructions: 'Help',
    metadata: { color: 'blue' }
  }],
  skippedConversationIds: []
});

const shadowCollections = ['folders', 'conversations', 'messages', 'astras'];

function remoteWorkspaceFromEncoded(encoded = encodedWorkspace()) {
  return Object.fromEntries(shadowCollections.map(collection => [
    collection,
    encoded[collection].map(row => ({
      ...row,
      ...(collection === 'astras' ? { deleted_at: null } : {}),
      updated_at: '2026-07-15T00:05:00.000Z',
      sync_seq: 10
    }))
  ]));
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

test('identical remote rows are omitted even when they contain server-only timestamps', () => {
  const encoded = encodedWorkspace();
  const remote = remoteWorkspaceFromEncoded(encoded);

  const delta = createShadowUploadDelta(encoded, remote);

  assert.equal(countShadowUploadRows(delta), 0);
});

test('only new or changed rows are selected and remote-only rows are not treated as deletion', () => {
  const encoded = encodedWorkspace();
  encoded.conversations[0] = { ...encoded.conversations[0], title: 'Changed locally' };
  encoded.messages.push({
    ...encoded.messages[0],
    id: 'message-2',
    sequence: 1,
    parts: [{ text: 'New message' }]
  });
  const remote = remoteWorkspaceFromEncoded();
  remote.conversations.push({ ...remote.conversations[0], id: 'remote-only' });

  const delta = createShadowUploadDelta(encoded, remote);

  assert.deepEqual(delta.folders, []);
  assert.deepEqual(delta.astras, []);
  assert.deepEqual(delta.conversations.map(row => row.id), ['conversation-1']);
  assert.deepEqual(delta.messages.map(row => row.id), ['message-2']);
  assert.equal(delta.conversations.some(row => row.id === 'remote-only'), false);
});

test('full recovery selects every local row regardless of the baseline', () => {
  const encoded = encodedWorkspace();
  const delta = createShadowUploadDelta(encoded, encoded, { forceFull: true });

  assert.equal(countShadowUploadRows(delta), 4);
  assert.deepEqual(delta.folders, encoded.folders);
  assert.deepEqual(delta.conversations, encoded.conversations);
  assert.deepEqual(delta.messages, encoded.messages);
  assert.deepEqual(delta.astras, encoded.astras);
  assert.notEqual(delta.folders, encoded.folders);
  assert.notEqual(delta.conversations, encoded.conversations);
  assert.notEqual(delta.messages, encoded.messages);
  assert.notEqual(delta.astras, encoded.astras);
});

test('successful delta rows update the comparison baseline without dropping remote-only rows', () => {
  const baseline = remoteWorkspaceFromEncoded();
  baseline.conversations.push({ ...baseline.conversations[0], id: 'remote-only' });
  const changed = {
    folders: [],
    conversations: [{ ...baseline.conversations[0], title: 'Updated' }],
    messages: [],
    astras: []
  };

  const next = mergeShadowUploadIntoBaseline(baseline, changed);

  assert.equal(next.conversations.length, 2);
  assert.equal(next.conversations.find(row => row.id === 'conversation-1').title, 'Updated');
  assert.equal(
    next.conversations.find(row => row.id === 'conversation-1').updated_at,
    '2026-07-15T00:05:00.000Z'
  );
  assert.equal(next.conversations.find(row => row.id === 'conversation-1').sync_seq, 10);
  assert.ok(next.conversations.some(row => row.id === 'remote-only'));
});

test('active Astra rows differ from remote deletion tombstones but match an explicit active null', () => {
  const encoded = encodedWorkspace();
  const remote = remoteWorkspaceFromEncoded(encoded);

  assert.deepEqual(createShadowUploadDelta(encoded, remote).astras, []);

  remote.astras[0] = {
    ...remote.astras[0],
    deleted_at: '2026-07-15T00:10:00.000Z'
  };
  assert.deepEqual(
    createShadowUploadDelta(encoded, remote).astras.map(row => row.id),
    ['astra-1']
  );
});

test('a column of the cloud that the page does not know is no reason to send a row again', () => {
  const encoded = encodedWorkspace();
  const remote = remoteWorkspaceFromEncoded(encoded);
  // What fetch_workspace_delta really gives: every column of the table, those of shared projects too.
  remote.folders[0] = { ...remote.folders[0], shared_at: null, invite_link_generation: 0 };
  remote.conversations[0] = { ...remote.conversations[0], shared_project_id: null, shared_project_owner: null, a_later_column: 1 };
  const delta = createShadowUploadDelta(encoded, remote);
  for (const collection of shadowCollections) assert.deepEqual(delta[collection], [], collection);

  // A real change is still seen, and a field of the page that has no column is still sent.
  encoded.conversations[0].title = 'Another title';
  encoded.folders[0].something_new = true;
  const changed = createShadowUploadDelta(encoded, remote);
  assert.deepEqual(changed.conversations.map(row => row.id), ['conversation-1']);
  assert.deepEqual(changed.folders.map(row => row.id), ['folder-1']);
});

test('duplicate and invalid rows remain conservative upload candidates', () => {
  const encoded = encodedWorkspace();
  encoded.conversations.push({ ...encoded.conversations[0] });
  encoded.astras.push(null);
  const remote = remoteWorkspaceFromEncoded(encodedWorkspace());
  remote.messages.push({ ...remote.messages[0] });
  remote.folders.push(null);

  const delta = createShadowUploadDelta(encoded, remote);

  assert.equal(delta.folders.length, 1);
  assert.equal(delta.conversations.length, 2);
  assert.equal(delta.messages.length, 1);
  assert.deepEqual(delta.astras, [null]);
});

test('baseline merge preserves duplicate ambiguity and neither helper mutates its inputs', () => {
  const encoded = deepFreeze(encodedWorkspace());
  const remoteSource = remoteWorkspaceFromEncoded(encodedWorkspace());
  remoteSource.folders.push({ ...remoteSource.folders[0] });
  const remote = deepFreeze(remoteSource);
  const encodedBefore = JSON.stringify(encoded);
  const remoteBefore = JSON.stringify(remote);

  const delta = createShadowUploadDelta(encoded, remote);
  const next = mergeShadowUploadIntoBaseline(remote, {
    folders: [{ ...encoded.folders[0], name: 'Changed' }]
  });

  assert.equal(JSON.stringify(encoded), encodedBefore);
  assert.equal(JSON.stringify(remote), remoteBefore);
  assert.deepEqual(delta.folders.map(row => row.id), ['folder-1']);
  assert.equal(next.folders.length, 3);
  assert.equal(next.folders.filter(row => row.id === 'folder-1').length, 3);
  assert.notEqual(next.folders, remote.folders);
  assert.notEqual(next.folders[0], remote.folders[0]);
});

const remoteMessage = (id, sequence, createdAt, extra = {}) => ({
  id,
  user_id: 'user-1',
  conversation_id: 'conversation-1',
  role: sequence % 2 ? 'model' : 'user',
  parts: [{ text: id }],
  metadata: null,
  status: 'complete',
  sequence,
  created_at: createdAt,
  deleted_at: null,
  updated_at: '2026-10-01T10:00:00.000Z',
  sync_seq: 7,
  ...extra
});

test('a conversation cut back by an edit has the cloud\'s messages past its end sent as deleted, and nothing else', () => {
  const cutAt = '2026-10-01T12:00:00.000Z';
  // A B C each with an answer on the cloud; B was edited, so the conversation is A, A\', B* (and B*\' is still being written).
  const baseline = { messages: [
    remoteMessage('a', 0, '2026-10-01T11:00:00.000Z'), remoteMessage('a2', 1, '2026-10-01T11:00:01.000Z'),
    remoteMessage('b', 2, '2026-10-01T11:01:00.000Z'), remoteMessage('b2', 3, '2026-10-01T11:01:01.000Z'),
    remoteMessage('c', 4, '2026-10-01T11:02:00.000Z'), remoteMessage('c2', 5, '2026-10-01T11:02:01.000Z'),
    // Written by another device after the cut: not the cut\'s to remove.
    remoteMessage('late', 6, '2026-10-01T12:30:00.000Z'),
    remoteMessage('gone', 7, '2026-10-01T11:03:00.000Z', { deleted_at: '2026-10-01T11:30:00.000Z' })
  ] };
  const encoded = {
    conversations: [{ id: 'conversation-1', metadata: { messagesCutAt: cutAt } }, { id: 'conversation-2', metadata: {} }],
    messages: [
      remoteMessage('a', 0, '2026-10-01T11:00:00.000Z'), remoteMessage('a2', 1, '2026-10-01T11:00:01.000Z'),
      remoteMessage('b', 2, '2026-10-01T12:00:05.000Z', { parts: [{ text: 'B edited' }] })
    ]
  };
  const marked = markCutMessagesDeleted(encoded, baseline, '2026-10-01T12:01:00.000Z');
  const removed = marked.messages.slice(0, -encoded.messages.length);
  assert.deepEqual(removed.map((row) => [row.id, row.sequence, row.deleted_at]), [
    ['b2', 3, '2026-10-01T12:01:00.000Z'],
    ['c', 4, '2026-10-01T12:01:00.000Z'],
    ['c2', 5, '2026-10-01T12:01:00.000Z']
  ]);
  assert.deepEqual(Object.keys(removed[0]).sort(), ['conversation_id', 'created_at', 'deleted_at', 'id', 'metadata', 'parts', 'role', 'sequence', 'status', 'user_id'], 'only what the upload takes: no server fields');
  assert.equal(marked.messages.slice(-3).every((row, index) => row === encoded.messages[index]), true, 'the conversation itself is as it was');
});

test('what was cut away gives up its place to a message that came after the cut, before that one is sent', () => {
  const baseline = { messages: [remoteMessage('a', 0, '2026-10-01T11:00:00.000Z'), remoteMessage('old', 1, '2026-10-01T11:01:00.000Z'), remoteMessage('late', 2, '2026-10-01T12:30:00.000Z')] };
  const encoded = { conversations: [{ id: 'conversation-1', metadata: { messagesCutAt: '2026-10-01T12:00:00.000Z' } }], messages: [baseline.messages[0], { ...baseline.messages[2], sequence: 1 }] };
  const [aside, ...rest] = markCutMessagesDeleted(encoded, baseline, '2026-10-01T12:40:00.000Z').messages;
  assert.deepEqual([aside.id, aside.deleted_at], ['old', '2026-10-01T12:40:00.000Z']);
  assert.ok(aside.sequence < 0);
  assert.deepEqual(rest.map((row) => row.id), ['a', 'late']);
  // One that is deleted already and stands in the way is put aside too, and keeps the time of its deletion.
  baseline.messages[1].deleted_at = '2026-10-01T12:00:01.000Z';
  assert.equal(markCutMessagesDeleted(encoded, baseline, '2026-10-01T12:40:00.000Z').messages[0].deleted_at, '2026-10-01T12:00:01.000Z');
});

test('without a cut, or without anything past the end, nothing is marked', () => {
  const baseline = { messages: [remoteMessage('a', 0, '2026-10-01T11:00:00.000Z'), remoteMessage('b', 1, '2026-10-01T11:00:01.000Z')] };
  const longer = { conversations: [{ id: 'conversation-1', metadata: {} }], messages: [remoteMessage('a', 0, '2026-10-01T11:00:00.000Z')] };
  assert.equal(markCutMessagesDeleted(longer, baseline), longer, 'a conversation that was never cut keeps what the cloud has');
  const whole = { conversations: [{ id: 'conversation-1', metadata: { messagesCutAt: '2026-10-01T12:00:00.000Z' } }], messages: baseline.messages };
  assert.equal(markCutMessagesDeleted(whole, baseline), whole, 'the cut was already sent');
  assert.equal(markCutMessagesDeleted({}, {}).messages, undefined);
});
