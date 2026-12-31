// What the settings do to give the sync vault a new data key (sync/vault-renewal.js): when the sync password is changed or reset, and when a passkey is taken away. The passkeys that stay are looked at
// first, the person confirms with the authenticator app when one is set up (the cloud wants its code for the passkeys' data), and the sync of the settings does the change.

import { needsStrongerVaultRecord } from '../../sync/sync-vault.js';
import { getSupabaseClient } from '../../auth/supabase-client.js';
import { SERVICES, getService } from '../services.js';
import { createRecoverySlotsStore } from './settings-vault-recovery-slots-store.js';

/**
 * The person typed the sync password and the vault is open: when its record is from before Argon2id (sync/vault-password-key.js), it is made again now, with the same data key, so nobody has to unlock
 * again. It goes on behind the page and says nothing: when it cannot be done now, it is done the next time.
 */
export async function strengthenVault({ password, record, loadSlots = createRecoverySlotsStore({ getSupabase: getSupabaseClient }).load, getSync = () => getService(SERVICES.workspaceSync) }) {
  const sync = getSync();
  if (!password || !needsStrongerVaultRecord(record) || typeof sync?.renewVault !== 'function') return;
  try {
    await sync.renewVault({ password, fromSlots: (await loadSlots()).raw, sameKey: true });
  } catch (error) {
    globalThis.console?.warn?.('The record of the sync password stays in its earlier form for now.', error);
  }
}

/** Resolves a function: renew({ keyBytes, password, without }) -> true when it was done, false when the person said no. `without`: the id of the passkey slot that goes. */
export function createVaultRenewal({ getPasskeys, confirmIdentity, getSync = () => getService(SERVICES.workspaceSync) }) {
  return async ({ keyBytes, password, without = '' }) => {
    const passkeys = getPasskeys();
    const sync = getSync();
    if (typeof sync?.renewVault !== 'function') throw Object.assign(new Error('The sync is not running.'), { code: 'vault-needs-connection' });
    const kept = await passkeys.slotsToKeep({ keyBytes, without });
    if (!kept) return false;
    if (kept.fromSlots.length && !await confirmIdentity({ onlyIfSet: true })) return false;
    try {
      await sync.renewVault({ keyBytes, password, ...kept });
    } finally {
      await passkeys.reload();
    }
    return true;
  };
}
