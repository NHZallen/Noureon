import assert from 'node:assert/strict';
import test from 'node:test';

import { createSecurityNotices, securityNoticeMailFor } from '../../server/security-notices.js';
import { createUpstreamFetch } from '../../server/upstream-fetch.js';
import { createOfficePdfConverter } from '../../server/office-pdf.js';

// A name that a person sends must be looked up in a table only when the table has it itself: `constructor` and `toString` are on every object.
const INHERITED = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'];

test('a security notice for an event the table does not name is refused, whatever the name of the event', async () => {
  const mailer = { configured: true, send: async () => { throw new Error('no mail must go'); } };
  const notices = createSecurityNotices({ mailer, appUrl: 'https://noureon.example' });
  for (const event of INHERITED) {
    await assert.rejects(() => notices.send({ userId: 'u1', email: 'a@b.example', event }), (error) => error.code === 'invalid_event', event);
    assert.throws(() => securityNoticeMailFor({ event, time: Date.now() }), (error) => error.code === 'invalid_event', event);
  }
});

test('the chat of OpenCode takes only its own formats', async () => {
  const calls = [];
  const search = createUpstreamFetch({ fetchImpl: async (url) => { calls.push(String(url)); return new Response('{}'); } });
  for (const format of INHERITED) {
    const response = await search(`/api/opencode-chat?format=${format}`, { method: 'POST', headers: { authorization: 'Bearer key-key-key' }, body: '{}' });
    assert.equal(response.status, 400, format);
  }
  assert.deepEqual(calls, []);
  const fine = await search('/api/opencode-chat?format=messages', { method: 'POST', headers: { authorization: 'Bearer key-key-key' }, body: '{}' });
  assert.equal(fine.status, 200);
  assert.match(calls[0], /\/messages$/);
});

test('a file whose type is the name of something every object has is not an office file', async () => {
  const converter = createOfficePdfConverter({ host: { configured: true, getSandbox: () => { throw new Error('the sandbox must not be asked'); } }, derived: { read: async () => null } });
  for (const mimeType of INHERITED) assert.equal(await converter.convert({ userId: 'u1', inline: { mimeType, name: 'a', data: 'QUJD' } }), null, mimeType);
});
