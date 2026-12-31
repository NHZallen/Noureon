import assert from 'node:assert/strict';
import { createCipheriv, randomBytes } from 'node:crypto';
import test from 'node:test';

import { loadConfig } from '../../server/config.js';
import { createKeyVault } from '../../server/key-vault.js';

const MASTER = randomBytes(32);
const vaultOf = (version = 1, key = MASTER) => createKeyVault([{ version, key: key.toString('base64') }]);
const ADA = '123e4567-e89b-12d3-a456-426614174000';
const BOB = '223e4567-e89b-12d3-a456-426614174001';

// The form that was made before every person had a key of their own: sealed with the master key itself.
const legacyEnvelope = (secrets, { userId, messageId }, key = MASTER) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${userId}:${messageId}`, 'utf8'));
  const sealed = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()]);
  return ['nk1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), sealed.toString('base64')].join('.');
};

test('what is sealed now is in the form with a key of the person, and opens only for that person and message', () => {
  const vault = vaultOf();
  const { envelope, keyVersion } = vault.seal({ gemini: 'AIza-secret' }, { userId: ADA, messageId: 'm1' });
  assert.match(envelope, /^nk2\./);
  assert.equal(vault.inspect(envelope, keyVersion, { userId: ADA, messageId: 'm1' }).current, true);
  assert.deepEqual(vault.open(envelope, keyVersion, { userId: ADA, messageId: 'm1' }), { gemini: 'AIza-secret' });
  assert.throws(() => vault.open(envelope, keyVersion, { userId: BOB, messageId: 'm1' }), /cannot be opened/);
  assert.throws(() => vault.open(envelope, keyVersion, { userId: ADA, messageId: 'm2' }), /cannot be opened/);
  assert.doesNotMatch(envelope, /AIza-secret/);
});

test('every person has a different key: the same secrets sealed for two people share nothing that would open the other\'s', () => {
  const vault = vaultOf();
  const a = vault.seal({ k: 'same' }, { userId: ADA, messageId: 'm' }).envelope.split('.');
  const b = vault.seal({ k: 'same' }, { userId: BOB, messageId: 'm' }).envelope.split('.');
  assert.notEqual(a[3], b[3]);
  // A person's envelope moved under another person's name (the associated data changed to match) still does not open: their key is different.
  const moved = a.join('.');
  const forged = createKeyVault([{ version: 1, key: MASTER.toString('base64') }]);
  assert.throws(() => forged.open(moved, 1, { userId: BOB, messageId: 'm' }), /cannot be opened/);
});

test('the older form (the master key itself) still opens, is not current, and a changed byte or a wrong key does not open', () => {
  const vault = vaultOf();
  const old = legacyEnvelope({ v: 'kept' }, { userId: ADA, messageId: 'm1' });
  assert.deepEqual(vault.open(old, 1, { userId: ADA, messageId: 'm1' }), { v: 'kept' });
  assert.equal(vault.inspect(old, 1, { userId: ADA, messageId: 'm1' }).current, false);
  assert.throws(() => vaultOf(1, randomBytes(32)).open(old, 1, { userId: ADA, messageId: 'm1' }), /cannot be opened/);
  const parts = vault.seal({ v: 'x' }, { userId: ADA, messageId: 'm1' }).envelope.split('.');
  parts[3] = Buffer.from(parts[3], 'base64').map((byte, index) => (index === 0 ? byte ^ 1 : byte)).toString('base64');
  assert.throws(() => vault.open(parts.join('.'), 1, { userId: ADA, messageId: 'm1' }), /cannot be opened/);
});

test('a master key that is replaced: the new one seals, the previous one still opens both forms it made, and an envelope of the old master is not current', () => {
  const previous = randomBytes(32);
  const oldVault = vaultOf(1, previous);
  const sealedThen = oldVault.seal({ v: 'then' }, { userId: ADA, messageId: 'm' });
  const next = randomBytes(32);
  const both = createKeyVault([{ version: 2, key: next.toString('base64') }, { version: 1, key: previous.toString('base64') }]);
  assert.deepEqual(both.open(sealedThen.envelope, 1, { userId: ADA, messageId: 'm' }), { v: 'then' });
  assert.equal(both.inspect(sealedThen.envelope, 1, { userId: ADA, messageId: 'm' }).current, false, 'to be sealed again under the new master (key-reseal.js)');
  assert.deepEqual(both.open(legacyEnvelope({ v: 'old form' }, { userId: ADA, messageId: 'm' }, previous), 1, { userId: ADA, messageId: 'm' }), { v: 'old form' });
  assert.equal(both.seal({ v: 'now' }, { userId: ADA, messageId: 'm' }).keyVersion, 2);
});

test('the number kept beside an envelope or a file only says which key to try first: a forgotten or wrong one locks nothing, and is not taken for the present form', () => {
  const [first, second, third] = [randomBytes(32), randomBytes(32), randomBytes(32)].map((key) => key.toString('base64'));
  const of = { userId: ADA, messageId: 'm' };
  const file = { userId: ADA, purpose: 'browser-profile', objectId: 'profile' };
  const then = createKeyVault([{ version: 1, key: first }]);
  const sealed = then.seal({ v: 1 }, of);
  const blob = then.sealBlob(Buffer.from('kept'), file);
  // The number was not raised when the key was replaced: both are called 1.
  const now = createKeyVault([{ version: 1, key: second }, { version: 1, key: first }]);
  assert.deepEqual(now.inspect(sealed.envelope, 1, of), { value: { v: 1 }, current: false });
  assert.deepEqual([now.inspectBlob(blob.blob, 1, file).bytes.toString(), now.inspectBlob(blob.blob, 1, file).current], ['kept', false]);
  for (const version of [1, 2, 7, null]) assert.deepEqual(now.open(sealed.envelope, version, of), { v: 1 });
  const again = now.seal({ v: 1 }, of);
  assert.equal(now.inspect(again.envelope, again.keyVersion, of).current, true);
  assert.equal(now.inspect(again.envelope, 9, of).current, false, 'the present key under another number: written again with the right one');
  const without = createKeyVault([{ version: 3, key: third }]);
  assert.throws(() => without.open(sealed.envelope, 1, of), /cannot be opened/);
  assert.throws(() => without.openBlob(blob.blob, 1, file), /cannot be opened/);
});

test('the settings: any number of earlier keys, the latest first; the version follows from how many there are, and the present key is not listed twice', () => {
  const settings = { SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_KEY: 'service' };
  const keysOf = (env) => loadConfig({ ...settings, ...env }).encryptionKeys.map(({ version, key }) => `${version}${key}`);
  assert.deepEqual(keysOf({ KEY_ENCRYPTION_KEY: 'A' }), ['1A']);
  assert.deepEqual(keysOf({ KEY_ENCRYPTION_KEY: 'B', KEY_ENCRYPTION_KEY_PREVIOUS: 'A' }), ['2B', '1A']);
  assert.deepEqual(keysOf({ KEY_ENCRYPTION_KEY: ' C ', KEY_ENCRYPTION_KEY_PREVIOUS: ' B , A,, C ,B' }), ['3C', '2B', '1A']);
  assert.deepEqual(keysOf({ KEY_ENCRYPTION_KEY: 'B', KEY_ENCRYPTION_KEY_VERSION: '1', KEY_ENCRYPTION_KEY_PREVIOUS: 'A' }), ['1B', '1A'], 'a version that was not raised');
  assert.deepEqual(keysOf({ KEY_ENCRYPTION_KEY: 'B', KEY_ENCRYPTION_KEY_VERSION: '5', KEY_ENCRYPTION_KEY_PREVIOUS: 'A' }), ['5B', '4A']);
});
