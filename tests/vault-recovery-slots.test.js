import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_RECOVERY_SLOTS, addRecoverySlot, addSlotBox, canRenewSlot, createPasskeySlot, findRecoverySlotByCredential, normalizeRecoverySlots, openRecoverySlot, removeRecoverySlot, renewSlot
} from '../src/app/sync/vault-recovery-slots.js';
import { isInAppBrowser, passkeyPrfAvailability, readAnyRecoveryPasskey, registerRecoveryPasskey } from '../src/app/sync/passkey-prf.js';

const secretA = () => Uint8Array.from({ length: 32 }, (_, index) => index + 1);
const secretB = () => Uint8Array.from({ length: 32 }, (_, index) => 200 - index);
const dataKey = () => Uint8Array.from({ length: 32 }, (_, index) => (index * 7 + 3) % 256);
const salt = Buffer.alloc(32, 7).toString('base64');
const make = (over = {}) => createPasskeySlot({ secret: secretA(), credentialId: 'cred-1', prfSalt: salt, keyBytes: dataKey(), label: 'iPhone', ...over });

test('a slot holds the data key of the vault sealed: nothing readable is in it, and the right secret opens it', async () => {
  const slot = await make();
  assert.equal(slot.type, 'passkey');
  assert.equal(slot.version, 2);
  assert.ok(!JSON.stringify(slot).includes(Buffer.from(dataKey()).toString('base64')), 'the key is not in the stored text');
  assert.deepEqual([...(await openRecoverySlot(slot, secretA())).keyBytes], [...dataKey()]);
  await assert.rejects(createPasskeySlot({ secret: secretA(), credentialId: 'c', prfSalt: salt, keyBytes: new Uint8Array(5) }), { code: 'recovery-slot-invalid' });
  assert.deepEqual(normalizeRecoverySlots([{ ...slot, version: 1 }]), [], 'a slot of the first format (it held the password) is left out');
});

test('a wrong secret, a changed slot, or a short secret does not open it', async () => {
  const slot = await make();
  await assert.rejects(openRecoverySlot(slot, secretB()), { code: 'recovery-slot-unreadable' });
  const { box, ...before } = slot;
  assert.deepEqual([...(await openRecoverySlot(before, secretA())).keyBytes], [...dataKey()], 'a slot from before there were boxes opens too');
  const flipped = { ...before, ciphertext: Buffer.from(Buffer.from(slot.ciphertext, 'base64').map((byte, index) => (index === 0 ? byte ^ 1 : byte))).toString('base64') };
  await assert.rejects(openRecoverySlot(flipped, secretA()), { code: 'recovery-slot-unreadable' });
  const flip = (text) => Buffer.from(Buffer.from(text, 'base64').map((byte, index) => (index === 0 ? byte ^ 1 : byte))).toString('base64');
  for (const changed of [{ ...box, key: { ...box.key, text: flip(box.key.text) } }, { ...box, priv: { ...box.priv, text: flip(box.priv.text) } }]) {
    await assert.rejects(openRecoverySlot({ ...slot, box: changed }, secretA()), { code: 'recovery-slot-unreadable' });
  }
  await assert.rejects(openRecoverySlot({ ...slot, prfSalt: Buffer.alloc(32, 9).toString('base64') }, secretA()), { code: 'recovery-slot-unreadable' }, 'the salt is part of the key');
  await assert.rejects(openRecoverySlot(slot, new Uint8Array(16)), { code: 'recovery-secret-invalid' });
  await assert.rejects(openRecoverySlot({ type: 'x' }, secretA()), { code: 'recovery-slot-invalid' });
});

test('a new data key goes into a slot without its passkey: the passkey then gives the new one, and nothing of the old one is left', async () => {
  const slot = await make();
  const next = Uint8Array.from({ length: 32 }, (_, index) => 255 - index);
  const renewed = await renewSlot(slot, { fromKeyBytes: dataKey(), keyBytes: next, keyId: 'k2' });
  assert.equal(renewed.vault, 'k2');
  assert.deepEqual([...(await openRecoverySlot(renewed, secretA())).keyBytes], [...next]);
  assert.equal(renewed.ciphertext, '');
  assert.deepEqual([renewed.id, renewed.label, renewed.credentialId, renewed.box.pub], [slot.id, slot.label, slot.credentialId, slot.box.pub]);
  assert.deepEqual(normalizeRecoverySlots([renewed]), [renewed], 'it is still a slot for a page from before');
  const again = await renewSlot(renewed, { fromKeyBytes: next, keyBytes: dataKey() });
  assert.deepEqual([...(await openRecoverySlot(again, secretA())).keyBytes], [...dataKey()]);
  await assert.rejects(openRecoverySlot(renewed, secretB()), { code: 'recovery-slot-unreadable' });
});

