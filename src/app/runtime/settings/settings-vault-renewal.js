// What the settings do to give the sync vault a new data key (sync/vault-renewal.js): when the sync password is changed or reset, and when a passkey is taken away. The passkeys that stay are looked at
// first, the person confirms with the authenticator app when one is set up (the cloud wants its code for the passkeys' data), and the sync of the settings does the change.

import { SERVICES, getService } from '../services.js';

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
