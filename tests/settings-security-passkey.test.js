import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { createSettingsSyncVaultControls } from '../src/app/runtime/settings/settings-sync-vault-controls.js';
import { SERVICES, provideService } from '../src/app/runtime/services.js';
import { renewSyncVault } from '../src/app/sync/vault-renewal.js';
import { createAndUnlockSyncVault, getUnlockedSyncVaultKey, isSyncVaultUnlocked, lockSyncVault, openSyncVaultRecordKeyBytes, readSyncVaultRecord, unlockSyncVault } from '../src/app/sync/sync-vault.js';
import { deviceName } from '../src/app/runtime/security/device-name.js';
import { bytesToBase64, openRecoverySlot } from '../src/app/sync/vault-recovery-slots.js';

const user = { username: 'supabase:user-123', email: 'person@example.com', authProvider: 'supabase' };
// The work behind a click is over when no key has been worked with for a while. The sync password is stretched with Argon2id each time it is checked or changed, which takes from a moment to seconds on a
// busy machine: a fixed wait was too short there. (Argon2id holds the thread, so a tick that comes late is work that went on.)
let working = 0;
let workedAt = 0;
const subtle = Object.getPrototypeOf(globalThis.crypto.subtle);
for (const name of ['encrypt', 'decrypt', 'digest', 'deriveBits', 'deriveKey', 'importKey', 'exportKey', 'generateKey', 'wrapKey', 'unwrapKey', 'sign', 'verify']) {
  const original = subtle[name];
  subtle[name] = function counted(...args) {
    working += 1;
    return original.apply(this, args).finally(() => { working -= 1; workedAt = performance.now(); });
  };
}
const QUIET_MS = 300;
const flush = async () => {
  workedAt = performance.now();
  for (let at = performance.now(); working || performance.now() - workedAt < QUIET_MS;) {
    await new Promise((resolve) => setTimeout(resolve, 25));
    const now = performance.now();
    if (now - at > 75) workedAt = now;
    at = now;
  }
};
const secretFor = (credentialId) => Uint8Array.from({ length: 32 }, (_, index) => (credentialId.charCodeAt(credentialId.length - 1) + index) % 256);

// A fake passkey: each one answers with a secret of its own (the way the PRF does), and the person may cancel.
const fakePasskeys = ({ availability = 'yes', cancel = false } = {}) => {
  const calls = { register: 0, readAny: 0 };
  let counter = 0;
  const api = {
    calls,
    cancel,
    availability: async () => availability,
    register: async ({ excludeCredentialIds }) => {
      calls.register += 1;
      if (api.cancel) throw Object.assign(new Error('x'), { code: 'passkey-cancelled' });
      counter += 1;
      const credentialId = `cred-${counter}`;
      if (excludeCredentialIds.includes(credentialId)) throw Object.assign(new Error('x'), { code: 'passkey-exists' });
      return { credentialId, prfSalt: bytesToBase64(new Uint8Array(32).fill(counter)), secret: secretFor(credentialId) };
    },
    readAny: async ({ slots }) => {
      calls.readAny += 1;
      if (api.cancel) throw Object.assign(new Error('x'), { code: 'passkey-cancelled' });
      return { slot: slots[0], secret: secretFor(slots[0].credentialId) };
    }
  };
  return api;
};

// A fake `user_vault_recovery`: the one row of the person.
const fakeTable = (row = null, { blockWrites = false } = {}) => {
  const table = { row, writes: [] };
  table.from = () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table.row ? { slots: table.row.slots ?? [] } : null, error: null }) }) }),
    delete: () => ({ eq: async () => { table.row = null; return { error: null }; } }),
    upsert: (next) => ({
      select: async () => {
        table.writes.push(next);
        if (blockWrites) return { data: [], error: null };
        table.row = { slots: [], ...table.row, ...next };
        return { data: [{ slots: table.row.slots }], error: null };
      }
    })
  });
  return table;
};

