import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { callWith, createDatabase } from '../helpers/database/supabase-database.js';
import { applyRemoteDeltaPage, createRemoteBaseline } from '../../src/app/sync/cloud-sync-v2-baseline.js';
import { watermarkToReadFrom } from '../../src/app/sync/cloud-sync-v2-check.js';

// What the sync asks of the database since 20261230200000 (docs/superpowers/specs/2026-12-30-sync-plan.md, first step).

let database;
let ada;
let A;
test.before(async () => { database = await createDatabase(); ada = await database.createUser(); A = database.asUser(ada); });
test.after(async () => { await database.close(); });

const chat = (more = {}) => ({ id: randomUUID(), title: 'Old', summary: '', model: 'm', provider: 'p', folder_id: null, metadata: { council: { members: ['a'] }, isRenamed: false }, archived: false, pinned: false, created_at: '2026-12-30T00:00:00Z', deleted_at: null, ...more });
const stored = async (id) => (await A.query(`select title, pinned, archived, folder_id, metadata from public.workspace_conversations where id = '${id}'`))[0];

test('only the fields a page says it changed go over what is stored', async () => {
  const row = chat();
  await callWith(A, 'upsert_workspace_conversations', [row]);
  await callWith(A, 'upsert_workspace_conversations', [{ ...row, pinned: true, metadata: { ...row.metadata, reasoningEffort: 'high' }, changed: ['pinned', 'metadata.reasoningEffort'] }]);
  // The phone has not heard of the pin.
  await callWith(A, 'upsert_workspace_conversations', [{ ...row, title: 'New', metadata: { isRenamed: true }, changed: ['title', 'metadata.isRenamed', 'metadata.council'] }]);
  const now = await stored(row.id);
  assert.deepEqual([now.title, now.pinned], ['New', true]);
  assert.deepEqual(now.metadata, { isRenamed: true, reasoningEffort: 'high' }, 'one entry set, one taken out, one of the other device kept');
});

test('a page that says nothing (an older one) writes the whole row as before, and so does a chat that is new', async () => {
  const row = chat({ pinned: true, changed: ['title'] });
  await callWith(A, 'upsert_workspace_conversations', [row]);
  assert.equal((await stored(row.id)).pinned, true, 'new: all of it is taken');
  const { changed: _changed, ...whole } = row;
  await callWith(A, 'upsert_workspace_conversations', [{ ...whole, pinned: false }]);
  assert.equal((await stored(row.id)).pinned, false);
});

test('a page that names nobody\'s fields but its own cannot take the row, nor is it stopped by a project that is gone', async () => {
  const row = chat();
  await callWith(A, 'upsert_workspace_conversations', [row]);
  await callWith(A, 'upsert_workspace_conversations', [{ ...row, title: 'New', folder_id: randomUUID(), changed: ['title', 'user_id', 'id', 'sync_seq'], user_id: randomUUID(), sync_seq: 1 }]);
  const now = await stored(row.id);
  assert.deepEqual([now.title, now.folder_id], ['New', null]);
  await assert.rejects(callWith(A, 'upsert_workspace_conversations', [{ ...row, folder_id: randomUUID(), changed: ['folder_id'] }]), /folder not found/i);
});

test('a project too is changed field by field', async () => {
  const folder = { id: randomUUID(), name: 'Old', color: 'gray', icon: 'default', text_color: 'gray', instructions: 'Be short.', pinned: false, sources: [], memory_scope: 'default', deleted_at: null };
  await callWith(A, 'upsert_workspace_folders', [folder]);
  await callWith(A, 'upsert_workspace_folders', [{ ...folder, instructions: 'Be long.', changed: ['instructions'] }]);
  await callWith(A, 'upsert_workspace_folders', [{ ...folder, name: 'New', changed: ['name'] }]);
  const [now] = await A.query(`select name, instructions from public.workspace_folders where id = '${folder.id}'`);
  assert.deepEqual(now, { name: 'New', instructions: 'Be long.' });
});

test('the numbers the cloud gives are those of a copy that was read from it, of this person alone', async () => {
  const bob = database.asUser(await database.createUser());
  await callWith(bob, 'upsert_workspace_conversations', [chat()]);
  const row = chat();
  await callWith(A, 'upsert_workspace_conversations', [row]);
  await callWith(A, 'upsert_workspace_messages', [0, 1].map((sequence) => ({ id: randomUUID(), conversation_id: row.id, role: 'user', parts: [{ text: 'hi' }], metadata: {}, status: 'complete', sequence, created_at: '2026-12-30T00:00:00Z', deleted_at: null })));
  const gone = chat();
  await callWith(A, 'upsert_workspace_conversations', [gone]);
  await A.query('select public.permanently_delete_workspace_conversations($1)', [[gone.id]]);
  const read = async (from) => {
    const [{ page }] = await A.query('select public.fetch_workspace_delta($1, 1000) as page', [from.watermark]);
    return applyRemoteDeltaPage(from, page);
  };
  const summary = async () => (await A.query('select public.workspace_sync_summary() as s'))[0].s;
  const copy = await read(createRemoteBaseline({ userId: ada, watermark: '0', rows: { folders: [], conversations: [], messages: [], astras: [], tombstones: [] } }));
  assert.equal(watermarkToReadFrom(copy, await summary()), null, 'alike');
  // One message is missing.
  const lost = copy.rows.messages.find((entry) => entry.conversation_id === row.id);
  const without = { ...copy, rows: { ...copy.rows, messages: copy.rows.messages.filter((entry) => entry !== lost) } };
  const from = watermarkToReadFrom(without, await summary());
  assert.ok(Number(from) < Number(lost.sync_seq));
  assert.equal(watermarkToReadFrom(copy, { ...await summary(), seq: '1' }), undefined, 'the cloud has moved on: it is not told now');
  assert.deepEqual(await database.asUser(await database.createUser()).query('select public.workspace_sync_summary() as s'), [{ s: { seq: '0', others: {}, conversations: [] } }]);
});
