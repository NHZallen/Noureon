import assert from 'node:assert/strict';
import test from 'node:test';

import { applyWrite } from '../../src/app/runtime/memory-notes/write-check.js';
import { createNote } from '../../src/app/runtime/memory-notes/notes.js';
import { expire } from '../../src/app/runtime/memory-notes/lifecycle.js';

const NOW = '2026-10-30T10:00:00.000Z';
const now = () => NOW;
const messages = [{ id: 'm1', role: 'user', text: '我住在台中，下週五之前要交報告。', at: '2026-10-29T08:00:00.000Z' }];
const context = { conversationId: 'c1', messages, who: 'tool', createId: () => 'n1', now };
const old = () => createNote({ id: 'taipei', text: '使用者住在台北', keywords: ['台北'], source: { conversationId: 'c0', messageIds: ['x'], quote: '我住台北' }, observedAt: '2026-05-01T00:00:00.000Z', now });

test('a date a model gives for a note that is not a date does not end the note on the spot', () => {
  for (const validUntil of ['next Friday', '', {}, 2027, 'soon']) {
    const result = applyWrite({ notes: [old()], request: { op: 'update', id: 'taipei', text: '使用者住在台中', quote: '我住在台中', validUntil }, context });
    assert.equal(result.ok, true, JSON.stringify(validUntil));
    assert.equal(result.note.validUntil, null, `a validUntil of ${JSON.stringify(validUntil)} is not kept`);
    assert.deepEqual(expire(result.notes, now).changed, [], 'and nothing expires because of it');
  }
});

test('a real date is kept, on an update as on an add', () => {
  const updated = applyWrite({ notes: [old()], request: { op: 'update', id: 'taipei', text: '使用者住在台中', quote: '我住在台中', validUntil: '2026-11-06' }, context });
  assert.equal(updated.note.validUntil, '2026-11-06');
  const added = applyWrite({ notes: [], request: { op: 'add', text: '使用者下週五前要交報告', quote: '下週五之前要交報告', validUntil: '2026-11-06' }, context });
  assert.equal(added.note.validUntil, '2026-11-06');
  const badAdd = applyWrite({ notes: [], request: { op: 'add', text: '使用者下週五前要交報告', quote: '下週五之前要交報告', validUntil: 'next Friday' }, context });
  assert.equal(badAdd.note.validUntil, null);
});
