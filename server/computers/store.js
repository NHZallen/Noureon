// The computers a person connected (table `computers`): asked when the extension wants a ticket, listed and cut off in the settings (routes.js). A computer is worked only after the
// person signed in to the extension on it (`connect`), and as long as the browser is signed in to the website as it was then: signed out there, or cut off, it needs that again.

// A person has a few; more than this and the ones not used for longest go.
const MOST = 20;
// How old "last used" may be before it is written again.
const STALE_MS = 10 * 60 * 1000;
const nameOf = (name) => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);

export function createComputerStore({ db, now = Date.now }) {
  const time = () => new Date(now()).toISOString();
  const mine = (userId, device) => ({ user_id: `eq.${userId}`, ...(device ? { device: `eq.${device}` } : {}) });
  const rowOf = async (userId, device) => (await db.select('computers', { filters: mine(userId, device), select: 'device,name,last_used_at,disconnected_at,login_session', limit: 1 }))?.[0] || null;
  const write = (userId, device, values) => db.upsert('computers', { user_id: userId, device, ...values }, { onConflict: 'user_id,device' });

  return {
    /** Whether a computer may work for this person. `session`: the one of the website that asks. */
    async admit(userId, device, { name = '', session = '' } = {}) {
      const row = await rowOf(userId, device);
      if (!row || row.disconnected_at || !session || row.login_session !== session) return false;
      const called = nameOf(name) || row.name;
      if (row.name !== called || now() - Date.parse(row.last_used_at) > STALE_MS) await write(userId, device, { name: called, last_used_at: time() });
      return true;
    },
    /** The person signed in to the extension on a computer, whose website has this session. */
    async connect(userId, device, { name = '', session = '' } = {}) {
      await write(userId, device, { name: nameOf(name), last_used_at: time(), disconnected_at: null, login_session: session || null });
      const all = await db.select('computers', { filters: mine(userId), select: 'device', order: 'last_used_at.desc', limit: 100 });
      for (const old of all.slice(MOST)) await db.remove('computers', mine(userId, old.device));
    },
    /** The connected ones, the last used first: [{ device, name, lastUsedAt }]. */
    async list(userId) {
      const rows = await db.select('computers', { filters: { ...mine(userId), disconnected_at: 'is.null' }, select: 'device,name,last_used_at', order: 'last_used_at.desc', limit: MOST });
      return rows.map((row) => ({ device: row.device, name: row.name, lastUsedAt: row.last_used_at }));
    },
    /** Cut off: it is not worked until the person signs in again on that computer. */
    async disconnect(userId, device) { await write(userId, device, { disconnected_at: time() }); }
  };
}