// The sync of the settings, as far as a new data key needs it: the real change (vault-renewal.js) on a cloud that holds the record this device has, and the slots of the table.
const provideSync = ({ storage, table }) => {
  const keys = { vault: `chatSyncVault_v1_${user.username}`, sensitive: `chatSensitiveConfig_v1_${user.username}` };
  const read = async (key) => JSON.parse(await storage.getItem(key) || 'null');
  storage.setItemsAtomic = async (items) => { for (const { key, value } of items) await storage.setItem(key, value); };
  const seen = [];
  const cloud = {
    storage, username: user.username, keys, metaKey: 'meta', readStoredMeta: async () => await read('meta') || {}, exclusive: (work) => work(),
    fetchRemote: async () => ({ vault_record: await read(keys.vault), sensitive_config: null }),
    supabase: {
      rpc: async (_name, args) => {
        seen.push(args);
        assert.deepEqual(args.p_from_slots, table.row?.slots || [], 'what the change says it saw is what is there');
        if (args.p_slots.length || table.row) table.row = { ...table.row, slots: args.p_slots };
        return { data: { vault_record_updated_at: 'now', sensitive_config_updated_at: 'now', updated_at: 'now' }, error: null };
      }
    }
  };
  provideService(SERVICES.workspaceSync, { queueLocalChange: async () => true, renewVault: (request) => renewSyncVault(cloud, request) });
  return seen;
};
// The dialog that asks for the sync password (removing a passkey).
const answerDialogs = (answer) => {
  const asked = [];
  provideService(SERVICES.promptDialog, async (message, title, type) => { asked.push({ message, title, type }); return typeof answer === 'function' ? answer() : answer; });
  return asked;
};

const setup = async ({ row = null, availability = 'yes', password = 'old-password-123', recovery = false, withVault = true, blockWrites = false } = {}) => {
  const window = new Window();
  window.document.body.innerHTML = '<div id="settings-modal"><ul id="settings-nav"><li class="settings-nav-item" data-section="personalization">P</li></ul><div id="personalization-section" class="settings-section"></div></div>';
  const values = new Map();
  const storage = { getItem: async (key) => values.get(key) || null, setItem: async (key, value) => values.set(key, value), removeItem: async (key) => values.delete(key) };
  const table = fakeTable(row, { blockWrites });
  const passkey = fakePasskeys({ availability });
  const renewals = provideSync({ storage, table });
  const dialogs = answerDialogs(password);
  const notices = [];
  const requests = [];
  const events = [];
  const supabase = {
    from: table.from,
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'token-1', user: { id: 'user-123' } } }, error: null }),
      getUserIdentities: async () => ({ data: { identities: [] }, error: null }),
      getUser: async () => ({ data: { user: { email: user.email } }, error: null })
    }
  };
  window.confirm = () => true;
  window.fetch = async (url, init) => { requests.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ stored: true, deleted: true }) }; };
  const controls = createSettingsSyncVaultControls({
    window, document: window.document, storage, getCurrentUser: () => user, getText: (_key, fallback) => fallback,
    showNotification: (message, type) => notices.push({ message, type }), loadStyles: async () => {}, getSupabase: () => supabase, passkeyApi: passkey, notifySecurity: (event) => events.push(event)
  });
  if (withVault) await createAndUnlockSyncVault({ storage, username: user.username, password });
  controls.ensureSyncVaultSettings();
  await controls.refreshSyncVaultControls();
  await flush();
  const byId = (id) => window.document.getElementById(id);
  // The password is forgotten: the vault is locked and the person pressed "forgot the sync password", which opens the recovery panel.
  if (recovery) {
    lockSyncVault(user.username);
    await controls.refreshSyncVaultControls();
    byId('sync-vault-forgot-btn').click();
    await flush();
  }
  return { window, controls, storage, values, table, passkey, notices, requests, events, byId, renewals, dialogs };
};