test('a new data key is never sealed for a public half that was swapped, for a slot of another vault, or for one without a box', async () => {
  const slot = await make();
  const { box: _box, ...before } = slot;
  const theirs = await make({ secret: secretB(), keyBytes: new Uint8Array(32).fill(9) }); // somebody who can write the database but does not have the data key
  const swapped = { ...slot, box: theirs.box };
  const mixed = { ...slot, box: { ...slot.box, pub: theirs.box.pub } };
  const other = { ...slot, id: 'another-slot' };
  for (const bad of [swapped, mixed, other, before, { ...slot, box: {} }, theirs]) {
    assert.equal(await canRenewSlot(bad, dataKey()), false);
    await assert.rejects(renewSlot(bad, { fromKeyBytes: dataKey(), keyBytes: new Uint8Array(32) }), { code: 'recovery-slot-unreadable' });
  }
  const boxed = await addSlotBox(before, { secret: secretA(), keyBytes: dataKey() });
  assert.equal(await canRenewSlot(boxed, dataKey()), true, 'a slot from before gets a box when its passkey answers');
});

test('two slots of the same key are different (a new IV and id each time)', async () => {
  const one = await make();
  const two = await make();
  assert.notEqual(one.ciphertext, two.ciphertext);
  assert.notEqual(one.iv, two.iv);
  assert.notEqual(one.id, two.id);
});

test('the list: malformed entries are dropped, ids are unique, the limit holds, add replaces, remove removes', async () => {
  const slot = await make();
  assert.deepEqual(normalizeRecoverySlots([slot, slot, { type: 'passkey' }, null, 'x']), [slot]);
  assert.deepEqual(normalizeRecoverySlots(undefined), []);
  const second = await make({ credentialId: 'cred-2' });
  const list = addRecoverySlot(addRecoverySlot([], slot), second);
  assert.equal(list.length, 2);
  assert.equal(findRecoverySlotByCredential(list, 'cred-2').id, second.id);
  assert.deepEqual(removeRecoverySlot(list, slot.id), [second]);
  const replaced = addRecoverySlot(list, { ...slot, label: 'renamed' });
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0].label, 'renamed');
  let full = [];
  for (let index = 0; index < MAX_RECOVERY_SLOTS; index += 1) full = addRecoverySlot(full, await make({ credentialId: `c${index}` }));
  assert.throws(() => addRecoverySlot(full, { ...slot, id: 'one-more' }), { code: 'recovery-slots-full' });
});

// --- The passkey helper, with a fake browser. -------------------------------------------------------------------------
const makeCredential = ({ rawId, prf }) => ({ rawId: rawId.buffer, getClientExtensionResults: () => ({ prf }) });
const urlOf = (bytes) => Buffer.from(bytes).toString('base64url');

test('registering a passkey that gives its secret as it is made needs one confirmation; one that does not is asked again', async () => {
  const id = Uint8Array.from([1, 2, 3, 4]);
  const calls = [];
  const secret = secretA();
  const direct = { credentials: { create: async (options) => { calls.push('create'); assert.equal(options.publicKey.rp.id, 'noureon.test'); assert.deepEqual(options.publicKey.excludeCredentialIds, undefined); return makeCredential({ rawId: id, prf: { enabled: true, results: { first: secret.buffer } } }); }, get: async () => { calls.push('get'); } } };
  const first = await registerRecoveryPasskey({ rpId: 'noureon.test', userId: new Uint8Array(16), userName: 'p', nav: direct });
  assert.deepEqual(calls, ['create']);
  assert.equal(first.credentialId, urlOf(id));
  assert.deepEqual([...first.secret], [...secret]);

  const lazy = { credentials: {
    create: async () => makeCredential({ rawId: id, prf: { enabled: true } }),
    get: async (options) => { calls.push('get'); const evals = options.publicKey.extensions.prf.evalByCredential; assert.ok(evals[urlOf(id)].first.length === 32); return makeCredential({ rawId: id, prf: { results: { first: secret.buffer } } }); }
  } };
  const second = await registerRecoveryPasskey({ rpId: 'noureon.test', userId: new Uint8Array(16), nav: lazy });
  assert.deepEqual([...second.secret], [...secret]);
  assert.deepEqual(calls, ['create', 'get']);
});

