// The computers a person connected (table `computers`): asked when the extension wants a ticket, listed and cut off in the settings (routes.js). A computer is worked only after the person pressed "connect" on it.

// A person has a few; more than this and the ones not used for longest go.
const MOST = 20;
// How old "last used" may be before it is written again.
const STALE_MS = 10 * 60 * 1000;
const nameOf = (name) => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);

export function createComputerStore({ db, now = Date.now }) {
  const time = () => new Date(now()).toISOString();
  const mine = (userId, device) => ({ user_id: `eq.${userId}`, ...(device ? { device: `eq.${device}` } : {}) });
  const rowOf = async (userId, device) => (await db.select('computers', { filters: mine(userId, device), select: 'device,name,last_used_at,disconnected_at', limit: 1 }))?.[0] || null;
  const write = (userId, device, values) => db.upsert('computers', { user_id: userId, device, ...values }, { onConflict: 'user_id,device' });

  return {
    /** Whether a computer may work for this person. `connect`: they pressed the button on it. */
    async admit(userId, device, { name = '', connect = false } = {}) {
      const row = await rowOf(userId, device);
      if (!connect && (!row || row.disconnected_at)) return false;
      const called = nameOf(name) || row?.name || '';
      if (connect || row.name !== called || now() - Date.parse(row.last_used_at) > STALE_MS) await write(userId, device, { name: called, last_used_at: time(), disconnected_at: null });
      if (!row) {
        const all = await db.select('computers', { filters: mine(userId), select: 'device', order: 'last_used_at.desc', limit: 100 });
        for (const old of all.slice(MOST)) await db.remove('computers', mine(userId, old.device));
      }
      return true;
    },
    /** The connected ones, the last used first: [{ device, name, lastUsedAt }]. */
    async list(userId) {
      const rows = await db.select('computers', { filters: { ...mine(userId), disconnected_at: 'is.null' }, select: 'device,name,last_used_at', order: 'last_used_at.desc', limit: MOST });
      return rows.map((row) => ({ device: row.device, name: row.name, lastUsedAt: row.last_used_at }));
    },
    /** Cut off: it is not worked until the person connects it again on that computer. */
    async disconnect(userId, device) { await write(userId, device, { disconnected_at: time() }); }
  };
}