const addPasskey = async (fixture, password = 'old-password-123') => {
  fixture.byId('security-passkey-password').value = password;
  fixture.byId('security-passkey-add-btn').click();
  await flush();
};

// A row's ⋯ button opens a menu; its items are in the order rename, remove.
function chooseRowAction(fixture, action) {
  fixture.byId('security-passkey-list').querySelector('.us-more').click();
  const items = fixture.window.document.body.querySelectorAll('.pj-menu .pj-menu-item');
  items[action === 'rename' ? 0 : 1].click();
}

test('passkey card: it shows for a cloud account that has a sync password, and not where passkeys cannot do it', async () => {
  const ok = await setup();
  assert.equal(ok.byId('security-passkey-card').classList.contains('hidden'), false);
  assert.equal(ok.byId('security-passkey-open-btn').classList.contains('hidden'), false);
  assert.equal(ok.byId('security-passkey-add').classList.contains('hidden'), true, 'the form is folded away until asked for');
  ok.byId('security-passkey-open-btn').click();
  assert.equal(ok.byId('security-passkey-add').classList.contains('hidden'), false);
  assert.equal(ok.byId('security-passkey-open-btn').getAttribute('aria-expanded'), 'true');
  assert.equal(ok.byId('security-passkey-unsupported').classList.contains('hidden'), true);
  assert.equal(ok.byId('security-passkey-legacy').classList.contains('hidden'), false, 'a sync password with no passkey is told the Email recovery has ended');

  const no = await setup({ availability: 'no' });
  assert.equal(no.byId('security-passkey-unsupported').classList.contains('hidden'), false);
  assert.equal(no.byId('security-passkey-add').classList.contains('hidden'), true);
  assert.equal(no.byId('security-passkey-open-btn').classList.contains('hidden'), true);

  const empty = await setup({ withVault: false });
  assert.equal(empty.byId('security-passkey-no-vault').classList.contains('hidden'), false);
  assert.equal(empty.byId('security-passkey-legacy').classList.contains('hidden'), true);
  assert.equal(empty.byId('security-passkey-add').classList.contains('hidden'), true);
});

test('passkey card: adding one seals the data key of the vault in the browser and keeps only the sealed text', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  const { table, byId, notices, storage, passkey } = fixture;
  assert.equal(byId('security-passkey-legacy').classList.contains('hidden'), true, 'with a passkey the reminder goes away');

  assert.equal(passkey.calls.register, 1);
  assert.equal(table.row.slots.length, 1);
  assert.doesNotMatch(JSON.stringify(table.row.slots), /old-password-123/, 'the password is not in the stored text');
  const { keyBytes } = await openRecoverySlot(table.row.slots[0], secretFor('cred-1'));
  assert.deepEqual([...keyBytes], [...await openSyncVaultRecordKeyBytes('old-password-123', await readSyncVaultRecord(storage, user.username))], 'it is the data key of this vault');
  assert.equal(byId('security-passkey-list').children.length, 1);
  assert.equal(byId('security-passkey-password').value, '', 'the password is cleared from the box');
  assert.match(notices.at(-1).message, /通行金鑰已新增/);
});

test('passkey card: a wrong sync password saves nothing, and a passkey the person did not confirm saves nothing', async () => {
  const wrong = await setup();
  await addPasskey(wrong, 'not-the-password');
  assert.equal(wrong.table.row, null);
  assert.equal(wrong.notices.at(-1).type, 'error');
  assert.match(wrong.notices.at(-1).message, /不正確/);

  const cancelled = await setup();
  cancelled.passkey.cancel = true;
  await addPasskey(cancelled);
  assert.equal(cancelled.table.row, null);
  assert.match(cancelled.notices.at(-1).message, /沒有確認通行金鑰/);

  const empty = await setup();
  await addPasskey(empty, '');
  assert.equal(empty.passkey.calls.register, 0, 'with no password the passkey is not even asked');
});

