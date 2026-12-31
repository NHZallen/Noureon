// The passkey card of the security page, and everything of the sync vault's recovery that needs the passkey (docs/superpowers/specs/2026-11-12-vault-recovery-design.md,
// §4, §5, §16). A recovery slot is the data key of the vault (the one the API keys are encrypted with; the sync password only wraps it) sealed in the browser with
// a secret that only the person's passkey can compute (WebAuthn PRF); the cloud keeps the sealed text alone. This file makes a slot, lists them, takes one away, opens one when the password is
// forgotten, opens the vault with one (the daily unlock), and says which slots stay when the vault gets a new data key (settings-vault-renewal.js): a slot that has a box takes the new key without its
// passkey (vault-recovery-slots.js); one from before needs its passkey once.

import { openSyncVaultRecordKeyBytes, readSyncVaultRecord, unlockSyncVaultWithKeyBytes, verifySyncVaultKeyBytes } from '../../sync/sync-vault.js';
import { addRecoverySlot, addSlotBox, canRenewSlot, createPasskeySlot, openRecoverySlot, removeRecoverySlot } from '../../sync/vault-recovery-slots.js';
import { passkeyPrfAvailability, readAnyRecoveryPasskey, registerRecoveryPasskey } from '../../sync/passkey-prf.js';
import { createRecoverySlotsStore } from './settings-vault-recovery-slots-store.js';
import { deviceName } from '../security/device-name.js';
import { SERVICES, getService } from '../services.js';
import { createRowMoreButton } from './settings-row-menu.js';

const ERROR_TEXTS = {
  'passkey-cancelled': ['securityPasskeyCancelled', '沒有確認通行金鑰，所以沒有完成。'],
  'passkey-blocked': ['securityPasskeyBlocked', '這個瀏覽器沒有跳出通行金鑰的確認視窗。若是從 app（例如 Google app）裡開的網頁，請改用 Safari 或 Chrome 開啟。'],
  'passkey-exists': ['securityPasskeyExists', '這把通行金鑰已經登記過了。要再登記一把，請用另一台裝置或另一把金鑰。'],
  'passkey-unsupported': ['securityPasskeyUnsupportedHere', '這個瀏覽器或這個網址不能使用通行金鑰。'],
  'passkey-prf-unsupported': ['securityPasskeyNoPrf', '這把通行金鑰不能用來救援同步密碼。請改用另一個裝置或瀏覽器。'],
  'passkey-none': ['securityPasskeyNone', '還沒有登記通行金鑰。'],
  'passkey-unknown': ['securityPasskeyUnknown', '這不是登記過的救援通行金鑰。'],
  'recovery-slots-full': ['securityPasskeyFull', '救援通行金鑰已達上限，請先移除一把。'],
  'recovery-slot-unreadable': ['securityPasskeyUnreadable', '這把通行金鑰打不開救援資料。'],
  'vault-key-mismatch': ['securityPasskeyMismatch', '這把通行金鑰屬於另一個金鑰庫（同步密碼清除或重新開始過）。請用同步密碼解鎖，再重新新增通行金鑰。'],
  'recovery-not-saved': ['securityPasskeyNotSaved', '救援資料沒有儲存。若已設定驗證器，請先輸入驗證碼。'],
  'keyguard-needs-passkey': ['securityKeyguardNeedsPasskey', '本機金鑰保護開啟時，不能移除最後一把通行金鑰。請先關閉保護。'],
  'passkey-failed': ['securityPasskeyFailed', '通行金鑰操作失敗。']
};

/** The message in the person's language for the errors of this file (empty for any other error). */
export const passkeyErrorText = (error, text) => {
  const entry = ERROR_TEXTS[error?.code];
  // The browser's own name for what happened goes after it, in brackets: it tells a support request what kind of refusal it was.
  return entry ? `${text(entry[0], entry[1])}${error.detail ? ` (${error.detail})` : ''}` : '';
};

const sameKey = (one, two) => one.length === two.length && one.every((byte, index) => byte === two[index]);

