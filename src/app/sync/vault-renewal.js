// A new data key for the sync vault (NOU-285): when the sync password is changed or reset, and when a passkey is taken away. A new record under the password, the API keys sealed with the new data key, and
// the new data key put into the passkeys that stay go up in one call (public.replace_sync_vault) that writes all three or nothing; only then is anything changed on this device. So whoever holds the old
// data key (a lost phone, a passkey that was taken away, an old password with an old copy of the record) can open nothing that is sealed after it.
// The same way is taken with `sameKey` when only the record is made again, because the password locks the data key better now (vault-password-key.js): the devices and the passkeys keep what they have.

import { holdsKeys, mergeKeyConfigs } from './api-key-merge.js';
import {
  createRenewedVaultRecord, createStrongerVaultRecord, decryptSyncVaultPayload, encryptSyncVaultPayload, getPreviousSyncVaultKeys, getUnlockedSyncVaultKey, needsStrongerVaultRecord, openRenewedSyncVault, openSyncVaultRecordKeyBytes,
  rememberRenewedSyncVault, unlockSyncVaultWithKeyBytes, verifySyncVaultKeyBytes
} from './sync-vault.js';
import { renewSlot } from './vault-recovery-slots.js';
import { settleCloudUpload } from './cloud-sync-versioning.js';

const coded = (message, code, cause) => Object.assign(new Error(message, cause && { cause }), { code });
const parse = (text) => {
  try { return typeof text === 'string' ? JSON.parse(text) : text || null; } catch { return null; }
};
const sameBytes = (one, two) => one.length === two.length && one.every((byte, index) => byte === two[index]);

/**
 * `cloud`: what the sync of the settings (cloud-workspace-sync.js) lends: { supabase, storage, username, keys, metaKey, fetchRemote, readStoredMeta, exclusive }.
 * `keyBytes`: the present data key (the sync password or a passkey gave it). `password`: the sync password from now on (a new one, or the same). `fromSlots`: the slots as they are in the cloud;
 * `slots`: those that stay (each with a box, vault-recovery-slots.js). `sameKey`: the data key and the
 * password stay (the password gives the key, so `keyBytes` is left out), and the slots go back as they are. Resolves { remote, sensitiveSettled, keysChanged }, or null when there was nothing to do.
 */
export async function renewSyncVault(cloud, { keyBytes, password, fromSlots = [], slots = [], sameKey = false }) {
  const { supabase, storage, username, keys, metaKey, fetchRemote, readStoredMeta, exclusive } = cloud;
  let remote;
  try {
    remote = await fetchRemote();
  } catch (error) {
    throw coded('The cloud cannot be reached.', 'vault-needs-connection', error);
  }
  if (!remote?.vault_record) throw coded('The sync password has not reached the cloud yet.', 'vault-needs-connection');
  if (sameKey) {
    if (!needsStrongerVaultRecord(remote.vault_record)) return null;
    // The password that was typed on this device may be the one from before: a record from before version 3 kept its data key when the password was changed, so the password has to open the cloud's.
    keyBytes = await openSyncVaultRecordKeyBytes(password, remote.vault_record).catch(() => new Uint8Array(32));
  }
  // The data key that was shown has to be the one of the record in the cloud, or another device was first.
  if (!await verifySyncVaultKeyBytes(remote.vault_record, keyBytes)) throw coded('Another device changed the sync password.', 'vault-changed-elsewhere');
  await unlockSyncVaultWithKeyBytes({ storage, username, keyBytes });

  const made = await (sameKey ? createStrongerVaultRecord : createRenewedVaultRecord)({ record: remote.vault_record, keyBytes, password });
  const record = remote.vault_record.id ? { ...made.record, after: remote.vault_record.id } : made.record;
  if (!sameBytes(await openSyncVaultRecordKeyBytes(password, record), made.keyBytes)) throw coded('The new record does not open.', 'vault-renewal-failed');

  const startedRevision = (await readStoredMeta()).sensitive?.localRevision;
  const local = parse(await storage.getItem(keys.sensitive));
  const merged = await withCloudKeys(remote.sensitive_config, local, [getUnlockedSyncVaultKey(username), ...getPreviousSyncVaultKeys(username)]);
  const sealed = holdsKeys(merged) ? await encryptSyncVaultPayload(merged, made.key, { keyId: record.keyId }) : null;
  if (sealed && JSON.stringify(await decryptSyncVaultPayload(sealed, made.key)) !== JSON.stringify(merged)) throw coded('The keys do not open with the new key.', 'vault-renewal-failed');
  const nextSlots = sameKey ? fromSlots : await Promise.all(slots.map((slot) => renewSlot(slot, { fromKeyBytes: keyBytes, keyBytes: made.keyBytes, keyId: record.keyId })));

  const times = await send();
  const settled = await exclusive(async () => {
    // Read while the old key is the one that is open, written after the new one is: with the protection of the keys on, they are sealed with it.
    const stored = parse(await storage.getItem(keys.sensitive));
    const kept = holdsKeys(merged) ? mergeKeyConfigs(stored, merged, { prefer: 'local' }).value : stored;
    await openRenewedSyncVault({ username, record, keyBytes: made.keyBytes });
    const latest = await readStoredMeta();
    const sensitive = settleCloudUpload(latest.sensitive, startedRevision, times.sensitive_config_updated_at || times.updated_at);
    const meta = { ...latest, sensitive: sensitive.state, vault: { ...latest.vault, dirty: false, remoteUpdatedAt: times.vault_record_updated_at, recordId: record.id } };
    await storage.setItemsAtomic([
      { key: keys.vault, value: JSON.stringify(record) },
      { key: metaKey, value: JSON.stringify(meta) },
      ...(kept ? [{ key: keys.sensitive, value: JSON.stringify(kept) }] : [])
    ]);
    return { complete: sensitive.complete, kept, changed: JSON.stringify(kept) !== JSON.stringify(stored) };
  });
  await rememberRenewedSyncVault({ storage, username, keyBytes: made.keyBytes });
  return {
    remote: { ...remote, ...times, vault_record: record, sensitive_config: sealed },
    sensitiveSettled: settled.complete,
    keysChanged: settled.changed ? settled.kept : null
  };

  async function send() {
    const { data, error } = await supabase.rpc('replace_sync_vault', {
      p_from_vault: remote.vault_record,
      p_from_sensitive: remote.sensitive_config ?? null,
      p_from_slots: fromSlots,
      p_vault: record,
      p_sensitive: sealed,
      p_slots: nextSlots
    });
    if (!error) return data || {};
    // The answer may have been lost on the way after the cloud had taken it.
    const now = await fetchRemote().catch(() => null);
    if (now?.vault_record?.id === record.id) return now;
    const message = String(error.message || '');
    if (message.includes('sync_vault_changed')) throw coded('Another device changed the sync password.', 'vault-changed-elsewhere', error);
    if (message.includes('recovery_not_saved')) throw coded('The recovery data was not saved.', 'recovery-not-saved', error);
    throw coded(message || 'The cloud cannot be reached.', 'vault-needs-connection', error);
  }
}

// The keys of this device with those of the cloud, as at every upload. A copy in the cloud that nothing opens is of no use to anybody: this device's keys are what there is.
async function withCloudKeys(sealed, local, candidates) {
  if (!sealed) return local;
  for (const key of candidates.filter(Boolean)) {
    try {
      return mergeKeyConfigs(local, await decryptSyncVaultPayload(sealed, key), { prefer: 'local' }).value;
    } catch {
      // Not with this one.
    }
  }
  console.warn('Noureon could not read the API keys in the cloud before changing the sync password; this device\'s are sent.');
  return local;
}