test('passkey card: a write the table refuses (for example no authenticator code yet) is told, not taken for done', async () => {
  const fixture = await setup({ blockWrites: true });
  await addPasskey(fixture);
  assert.equal(fixture.notices.at(-1).type, 'error');
  assert.match(fixture.notices.at(-1).message, /沒有儲存/);
  assert.equal(fixture.byId('security-passkey-list').children.length, 0);
});

const changePassword = async (fixture, { current = 'old-password-123', next = 'brand-new-password-1' } = {}) => {
  if (fixture.byId('sync-vault-manage-panel').classList.contains('hidden')) fixture.byId('sync-vault-manage-toggle').click();
  fixture.byId('sync-vault-current-password').value = current;
  fixture.byId('sync-vault-next-password').value = next;
  fixture.byId('sync-vault-next-confirmation').value = next;
  fixture.byId('sync-vault-change-btn').click();
  await flush();
};
const keyOf = async (fixture, password) => [...await openSyncVaultRecordKeyBytes(password, await readSyncVaultRecord(fixture.storage, user.username))];
const keyInSlot = async (slot) => [...(await openRecoverySlot(slot, secretFor(slot.credentialId))).keyBytes];
// A slot as it was made before there were boxes.
const asBefore = ({ box: _box, ...slot }) => slot;

test('changing the sync password gives the vault a new key and puts it into every passkey, with no passkey asked and no password sent', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  await addPasskey(fixture);
  const before = await keyOf(fixture, 'old-password-123');
  await changePassword(fixture);

  assert.equal(fixture.requests.length, 0, 'no copy goes to the server');
  assert.equal(fixture.passkey.calls.readAny, 0, 'no passkey was asked');
  const after = await keyOf(fixture, 'brand-new-password-1');
  assert.notDeepEqual(after, before);
  assert.equal(fixture.table.row.slots.length, 2);
  for (const slot of fixture.table.row.slots) assert.deepEqual(await keyInSlot(slot), after);
  assert.doesNotMatch(JSON.stringify(fixture.renewals), /old-password-123|brand-new-password-1/);
  assert.match(fixture.notices.at(-1).message, /其他裝置要重新解鎖/);

  // The passkey of the page still opens it (what it had read before is not what is there now).
  lockSyncVault(user.username);
  await fixture.controls.refreshSyncVaultControls();
  fixture.byId('sync-vault-unlock-passkey-btn').click();
  await flush();
  assert.equal(isSyncVaultUnlocked(user.username), true);
});

test('changing the sync password with a wrong current one, or with no connection, changes nothing and says why', async () => {
  const fixture = await setup();
  const before = await readSyncVaultRecord(fixture.storage, user.username);
  await changePassword(fixture, { current: 'not-the-password' });
  assert.match(fixture.notices.at(-1).message, /不正確/);
  provideService(SERVICES.workspaceSync, { queueLocalChange: async () => true });
  await changePassword(fixture);
  assert.match(fixture.notices.at(-1).message, /連上雲端/);
  assert.deepEqual(await readSyncVaultRecord(fixture.storage, user.username), before);
  assert.deepEqual(fixture.events, []);
});

test('a passkey from before asks for one tap when the password changes and stays; one that does not answer has to be added again, and the person is asked first', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  await addPasskey(fixture);
  fixture.table.row.slots = fixture.table.row.slots.map(asBefore);
  await fixture.controls.refreshSyncVaultControls();
  await flush();
  const asked = [];
  let answer = false;
  fixture.window.confirm = (question) => { asked.push(question); return answer; };

  await changePassword(fixture);
  assert.equal(fixture.passkey.calls.readAny, 1);
  assert.match(asked[0], / 2。/, 'the one that did not answer is named');
  assert.equal(fixture.renewals.length, 0, 'the person said no: nothing changed');
  await keyOf(fixture, 'old-password-123');
  assert.ok(fixture.table.row.slots[0].box, 'the one that answered is in the new form already');

  answer = true;
  fixture.passkey.cancel = true;
  await changePassword(fixture);
  assert.equal(fixture.table.row.slots.length, 1);
  assert.deepEqual(await keyInSlot(fixture.table.row.slots[0]), await keyOf(fixture, 'brand-new-password-1'));
});