test('a passkey without PRF, a cancelled confirmation and a passkey that is there already are told apart', async () => {
  const noPrf = { credentials: { create: async () => makeCredential({ rawId: Uint8Array.from([9]), prf: { enabled: false } }) } };
  await assert.rejects(registerRecoveryPasskey({ rpId: 'x', userId: new Uint8Array(16), nav: noPrf }), { code: 'passkey-prf-unsupported' });
  // A sheet the person closes takes a moment (a refusal that comes at once is "blocked": see below).
  const cancelled = { credentials: { create: async () => { await new Promise((resolve) => setTimeout(resolve, 350)); throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } } };
  await assert.rejects(registerRecoveryPasskey({ rpId: 'x', userId: new Uint8Array(16), nav: cancelled }), { code: 'passkey-cancelled' });
  const exists = { credentials: { create: async () => { throw Object.assign(new Error('x'), { name: 'InvalidStateError' }); } } };
  await assert.rejects(registerRecoveryPasskey({ rpId: 'x', userId: new Uint8Array(16), nav: exists }), { code: 'passkey-exists' });
});

test('recovering asks every passkey of the slots, each with its own salt, and says which one answered', async () => {
  const slotA = await make({ credentialId: urlOf([1, 1]) });
  const slotB = await make({ credentialId: urlOf([2, 2]), prfSalt: Buffer.alloc(32, 5).toString('base64') });
  let asked;
  const nav = { credentials: { get: async (options) => {
    asked = options.publicKey;
    return makeCredential({ rawId: Uint8Array.from([2, 2]), prf: { results: { first: secretB().buffer } } });
  } } };
  const found = await readAnyRecoveryPasskey({ rpId: 'noureon.test', slots: [slotA, slotB], nav });
  assert.equal(found.slot.id, slotB.id);
  assert.deepEqual([...found.secret], [...secretB()]);
  assert.equal(asked.allowCredentials.length, 2);
  assert.deepEqual(Object.keys(asked.extensions.prf.evalByCredential).sort(), [slotA.credentialId, slotB.credentialId].sort());
  assert.equal(asked.userVerification, 'required');
  await assert.rejects(readAnyRecoveryPasskey({ rpId: 'x', slots: [], nav }), { code: 'passkey-none' });
});

test('the browser says whether passkeys with PRF can be used: yes, no, or it cannot say', async () => {
  const nav = { credentials: { create() {} } };
  assert.equal(await passkeyPrfAvailability({ pkc: undefined, nav }), 'no');
  assert.equal(await passkeyPrfAvailability({ pkc: { getClientCapabilities: async () => ({ 'extension:prf': true }) }, nav }), 'yes');
  assert.equal(await passkeyPrfAvailability({ pkc: { getClientCapabilities: async () => ({ 'extension:prf': false }) }, nav }), 'no');
  assert.equal(await passkeyPrfAvailability({ pkc: {}, nav }), 'unknown');
  assert.equal(await passkeyPrfAvailability({ pkc: { getClientCapabilities: async () => { throw new Error('x'); } }, nav }), 'unknown');
});

test('a refusal of the browser keeps its own name, so the page can show what kind it was', async () => {
  const nav = { credentials: { create: async () => { await new Promise((resolve) => setTimeout(resolve, 350)); throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } } };
  await assert.rejects(
    registerRecoveryPasskey({ rpId: 'noureon.test', userId: new Uint8Array(4), nav }),
    (error) => error.code === 'passkey-cancelled' && error.detail === 'NotAllowedError'
  );
});

test('an app\'s own browser view is known by its name, and a refusal that comes at once (no sheet was shown) is told apart from a cancelled one', async () => {
  const google = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/445.5 Mobile/15E148 Safari/604.1';
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  assert.equal(isInAppBrowser(google), true);
  assert.equal(isInAppBrowser(safari), false);
  const pkc = class { static getClientCapabilities() { return Promise.resolve({ 'extension:prf': true }); } };
  assert.equal(await passkeyPrfAvailability({ pkc, nav: { credentials: { create() {} }, userAgent: google } }), 'in-app');
  assert.equal(await passkeyPrfAvailability({ pkc, nav: { credentials: { create() {} }, userAgent: safari } }), 'yes');

  const refuse = (delay) => ({ credentials: { create: () => new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })), delay)) } });
  await assert.rejects(registerRecoveryPasskey({ rpId: 'noureon.test', userId: new Uint8Array(4), nav: refuse(5) }), (error) => error.code === 'passkey-blocked');
  await assert.rejects(registerRecoveryPasskey({ rpId: 'noureon.test', userId: new Uint8Array(4), nav: refuse(400) }), (error) => error.code === 'passkey-cancelled');
});