const formatDate = (value, locale) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(locale || undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

export function createPasskeyControls({
  document, window, storage, getSupabase, getCurrentUser, getElements, text, showNotification, notifyError, confirmIdentity, notifySecurity = () => {}, isKeyguardOn = () => false,
  renewVault = async () => false, askPassword = (...args) => getService(SERVICES.promptDialog)?.(...args, 'password'),
  passkey = { availability: passkeyPrfAvailability, register: registerRecoveryPasskey, readAny: readAnyRecoveryPasskey },
  store = createRecoverySlotsStore({ getSupabase })
}) {
  let state = { slots: [], raw: [], loaded: false };
  let availability = 'unknown';
  let opened = false; // the form to add one (the sync password) is folded away until asked for
  // What the add flow needs, read when the card is drawn: the browser wants the passkey asked for right after the tap, and a wait before it can be refused.
  let cached = { record: null, userId: '' };
  const rpId = () => window.location.hostname;
  const isCloud = () => getCurrentUser?.()?.authProvider === 'supabase';
  const show = (node, yes) => node?.classList.toggle('hidden', !yes);

  const currentRecord = async () => {
    const user = getCurrentUser?.();
    return user?.username ? readSyncVaultRecord(storage, user.username) : null;
  };

  async function userIdOf() {
    const { data } = await getSupabase().auth.getSession();
    return data?.session?.user?.id || getCurrentUser()?.username || 'noureon';
  }

  async function load() {
    if (!isCloud() || !getSupabase()) return state; // a local account (or no cloud yet) has no recovery to read
    try {
      state = { ...await store.load(), loaded: true };
    } catch (error) {
      if (error?.code !== 'session-required') globalThis.console?.warn?.('The recovery data could not be read.', error);
      state = { ...state, loaded: false };
    }
    return state;
  }

  const ensure = async () => (state.loaded ? state : load());
  // `change(slots)`: what is to be made of the list; it is read again first, as another device may have changed it since the card was drawn.
  const keep = async (change) => {
    const kept = await store.save(change((await store.load()).slots));
    state = { ...state, slots: kept, raw: kept };
  };

  // A slot that is changed names the data key that is in it (the cloud asks for that once the record has a name for its key); one from before does not yet.
  const named = (slot, record) => (record?.keyId && !slot.vault ? { ...slot, vault: record.keyId } : slot);

  // ----- the card
  function renderList() {
    const list = getElements().passkeyList;
    list.textContent = '';
    for (const slot of state.slots) {
      const item = document.createElement('li');
      item.className = 'us-pk';
      item.dataset.slotId = slot.id;
      const name = document.createElement('span');
      name.className = 'us-pk-name';
      name.textContent = slot.label || text('securityPasskeyDefaultName', '通行金鑰'); // the device and browser it was made on
      const meta = document.createElement('span');
      meta.className = 'us-pk-meta';
      meta.textContent = formatDate(slot.createdAt, window.document?.documentElement?.lang);
      const more = createRowMoreButton({
        document,
        label: text('securityPasskeyMore', '更多'),
        getItems: () => [
          { label: text('securityPasskeyRename', '改名'), icon: 'rename', action: () => guard(() => rename(slot.id))() },
          { label: text('securityPasskeyRemove', '移除'), icon: 'trash', danger: true, action: () => guard(() => remove(slot.id))() }
        ]
      });
      item.append(name, meta, more);
      list.append(item);
    }
  }

  async function refresh() {
    const elements = getElements();
    if (!elements.passkeyCard) return;
    show(elements.passkeyCard, isCloud());
    if (!isCloud()) return;
    availability = await passkey.availability();
    await load();
    const record = await currentRecord();
    cached = { record, userId: await userIdOf().catch(() => '') };
    const has = state.slots.length > 0;
    const usable = availability !== 'no' && availability !== 'in-app';
    show(elements.passkeyUnsupported, availability === 'no');
    show(elements.passkeyInApp, availability === 'in-app');
    show(elements.passkeyNoVault, usable && !record);
    // The old recovery by Email is gone: a person with a sync password and no passkey is told once they open this card.
    show(elements.passkeyLegacy, usable && Boolean(record) && !has);
    show(elements.passkeyOpen, usable && Boolean(record));
    show(elements.passkeyAdd, usable && Boolean(record) && opened);
    elements.passkeyOpen.setAttribute('aria-expanded', String(opened));
    show(elements.passkeyList, has);
    renderList();
  }

  // The name of a passkey is the device and the browser it was made on ("iPhone · Safari"), so a person knows which is which; a second one of the same kind gets a number.
  const nameForNewPasskey = () => {
    const base = deviceName(window.navigator?.userAgent);
    const taken = state.slots.filter((slot) => slot.label === base || slot.label?.startsWith(`${base} `)).length;
    return taken ? `${base} ${taken + 1}` : base;
  };

  // ----- adding one (the passkey is asked for first: the browser wants it right after the tap), taking one away
  async function add() {
    const user = getCurrentUser();
    const elements = getElements();
    const password = elements.passkeyPassword.value;
    if (!password) throw new Error(text('securityPasskeyPasswordRequired', '請輸入目前的同步密碼。'));
    if (!cached.record && !await currentRecord()) throw Object.assign(new Error(), { code: 'vault-not-configured' });
    if (state.slots.length >= 8) throw Object.assign(new Error(), { code: 'recovery-slots-full' });
    const made = await passkey.register({
      rpId: rpId(), userId: new TextEncoder().encode(cached.userId || await userIdOf()), userName: user.email || user.displayName || 'Noureon',
      excludeCredentialIds: state.slots.map((slot) => slot.credentialId)
    });
    // (The record as it is now: another tab may have changed the password since the card was drawn.)
    const record = await currentRecord() || cached.record;
    const keyBytes = await openSyncVaultRecordKeyBytes(password, record); // the sync password is the right one, or this throws
    const slot = await createPasskeySlot({
      secret: made.secret, credentialId: made.credentialId, prfSalt: made.prfSalt, keyBytes, keyId: record.keyId,
      label: nameForNewPasskey()
    });
    await keep((slots) => addRecoverySlot(slots, slot));
    elements.passkeyPassword.value = '';
    opened = false;
    notifySecurity('passkey-added');
    showNotification(text('securityPasskeyAdded', '通行金鑰已新增。忘記同步密碼時，可以用它救援，也可以用它解鎖。'));
    await refresh();
  }

  // The name is only a label in the open next to the sealed text (a passkey is told from another by it): changing it touches nothing that is secret.
  async function rename(slotId) {
    await ensure();
    const slot = state.slots.find((entry) => entry.id === slotId);
    if (!slot) return;
    const answer = window.prompt(text('securityPasskeyRenamePrompt', '這把通行金鑰的新名稱'), slot.label || '');
    const label = String(answer ?? '').trim().slice(0, 40);
    if (!label || label === slot.label) return;
    if (!await confirmIdentity({ onlyIfSet: true })) return;
    const record = await currentRecord();
    await keep((slots) => slots.map((entry) => (entry.id === slotId ? named({ ...entry, label, updatedAt: new Date().toISOString() }, record) : entry)));
    await refresh();
  }

  async function remove(slotId) {
    await ensure();
    const last = state.slots.length === 1;
    // With the protection of the keys on, the passkey is the way to unlock them: the last one stays until the protection is off.
    if (last && isKeyguardOn()) throw Object.assign(new Error(), { code: 'keyguard-needs-passkey' });
    const question = last
      ? text('securityPasskeyRemoveLastConfirm', '這是最後一把。移除後，忘記同步密碼就無法救援，只能重新開始。確定要移除嗎？')
      : text('securityPasskeyRemoveConfirm', '移除這把通行金鑰的救援資料？（裝置上的通行金鑰本身不會被刪除。）');
    const record = await currentRecord();
    if (record) {
      // The vault gets a new data key, so the passkey that goes opens nothing from now on. The sync password is what the new key is put under.
      const password = await askPassword(`${question} ${text('securityPasskeyPasswordRequired', '請輸入目前的同步密碼。')}`, text('securityPasskeyRemove', '移除'));
      if (!password) return;
      if (!await renewVault({ keyBytes: await openSyncVaultRecordKeyBytes(password, record), password, without: slotId })) return;
    } else {
      if (!window.confirm(question) || !await confirmIdentity()) return;
      await keep((slots) => removeRecoverySlot(slots, slotId));
    }
    notifySecurity('passkey-removed');
    showNotification(text('securityPasskeyRemoved', '已移除。'));
    await refresh();
  }

  // ----- the recovery of the vault
  /** Opens one of the slots with its passkey (the person confirms) and gives the data key of the vault. It has to be the key of the vault kept here. */
  async function openKey() {
    await ensure();
    if (!state.slots.length) throw Object.assign(new Error(), { code: 'passkey-none' });
    const found = await passkey.readAny({ rpId: rpId(), slots: state.slots });
    const record = await currentRecord();
    const tryOpen = async (slot) => {
      const { keyBytes } = await openRecoverySlot(slot, found.secret);
      if (record && !await verifySyncVaultKeyBytes(record, keyBytes)) throw Object.assign(new Error(), { code: 'vault-key-mismatch' });
      return { slot, keyBytes };
    };
    let opened;
    try {
      opened = await tryOpen(found.slot);
    } catch (error) {
      // What was read when the page was drawn may be from before the password was changed on another device: the passkey's secret is the same, the slot is not.
      await load();
      const now = state.slots.find((slot) => slot.id === found.slot.id);
      if (!now || JSON.stringify(now) === JSON.stringify(found.slot)) throw error;
      opened = await tryOpen(now);
    }
    if (!opened.slot.box) await giveBox(opened.slot, found.secret, opened.keyBytes);
    return opened.keyBytes;
  }

  // A slot from before gets its box now that its passkey answered. When it cannot be kept (the authenticator's code is asked for), it is at hand for this visit.
  async function giveBox(slot, secret, keyBytes) {
    const boxed = named(await addSlotBox(slot, { secret, keyBytes }), await currentRecord());
    const same = JSON.stringify(slot);
    const put = (slots) => slots.map((entry) => (JSON.stringify(entry) === same ? boxed : entry));
    state = { ...state, slots: put(state.slots) };
    try {
      await keep(put);
    } catch (error) {
      globalThis.console?.warn?.('The passkey stays in its earlier form for now.', error);
    }
  }

  /**
   * The slots that stay when the vault gets a new data key: { fromSlots (as the cloud has them), slots (each can take it) }, or null when the person said no. A slot from before needs its passkey once: one
   * tap is asked for; those that did not answer (they are on another device) have to be added again, and the person is asked first. `keyBytes`: the present data key.
   */
  async function slotsToKeep({ keyBytes, without = '' }) {
    await ensure();
    if (!state.loaded) throw Object.assign(new Error(), { code: 'vault-needs-connection' });
    const staying = () => state.slots.filter((slot) => slot.id !== without);
    const sort = async () => {
      const ready = [];
      const old = [];
      for (const slot of staying()) (await canRenewSlot(slot, keyBytes) ? ready : old).push(slot);
      return { ready, old };
    };
    let { ready, old } = await sort();
    if (old.length) {
      try {
        const found = await passkey.readAny({ rpId: rpId(), slots: old });
        const { keyBytes: held } = await openRecoverySlot(found.slot, found.secret);
        if (sameKey(held, keyBytes)) await giveBox(found.slot, found.secret, keyBytes);
      } catch (error) {
        if (!/^(passkey|recovery)-/.test(String(error?.code))) throw error;
      }
      ({ ready, old } = await sort());
      const names = old.map((slot) => slot.label || text('securityPasskeyDefaultName', '通行金鑰')).join('、');
      if (old.length && !window.confirm(text('securityPasskeyAddAgain', '這些通行金鑰要重新新增才能再用：{names}。要繼續嗎？').replace('{names}', names))) return null;
    }
    if (state.slots.length && !ready.length && isKeyguardOn()) throw Object.assign(new Error(), { code: 'keyguard-needs-passkey' });
    return { fromSlots: state.raw, slots: ready };
  }

  /** The daily unlock: a passkey instead of the sync password. */
  async function unlockWithPasskey() {
    const user = getCurrentUser();
    const keyBytes = await openKey();
    await unlockSyncVaultWithKeyBytes({ storage, username: user.username, keyBytes });
  }

  /** What the panels offer: the passkey button where there are slots (the recovery panel says so when there are none). */
  async function syncPanels({ recovery = false, unlock = false } = {}) {
    const elements = getElements();
    if (!isCloud()) return;
    const { slots } = await ensure();
    if (recovery) {
      show(elements.recoveryPasskeyButton, slots.length > 0);
      show(elements.recoveryNoPasskey, slots.length === 0);
      show(elements.recoveryFields, slots.length > 0);
    }
    if (unlock) show(elements.unlockPasskeyButton, slots.length > 0 && availability !== 'in-app');
  }

  const guard = (task) => async (event) => {
    event?.preventDefault?.();
    try { await task(); } catch (error) { notifyError(error); }
  };

  function bind() {
    const elements = getElements();
    if (!elements.passkeyCard || elements.passkeyCard.dataset.bound === 'true') return;
    elements.passkeyCard.dataset.bound = 'true';
    elements.passkeyOpen.addEventListener('click', () => { opened = !opened; show(elements.passkeyAdd, opened); elements.passkeyOpen.setAttribute('aria-expanded', String(opened)); });
    elements.passkeyAddButton.addEventListener('click', guard(async () => { if (await confirmIdentity({ onlyIfSet: true })) await add(); }));
  }

  return { bind, refresh, availability: () => availability, openKey, unlockWithPasskey, slotsToKeep, reload: load, syncPanels, hasSlots: async () => (await ensure()).slots.length > 0 };
}