test('a slot that was swapped in the database never gets the new key', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  const other = await setup();
  await addPasskey(other);
  const [mine] = fixture.table.row.slots;
  const swapped = { ...mine, box: other.table.row.slots[0].box };
  const again = await setup({ row: { slots: [swapped] } });
  again.passkey.cancel = true;
  let question = '';
  again.window.confirm = (text) => { question = text; return true; };
  await changePassword(again);
  assert.match(question, /重新新增/);
  assert.deepEqual(again.table.row.slots, []);
});

test('unlocking with a passkey from before gives it the new form', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  fixture.table.row.slots = fixture.table.row.slots.map(asBefore);
  lockSyncVault(user.username);
  await fixture.controls.refreshSyncVaultControls();
  await flush();
  fixture.byId('sync-vault-unlock-passkey-btn').click();
  await flush();
  assert.equal(isSyncVaultUnlocked(user.username), true);
  assert.ok(fixture.table.row.slots[0].box);
});

test('removing a passkey asks for the sync password and gives the vault a new key: the one that went opens nothing of it, the others do', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  await addPasskey(fixture);
  const [gone, stays] = fixture.table.row.slots;
  answerDialogs('not-the-password');
  chooseRowAction(fixture, 'remove');
  await flush();
  assert.equal(fixture.table.row.slots.length, 2, 'a wrong password removes nothing');
  answerDialogs(null);
  chooseRowAction(fixture, 'remove');
  await flush();
  assert.equal(fixture.renewals.length, 0, 'the person said no');
  const asked = answerDialogs('old-password-123');
  chooseRowAction(fixture, 'remove');
  await flush();
  assert.equal(asked[0].type, 'password');
  assert.deepEqual(fixture.table.row.slots.map((slot) => slot.id), [stays.id]);
  const now = await keyOf(fixture, 'old-password-123');
  assert.deepEqual(await keyInSlot(fixture.table.row.slots[0]), now);
  assert.notDeepEqual(await keyInSlot(gone), now);
  assert.deepEqual(fixture.events, ['passkey-added', 'passkey-added', 'passkey-removed']);
});

test('unlocking with a passkey: one tap opens the vault with no password, and a passkey of another vault is refused', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  lockSyncVault(user.username);
  await fixture.controls.refreshSyncVaultControls();
  await flush();
  assert.equal(fixture.byId('sync-vault-unlock-panel').classList.contains('hidden'), false);
  assert.equal(fixture.byId('sync-vault-unlock-passkey-btn').classList.contains('hidden'), false);

  fixture.byId('sync-vault-unlock-passkey-btn').click();
  await flush();
  assert.equal(isSyncVaultUnlocked(user.username), true);
  assert.ok(getUnlockedSyncVaultKey(user.username));
  assert.match(fixture.notices.at(-1).message, /已解鎖/);

  // The sync password was cleared and made again somewhere else: the slot is of the old vault.
  lockSyncVault(user.username);
  await fixture.storage.removeItem(`chatSyncVault_v1_${user.username}`);
  await createAndUnlockSyncVault({ storage: fixture.storage, username: user.username, password: 'a-different-vault-1' });
  lockSyncVault(user.username);
  await fixture.controls.refreshSyncVaultControls();
  await flush();
  fixture.byId('sync-vault-unlock-passkey-btn').click();
  await flush();
  assert.equal(isSyncVaultUnlocked(user.username), false);
  assert.match(fixture.notices.at(-1).message, /另一個金鑰庫/);
});

