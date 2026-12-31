import assert from 'node:assert/strict';
import test from 'node:test';

import { createDatabase } from '../helpers/database/supabase-database.js';
import { importForDevice } from '../helpers/per-device-modules.js';
import { createVaultCloudClient } from '../helpers/vault-cloud.js';

// Two devices of one person change the sync password, add and remove passkeys and API keys, are closed, offline, or lose the answer of the cloud, in any order, on the real SQL (NOU-285). When all is quiet:
// no key that was added is gone, one password opens the vault, every passkey gives the present data key, and whoever held an earlier data key or password reads nothing of what is there now.
//
//   ROUNDS=1000 SEED=1 node --test tests/database/sync-vault-two-devices.test.js      (a round that fails says its seed: SEED=<it> ROUNDS=1)

const ROUNDS = Number(process.env.ROUNDS || 12);
const SEED = Number(process.env.SEED || 1);
const src = (path) => new URL(`../../src/app/${path}`, import.meta.url);
const numbers = (seed) => { let state = seed >>> 0; return () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// The password is stretched for real everywhere else (PBKDF2, and Argon2id below); here it is asked for thousands of times.
const { subtle } = globalThis.crypto;
for (const name of ['deriveKey', 'deriveBits']) {
  const real = subtle[name].bind(subtle);
  subtle[name] = (algorithm, ...rest) => real(algorithm.name === 'PBKDF2' ? { ...algorithm, iterations: 1 } : algorithm, ...rest);
}

let database;
const code = {};
const saved = { warn: console.warn, info: console.info };
test.before(async () => {
  database = await createDatabase();
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
  // (The protection of the keys with a passkey keeps its choice there; it is on for both devices or for none.)
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  for (const device of ['phone', 'computer']) {
    const [vault, sync, seal, slots, passkey, renewal, services, coordinator, passwordKey, slotsStore] = await Promise.all(['sync/sync-vault.js', 'sync/cloud-workspace-sync.js', 'runtime/security/local-key-seal.js', 'sync/vault-recovery-slots.js',
      'runtime/settings/settings-security-passkey.js', 'runtime/settings/settings-vault-renewal.js', 'runtime/services.js', 'sync/workspace-storage-coordinator.js', 'sync/vault-password-key.js', 'runtime/settings/settings-vault-recovery-slots-store.js'].map((path) => importForDevice(src(path), device)));
    Object.assign(passwordKey.passwordCost, { memory: 8, passes: 1 });
    code[device] = { vault, sync, seal, slots, passkey, renewal, services, coordinator, slotsStore };
  }
  console.warn = () => {};
  console.info = () => {};
});
// (Offline: the pages that were closed do not try again, so the process can end.)
test.after(async () => { globalThis.navigator.onLine = false; Object.assign(console, saved); await database.close(); });

const never = () => new Promise(() => {});
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function createDevice({ name, userId, random, passkeyOf, hear }) {
  const { vault, sync, seal: sealing, slots, passkey, renewal, services, slotsStore } = code[name];
  const username = `supabase:${userId}`;
  const keys = { vault: vault.getSyncVaultStorageKey(username), sensitive: `chatSensitiveConfig_v1_${username}` };
  const values = new Map([['chat_lastUser', username]]);
  const deviceKey = subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const seal = sealing.createLocalKeySeal({ indexedDBFactory: keyStore(deviceKey) });
  const device = { name, username, keys, values, trouble: 0, page: null };

  // What the browser keeps, sealed as the storage of the app does it. A page that is gone is refused (it never hears; here its locks have to come free).
  const storageOf = (life) => {
    const alive = async (work) => { await null; if (life.over) throw new Error('the page is gone'); return work(); };
    const read = async (key) => {
      const opened = await seal.open(key, values.get(key) ?? null);
      if (opened.locked) throw Object.assign(new Error('locked'), { code: 'local-keys-locked' });
      if (!opened.sealed && opened.value && values.get(key)?.startsWith('n')) void seal.seal(key, opened.value).then((text) => { if (!life.over) values.set(key, text); }, () => {});
      return opened.value;
    };
    const put = async (items) => { const ready = await Promise.all(items.map(async ({ key, value }) => [key, await seal.seal(key, value)])); if (!life.over) for (const [key, value] of ready) values.set(key, value); };
    return {
      getItem: (key) => alive(() => read(key)), setItem: (key, value) => alive(() => put([{ key, value }])), removeItem: (key) => alive(() => values.delete(key)),
      readItems: (list) => alive(() => Promise.all(list.map(read))), setItemsAtomic: (items) => alive(() => put(items))
    };
  };

  device.open = async () => {
    const life = { over: false, luck: () => (life.over ? 'lost' : random() < device.trouble ? (random() < 0.5 ? 'lost' : 'unheard') : 'ok') };
    const target = new EventTarget();
    const window = {
      CustomEvent, localStorage: globalThis.localStorage, location: { hostname: 'test' }, confirm: () => true, setInterval: () => 0, clearInterval() {}, setTimeout: (work, ms) => setTimeout(() => { if (!life.over) work(); }, ms), clearTimeout,
      document: { getElementById: () => null, addEventListener() {}, documentElement: {} },
      addEventListener: (...args) => target.addEventListener(...args), removeEventListener: (...args) => target.removeEventListener(...args), dispatchEvent: (event) => (life.over ? true : target.dispatchEvent(event))
    };
    const storage = storageOf(life);
    const cloud = createVaultCloudClient({ database, userId, life, onChange: (row) => hear(device, row) });
    let handlers = [];
    cloud.channel = () => { const channel = { on(_kind, filter, handler) { if (filter.table === 'user_workspaces') handlers.push(handler); return channel; }, subscribe: () => channel }; return channel; };
    device.page = { life, storage, window, cloud, told: (row) => { if (!life.over) handlers.at(-1)?.({ new: row }); } };
    const api = await sync.initializeCloudWorkspaceSync({ window, session: { user: { id: userId } }, deps: { supabase: cloud, storage, initializeConversationShadowSync: () => ({ ready: Promise.resolve(), stop() {}, flush: async () => ({}), getStatus: () => ({}) }) } });
    const passkeys = passkey.createPasskeyControls({
      document: window.document, window, storage, getSupabase: () => cloud, getCurrentUser: () => ({ username, authProvider: 'supabase' }), getElements: () => ({}), text: (_key, fallback) => fallback, showNotification() {}, notifyError() {},
      confirmIdentity: async () => true,
      passkey: { availability: async () => 'yes', register: never, readAny: async ({ slots: list }) => {
        const slot = list.find((entry) => passkeyOf(entry.credentialId)?.on === name);
        if (!slot) throw Object.assign(new Error('no'), { code: 'passkey-cancelled' });
        return { slot, secret: passkeyOf(slot.credentialId).secret };
      } }
    });
    const renew = renewal.createVaultRenewal({ getPasskeys: () => passkeys, confirmIdentity: async () => true, getSync: () => services.getService(services.SERVICES.workspaceSync) });
    // What the page does behind an unlock with the password: a record from before Argon2id is made again.
    const strengthen = async (password) => renewal.strengthenVault({
      password, record: await vault.readSyncVaultRecord(storage, username), loadSlots: slotsStore.createRecoverySlotsStore({ getSupabase: () => cloud }).load, getSync: () => services.getService(services.SERVICES.workspaceSync)
    });
    Object.assign(device.page, { api, passkeys, renew, strengthen });
  };
  device.close = async () => {
    if (!device.page) return;
    const { life, api } = device.page;
    life.over = true;
    handlersOff(device.page);
    vault.lockSyncVault(username); // the memory of the page is gone, what the device keeps is not
    void api?.stop?.();
    device.page = null;
  };
  const handlersOff = (page) => { page.told = () => {}; };
  device.record = async () => JSON.parse(values.get(keys.vault) || 'null');
  device.apiKeys = async () => JSON.parse(await device.page.storage.getItem(keys.sensitive) || '{"apiKeys":{}}').apiKeys;
  device.isOpen = () => vault.isSyncVaultUnlocked(username);
  device.vault = vault;
  device.exclusive = (work) => code[name].coordinator.withWorkspaceStorageExclusive(work);
  device.slots = slots;
  device.unlocked = async () => { device.page.window.dispatchEvent(new CustomEvent('astra:sync-vault-unlocked', { detail: { username } })); await wait(); };
  return device;
}

// The place where the browser keeps the device's own key: it answers with the one key.
const keyStore = (deviceKey) => ({
  open() {
    const answer = (value) => { const request = {}; void Promise.resolve(value).then((result) => { request.result = result; request.onsuccess?.(); }); return request; };
    const store = { get: () => answer(deviceKey.then((key) => ({ id: 'device-v1', key }))), add: () => answer(null) };
    const database_ = { transaction: () => ({ objectStore: () => store, commit() {} }), close() {} };
    return answer(database_);
  }
});

async function playRound(seed) {
  const random = numbers(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const userId = await database.createUser();
  const passkeys = new Map(); // credentialId -> { secret, on }
  const log = [];
  const hear = (from, row) => { for (const device of devices) if (device !== from && device.page && random() < 0.8) void wait().then(() => device.page?.told(row)); };
  const devices = ['phone', 'computer'].map((name) => createDevice({ name, userId, random, passkeyOf: (id) => passkeys.get(id), hear }));
  const username = devices[0].username;
  const guarded = random() < 0.4;
  if (guarded) globalThis.localStorage.setItem(`noureonLocalKeyProtection_v1_${username}`, JSON.stringify({ enabled: true, days: 7 }));
  if (process.env.LOG) log.push = (...lines) => { process.stderr.write(`${lines.join(' ')}\n`); return Array.prototype.push.apply(log, lines); };
  const why = () => `(seed ${seed}${guarded ? ', keys protected' : ''})\n${log.join('\n')}`;
  let count = 0;
  let passwords = [`password number ${count}`]; // those that may be the present one: two, when the answer of the cloud was lost
  const retired = [];
  const past = []; // { record, password } as they were in the cloud
  const added = new Map(); // provider -> { key, at }: the last thing said of it
  let clock = 1000;

  const cloudRow = async () => JSON.parse(JSON.stringify((await database.service.query('select vault_record, sensitive_config from public.user_workspaces where user_id = $1', [userId]))[0] || {}));
  const cloudSlots = async () => (await database.service.query('select slots from public.user_vault_recovery where user_id = $1', [userId]))[0]?.slots || [];
  const bytesWith = async (device, record, list) => {
    for (const password of list) try { return { password, keyBytes: await device.vault.openSyncVaultRecordKeyBytes(password, record) }; } catch { /* not this one */ }
    return null;
  };
  const unlock = async (device) => {
    // (A device that has not heard of a change is opened with the password of before.)
    const found = await bytesWith(device, await device.record(), [...passwords, ...retired]);
    if (!found) return false;
    try {
      await device.vault.unlockSyncVault({ storage: device.page.storage, username, password: found.password });
    } catch (error) {
      if (error.code !== 'vault-password-incorrect') throw error; // the record of another device came in just now
      return false;
    }
    await snapshot();
    void device.unlocked();
    const stronger = device.page.strengthen(found.password).catch((error) => { if (!/the page is gone/.test(error.message)) throw error; });
    if (random() < 0.7) await stronger;
    return true;
  };
  const snapshot = async () => { const { vault_record: record } = await cloudRow(); if (record && !past.some((entry) => JSON.stringify(entry.record) === JSON.stringify(record))) past.push({ record, passwords: [...passwords, ...retired] }); };

  const renew = async (device, { next, without }) => {
    await snapshot();
    const found = await bytesWith(device, await device.record(), [...passwords, ...retired]);
    if (!found) return 'cannot';
    const password = next || found.password;
    try {
      if (!await device.page.renew({ keyBytes: found.keyBytes, password, without })) return 'said no';
      if (next) { retired.push(...passwords.filter((entry) => entry !== next)); passwords = [next]; }
      return 'done';
    } catch (error) {
      if (!['vault-needs-connection', 'vault-changed-elsewhere', 'recovery-not-saved', 'keyguard-needs-passkey', 'passkey-cancelled'].includes(error?.code)) throw error;
      const { vault_record: record } = await cloudRow();
      if (next && await bytesWith(device, record, [next])) { retired.push(...passwords); passwords = [next]; }
      return error.code;
    }
  };

  const act = {
    async key(device) {
      if (guarded && !device.isOpen()) return 'locked';
      const provider = pick(['gemini', 'openrouter', 'nvidia', 'openai']);
      const key = random() < 0.2 ? '' : `key-${count += 1}`;
      const at = clock += 1;
      await device.page.api.queueLocalChange('sensitive'); // (The app marks the change before and after it writes it.)
      const { storage } = device.page;
      try {
        await device.exclusive(async () => {
          const now = JSON.parse(await storage.getItem(device.keys.sensitive) || '{}');
          await storage.setItem(device.keys.sensitive, JSON.stringify({ apiKeys: { ...now.apiKeys, [provider]: key }, keyStamps: { ...now.keyStamps, [provider]: at } }));
        });
      } catch (error) {
        // The other device changed the password just now and this one locked: the app keeps what was typed until the unlock.
        if (error.code === 'local-keys-locked') return 'locked';
        throw error;
      }
      added.set(provider, key);
      await device.page.api.queueLocalChange('sensitive');
      return `${provider} = ${key || '(deleted)'}`;
    },
    password: (device) => renew(device, { next: `password number ${count += 1}` }),
    async addPasskey(device) {
      const found = await bytesWith(device, await device.record(), passwords);
      if (!found) return 'cannot';
      const { slots } = await device.page.passkeys.reload();
      if (slots.length > 3) return 'enough';
      const credentialId = `cred-${count += 1}`;
      const made = { secret: Uint8Array.from({ length: 32 }, () => Math.floor(random() * 256)), on: device.name };
      let slot = await device.slots.createPasskeySlot({ secret: made.secret, credentialId, prfSalt: device.slots.bytesToBase64(new Uint8Array(32).fill(1)), keyBytes: found.keyBytes, keyId: (await device.record()).keyId, label: credentialId });
      if (random() < 0.3) { const { box: _box, ...before } = slot; slot = before; }
      // The slot is made for the record in the cloud only when this device is not behind; the page would find the passkey of no use otherwise, so it is not counted.
      const { vault_record: record } = await cloudRow();
      if (!record || !await device.vault.verifySyncVaultKeyBytes(record, found.keyBytes)) return 'behind';
      passkeys.set(credentialId, made);
      try {
        await database.service.query('insert into public.user_vault_recovery (user_id, slots) values ($1, $2::jsonb) on conflict (user_id) do update set slots = excluded.slots', [userId, JSON.stringify([...await cloudSlots(), slot])]);
      } catch (error) {
        // The record was made again meanwhile (behind an unlock) and its data key has a name now.
        if (!/sync_vault_changed/.test(error.message)) throw error;
        passkeys.delete(credentialId);
        return 'behind';
      }
      return credentialId;
    },
    // A page from before this work, on a third device, changes the password: the record of version 2 is made again with the same data key.
    async oldPageChanges(device) {
      await snapshot();
      const { vault_record: record } = await cloudRow();
      const found = record?.version === 2 && await bytesWith(device, record, passwords);
      if (!found) return 'cannot';
      const next = `password number ${count += 1}`;
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const wrapping = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 1 }, await subtle.importKey('raw', new TextEncoder().encode(next), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
      const text = (bytes) => device.slots.bytesToBase64(new Uint8Array(bytes));
      const made = { ...record, iterations: 1, salt: text(salt), iv: text(iv), wrappedKey: text(await subtle.encrypt({ name: 'AES-GCM', iv }, wrapping, found.keyBytes)) };
      const written = await database.service.query('update public.user_workspaces set vault_record = $2::jsonb where user_id = $1 and vault_record = $3::jsonb returning user_id', [userId, JSON.stringify(made), JSON.stringify(record)]);
      if (!written.length) return 'was second';
      retired.push(...passwords);
      passwords = [next];
      return 'done';
    },
    async removePasskey(device) {
      const { slots, loaded } = await device.page.passkeys.reload();
      if (!loaded || !slots.length) return 'none';
      const slot = pick(slots);
      return `${slot.credentialId}: ${await renew(device, { without: slot.id })}`;
    },
    async unlock(device) {
      if (random() < 0.5) return unlock(device);
      try { await device.page.passkeys.reload(); await device.page.passkeys.unlockWithPasskey(); await device.unlocked(); return 'with a passkey'; } catch (error) {
        if (!/^(passkey|recovery|vault)-/.test(String(error?.code))) throw error;
        return error.code;
      }
    },
    async lock(device) { device.vault.lockSyncVault(username, { storage: device.page.storage }); return ''; },
    async reopen(device) { await device.close(); await device.open(); return ''; },
    async close(device) { await device.close(); return ''; },
    async sync(device) { await device.page.api.syncNow(); return ''; },
    async trouble(device) { device.trouble = pick([0, 0, 0.3, 1]); return String(device.trouble); }
  };

  const settle = async () => {
    for (const device of devices) { device.trouble = 0; if (!device.page) await device.open(); }
// (Two that send their keys at the same moment may leave the cloud with those of one; the other sees that and sends its own again. So it goes on until nothing moves.)
    const calm = async () => JSON.stringify([await cloudRow(), devices.map((device) => [device.isOpen(), device.page.api.getStatus().kinds])]);
    for (let turn = 0, still = 0, before = ''; turn < 15 && (turn < 4 || still < 2); turn += 1) {
      for (const device of devices) { await device.page.api.syncNow(); if (!device.isOpen()) await unlock(device); await wait(); }
      const now = await calm();
      still = now === before ? still + 1 : 0;
      before = now;
    }
    const { vault_record: record, sensitive_config: sealed } = await cloudRow();
    const [first] = devices;
    const present = await bytesWith(first, record, passwords);
    assert.ok(present, `no password that was set opens the vault ${why()}`);
    assert.equal(await bytesWith(first, record, retired.filter((entry) => entry !== present.password)), null, `an earlier password opens it ${why()}`);
    passwords = [present.password];
    const key = await first.vault.unlockSyncVaultRecord(present.password, record);
    const keys = sealed ? (await first.vault.decryptSyncVaultPayload(sealed, key)).apiKeys : {};
    for (const [provider, value] of added) assert.equal(keys[provider] || '', value, `the cloud's key of ${provider} ${why()}`);
    if (sealed && record.keyId) assert.equal(sealed.vault, record.keyId, why());
    for (const device of devices) {
      assert.ok(device.isOpen(), `${device.name} is not open ${why()}`);
      const here = await device.apiKeys();
      for (const [provider, value] of added) assert.equal(here[provider] || '', value, `${device.name}'s key of ${provider} ${why()}`);
      assert.equal((await device.record()).id, record.id, `${device.name} has another record ${why()}`);
      assert.equal(device.vault.getUnlockedSyncVaultKeyId(username), record.keyId || '', `${device.name} holds another key ${why()}`);
      assert.deepEqual(device.page.api.getStatus().kinds, { config: { state: 'synced' }, sensitive: { state: 'synced' }, vault: { state: 'synced' } }, `${device.name} ${why()}`);
      if (guarded && values(device)) assert.match(values(device), /^nv1\./, why());
    }
    for (const slot of await cloudSlots()) {
      const { keyBytes } = await first.slots.openRecoverySlot(slot, passkeys.get(slot.credentialId).secret);
      assert.deepEqual([...keyBytes], [...present.keyBytes], `the passkey ${slot.credentialId} gives another key ${why()}`);
    }
    // Whoever kept an earlier record and its password reads nothing of what is there now.
    for (const old of past) {
      // (Every new data key puts the one before into `previous`; a record that was only made again has as many as before, and the same key.)
      if ((old.record.previous || []).length === (record.previous || []).length) continue;
      const theirs = await bytesWith(first, old.record, [...old.passwords, ...retired, ...passwords]);
      if (theirs && sealed) await assert.rejects(first.vault.decryptSyncVaultPayload(sealed, await subtle.importKey('raw', theirs.keyBytes, 'AES-GCM', false, ['decrypt'])), `an earlier key opens what is there now ${why()}`);
    }
    await snapshot();
    // Once more with the password on one device: the record is of today's kind then, under the same data key, and the other device did not have to unlock.
    const [one, other] = random() < 0.5 ? devices : [...devices].reverse();
    if (random() < 0.4 || !first.vault.needsStrongerVaultRecord(record)) return;
    one.vault.lockSyncVault(username, { storage: one.page.storage });
    await one.vault.unlockSyncVault({ storage: one.page.storage, username, password: present.password });
    await one.unlocked();
    await one.page.strengthen(present.password);
    const stronger = (await cloudRow()).vault_record;
    log.push(`${one.name} makes the record again`);
    assert.equal(first.vault.needsStrongerVaultRecord(stronger), false, why());
    if (record.keyId) assert.equal(stronger.keyId, record.keyId, why());
    assert.deepEqual([...(await bytesWith(first, stronger, [present.password])).keyBytes], [...present.keyBytes], why());
    for (let turn = 0; turn < 6 && other.vault.getUnlockedSyncVaultKeyId(username) !== stronger.keyId; turn += 1) { await other.page.api.syncNow(); await wait(); }
    assert.ok(other.isOpen(), `${other.name} had to unlock ${why()}`);
    assert.equal(other.vault.getUnlockedSyncVaultKeyId(username), stronger.keyId, why());
    await settle();
  };
  const values = (device) => device.values.get(device.keys.sensitive);

  // It starts on one device; the record is of the form of today, or of one of the two before it.
  const [phone, computer] = devices;
  await phone.open();
  const form = pick(['today', 'yesterday', 'before', 'before', 'oldest']);
  if (form === 'today') await phone.vault.createAndUnlockSyncVault({ storage: phone.page.storage, username, password: passwords[0] });
  else if (form === 'yesterday') await phone.page.storage.setItem(phone.keys.vault, JSON.stringify((await phone.vault.createSyncVaultRecord(passwords[0], { iterations: 1 })).record));
  else {
    const made = await phone.vault.createLegacySyncVaultRecord(passwords[0]);
    await phone.page.storage.setItem(phone.keys.vault, JSON.stringify(made.record));
    if (form === 'before') await phone.vault.unlockSyncVault({ storage: phone.page.storage, username, password: passwords[0] });
  }
  log.push(`the vault is of ${form}`);
  await phone.page.api.queueLocalChange('vault');
  await phone.page.api.flush();
  if (!phone.isOpen()) await phone.vault.unlockSyncVault({ storage: phone.page.storage, username, password: passwords[0] });
  await computer.open();
  await computer.vault.unlockSyncVault({ storage: computer.page.storage, username, password: passwords[0] });
  await computer.unlocked();
  if (random() < 0.5) await settle();
  const names = ['key', 'key', 'key', 'password', 'password', 'addPasskey', 'removePasskey', 'oldPageChanges', 'unlock', 'unlock', 'lock', 'reopen', 'reopen', 'close', 'sync', 'sync', 'trouble'];
  try {
    for (let part = 0; part < 2; part += 1) {
      for (let step = 0; step < 12; step += 1) {
        const device = pick(devices);
        if (!device.page) { await device.open(); log.push(`${device.name} opens`); }
        const name = pick(names);
        const at = log.push(`${device.name} ${name}…`) - 1;
        log[at] = `${device.name} ${name} ${await act[name](device)}`;
      }
      log.push('— quiet —');
      await settle();
    }
  } catch (error) {
    if (!String(error.message).includes('(seed ')) error.message += ` ${why()}`;
    throw error;
  } finally {
    for (const device of devices) await device.close();
    globalThis.localStorage.removeItem(`noureonLocalKeyProtection_v1_${username}`);
  }
}

test(`the sync password on two devices, ${ROUNDS} rounds from seed ${SEED}`, { timeout: 1_800_000 }, async () => {
  for (let round = 0; round < ROUNDS; round += 1) await playRound(SEED + round);
});