test('a person with no passkey sees no passkey button in the unlock panel', async () => {
  const fixture = await setup();
  lockSyncVault(user.username);
  await fixture.controls.refreshSyncVaultControls();
  await flush();
  assert.equal(fixture.byId('sync-vault-unlock-passkey-btn').classList.contains('hidden'), true);
});

// Forgot the sync password: the person pressed "forgot" (nothing is sent by Email), the passkey opens the slot.
const forgotten = async () => {
  const seed = await setup();
  await addPasskey(seed);
  const stored = await seed.storage.getItem(`chatSyncVault_v1_${user.username}`);
  lockSyncVault(user.username);
  const fixture = await setup({ row: seed.table.row, recovery: true, withVault: false });
  await fixture.storage.setItem(`chatSyncVault_v1_${user.username}`, stored);
  await fixture.controls.refreshSyncVaultControls();
  await flush();
  return fixture;
};

test('forgot the sync password: the recovery panel offers the passkey only, and one tap opens the slot and sets the new password', async () => {
  const fixture = await forgotten();
  assert.equal(fixture.byId('sync-vault-recovery-panel').classList.contains('hidden'), false);
  assert.equal(fixture.byId('sync-vault-recovery-passkey-btn').classList.contains('hidden'), false);
  assert.equal(fixture.byId('sync-vault-recovery-no-passkey').classList.contains('hidden'), true);

  fixture.byId('sync-vault-recovery-password').value = 'a-completely-new-password';
  fixture.byId('sync-vault-recovery-confirmation').value = 'a-completely-new-password';
  fixture.byId('sync-vault-recovery-passkey-btn').click();
  await flush();

  assert.equal(fixture.requests.length, 0, 'the server was not asked for anything');
  lockSyncVault(user.username);
  await assert.rejects(unlockSyncVault({ storage: fixture.storage, username: user.username, password: 'old-password-123' }), /Incorrect/);
  await unlockSyncVault({ storage: fixture.storage, username: user.username, password: 'a-completely-new-password' });
  const { keyBytes } = await openRecoverySlot(fixture.table.row.slots[0], secretFor('cred-1'));
  assert.deepEqual([...keyBytes], [...await openSyncVaultRecordKeyBytes('a-completely-new-password', await readSyncVaultRecord(fixture.storage, user.username))], 'the passkey opens the vault with its new key');
  assert.match(fixture.notices.at(-1).message, /已重設/);
});

test('forgot the sync password: a passkey that is not the one of this vault changes nothing', async () => {
  const seed = await setup();
  await addPasskey(seed);
  const other = await setup({ row: seed.table.row, recovery: true, password: 'some-other-password-9' }); // a different vault than the slot's
  other.byId('sync-vault-recovery-password').value = 'a-completely-new-password';
  other.byId('sync-vault-recovery-confirmation').value = 'a-completely-new-password';
  const before = await readSyncVaultRecord(other.storage, user.username);
  other.byId('sync-vault-recovery-passkey-btn').click();
  await flush();
  assert.equal(other.notices.at(-1).type, 'error');
  assert.match(other.notices.at(-1).message, /另一個金鑰庫/);
  assert.deepEqual(await readSyncVaultRecord(other.storage, user.username), before);
});

test('forgot the sync password with no passkey: the panel says it cannot be recovered and offers starting over only', async () => {
  const fixture = await setup({ recovery: true });
  assert.equal(fixture.byId('sync-vault-recovery-panel').classList.contains('hidden'), false);
  assert.equal(fixture.byId('sync-vault-recovery-passkey-btn').classList.contains('hidden'), true);
  assert.equal(fixture.byId('sync-vault-recovery-fields').classList.contains('hidden'), true);
  assert.equal(fixture.byId('sync-vault-recovery-no-passkey').classList.contains('hidden'), false);
  assert.equal(fixture.byId('sync-vault-start-over-btn').classList.contains('hidden'), false);
  assert.equal(fixture.requests.length, 0, 'nothing was sent anywhere: no Email, no request to the server');
});

test('forgot the sync password: cancelling goes back to the unlock panel', async () => {
  const fixture = await setup({ recovery: true });
  fixture.byId('sync-vault-recovery-cancel-btn').click();
  await flush();
  assert.equal(fixture.byId('sync-vault-recovery-panel').classList.contains('hidden'), true);
  assert.equal(fixture.byId('sync-vault-unlock-panel').classList.contains('hidden'), false);
});

test('changing the password and making a new vault send nothing to the server: no copy of a sync password is kept anywhere', async () => {
  const changed = await setup();
  changed.byId('sync-vault-manage-toggle').click();
  changed.byId('sync-vault-current-password').value = 'old-password-123';
  changed.byId('sync-vault-next-password').value = 'brand-new-password-1';
  changed.byId('sync-vault-next-confirmation').value = 'brand-new-password-1';
  changed.byId('sync-vault-change-btn').click();
  await flush();
  assert.equal(changed.requests.length, 0);
  assert.deepEqual(changed.events, ['sync-password-changed']);

  const fresh = await setup({ withVault: false });
  fresh.byId('sync-vault-create-password').value = 'a-first-sync-password';
  fresh.byId('sync-vault-create-confirmation').value = 'a-first-sync-password';
  fresh.byId('sync-vault-create-btn').click();
  await flush();
  assert.equal(isSyncVaultUnlocked(user.username), true);
  assert.equal(fresh.requests.length, 0);
});

test('clearing the sync password asks for a passkey tap (no authenticator set up); adding or removing a passkey asks for the sync password', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  assert.equal(fixture.passkey.calls.readAny, 0, 'adding needs only the sync password');

  chooseRowAction(fixture, 'remove');
  await flush();
  assert.equal(fixture.passkey.calls.readAny, 0, 'removing one asks for the sync password instead');
  assert.equal(fixture.table.row.slots.length, 0);

  await addPasskey(fixture);
  fixture.byId('sync-vault-manage-toggle').click();
  fixture.byId('sync-vault-current-password').value = 'old-password-123';
  fixture.byId('sync-vault-reset-btn').click();
  await flush();
  assert.equal(fixture.passkey.calls.readAny, 1);
  assert.equal(fixture.table.row, null, 'what is kept in the cloud for the recovery is removed');
  assert.equal(await readSyncVaultRecord(fixture.storage, user.username), null, 'and the vault of this device');
});

test('dangerous actions stop when the passkey is not confirmed', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  fixture.passkey.cancel = true;
  fixture.byId('sync-vault-manage-toggle').click();
  fixture.byId('sync-vault-current-password').value = 'old-password-123';
  fixture.byId('sync-vault-reset-btn').click();
  await flush();
  assert.equal(fixture.requests.length, 0);
  assert.equal(fixture.table.row.slots.length, 1);
  assert.match(fixture.notices.at(-1).message, /沒有確認通行金鑰/);
});

test('passkey card: inside an app\'s own browser it says to open Safari or Chrome, and offers no button that cannot work', async () => {
  const fixture = await setup({ availability: 'in-app' });
  assert.equal(fixture.byId('security-passkey-in-app').classList.contains('hidden'), false);
  assert.match(fixture.byId('security-passkey-in-app').textContent, /Safari/);
  assert.equal(fixture.byId('security-passkey-add').classList.contains('hidden'), true);
  assert.equal(fixture.byId('security-passkey-open-btn').classList.contains('hidden'), true);
  assert.equal(fixture.byId('security-passkey-unsupported').classList.contains('hidden'), true);
});

test('each change that protects the account tells the server, so the owner gets a mail: a passkey added or removed, the sync password changed, cleared, reset', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  assert.deepEqual(fixture.events, ['passkey-added']);

  fixture.byId('sync-vault-manage-toggle').click();
  fixture.byId('sync-vault-current-password').value = 'old-password-123';
  fixture.byId('sync-vault-next-password').value = 'brand-new-password-1';
  fixture.byId('sync-vault-next-confirmation').value = 'brand-new-password-1';
  fixture.byId('sync-vault-change-btn').click();
  await flush();
  assert.deepEqual(fixture.events, ['passkey-added', 'sync-password-changed']);

  answerDialogs('brand-new-password-1');
  chooseRowAction(fixture, 'remove');
  await flush();
  fixture.byId('sync-vault-current-password').value = 'brand-new-password-1';
  fixture.byId('sync-vault-reset-btn').click();
  await flush();
  assert.deepEqual(fixture.events, ['passkey-added', 'sync-password-changed', 'passkey-removed', 'sync-password-cleared']);

  const recovered = await forgotten();
  recovered.byId('sync-vault-recovery-password').value = 'a-completely-new-password';
  recovered.byId('sync-vault-recovery-confirmation').value = 'a-completely-new-password';
  recovered.byId('sync-vault-recovery-passkey-btn').click();
  await flush();
  assert.deepEqual(recovered.events, ['sync-password-reset']);
});

test('a change that did not happen tells nobody: a passkey that was not confirmed, a wrong password', async () => {
  const cancelled = await setup();
  cancelled.passkey.cancel = true;
  await addPasskey(cancelled);
  const wrong = await setup();
  await addPasskey(wrong, 'not-the-password');
  assert.deepEqual([...cancelled.events, ...wrong.events], []);
});

test('a passkey is named after the device and the browser it was made on, and a second of the same kind gets a number', async () => {
  const fixture = await setup();
  const base = deviceName(fixture.window.navigator.userAgent);
  await addPasskey(fixture);
  assert.equal(fixture.table.row.slots[0].label, base);
  assert.match(fixture.byId('security-passkey-list').textContent, new RegExp(base));
  await addPasskey(fixture);
  assert.equal(fixture.table.row.slots[1].label, `${base} 2`);
});

test('a passkey can be renamed later; only the label changes, nothing secret is touched, and the form closes after one is added', async () => {
  const fixture = await setup();
  fixture.byId('security-passkey-open-btn').click();
  await addPasskey(fixture);
  assert.equal(fixture.byId('security-passkey-add').classList.contains('hidden'), true, 'the form folds away again');

  const sealedBefore = fixture.table.row.slots[0].ciphertext;
  fixture.window.prompt = () => 'Work laptop';
  chooseRowAction(fixture, 'rename');
  await flush();
  assert.equal(fixture.table.row.slots[0].label, 'Work laptop');
  assert.equal(fixture.table.row.slots[0].ciphertext, sealedBefore, 'the sealed text is as it was');
  assert.equal(fixture.passkey.calls.readAny, 0, 'no passkey was asked');
  assert.match(fixture.byId('security-passkey-list').textContent, /Work laptop/);

  fixture.window.prompt = () => '   ';
  chooseRowAction(fixture, 'rename');
  await flush();
  assert.equal(fixture.table.row.slots[0].label, 'Work laptop', 'an empty name changes nothing');
});

test('with the protection of the keys on, the last passkey cannot be removed (it is the way to unlock them), and another one can', async () => {
  const fixture = await setup();
  await addPasskey(fixture);
  fixture.window.localStorage.setItem(`noureonLocalKeyProtection_v1_${user.username}`, JSON.stringify({ enabled: true, days: 7 }));
  chooseRowAction(fixture, 'remove');
  await flush();
  assert.equal(fixture.table.row.slots.length, 1, 'the last one stays');
  assert.match(fixture.notices.at(-1).message, /不能移除最後一把/);

  fixture.window.localStorage.removeItem(`noureonLocalKeyProtection_v1_${user.username}`);
  chooseRowAction(fixture, 'remove');
  await flush();
  assert.equal(fixture.table.row.slots.length, 0, 'with the protection off it goes');
});
