// The tables of the spaces (supabase/migrations/20261228100000_spaces.sql). Everything is by the person's id: nobody reaches the space of somebody else. The keys of a background program are sealed for that
// person and that space (key-vault.js), so an envelope moved to another row cannot be opened, and they are opened here only to run it.

export const MAX_SPACES = 100;
/** The earlier forms of a space that are kept, for the model ("make it as it was"). */
const VERSIONS_KEPT = 12;
// (Without the page, its program, the template and the envelope: what a list needs.)
const LISTED = 'id,user_id,conversation_id,name,icon,job_when,time_zone,uses,sites,needs,next_run_at,last_run_at,last_status,last_error,failures,pinned,origin_id,granted,own_files,created_at,updated_at,key_version,provider:template->model->>provider';
// (What a running page asks for is answered with: all but the page itself and its program, which are up to 400,000 and 60,000 characters and are not needed for that.)
const WORKING = `${LISTED},template`;
const SHARED = 'code,share_id,user_id,space_id,origin_id,owner_name,name,icon,source,job,job_when,uses,sites,with_private,data,files,created_at';

export const aad = (userId, id) => ({ userId, messageId: `space:${id}` });

export function createSpaceStore({ db, vault }) {
  const mine = (userId, id) => ({ user_id: `eq.${userId}`, id: `eq.${id}` });
  const first = (rows) => (Array.isArray(rows) ? rows[0] || null : null);
  const list = async (table, options) => (await db.select(table, options)) || [];
  return {
    list: (userId) => list('spaces', { filters: { user_id: `eq.${userId}` }, select: LISTED, order: 'created_at.desc', limit: MAX_SPACES }),
    ofChat: (userId, conversationId) => list('spaces', { filters: { user_id: `eq.${userId}`, conversation_id: `eq.${conversationId}` }, select: `${LISTED},told,told_at`, order: 'updated_at.desc', limit: 10 }),
    toldBy: async (userId, id) => first(await db.select('spaces', { filters: mine(userId, id), select: `${LISTED},told,told_at`, limit: 1 })),
    get: async (userId, id) => first(await db.select('spaces', { filters: mine(userId, id), select: LISTED, limit: 1 })),
    working: async (userId, id) => first(await db.select('spaces', { filters: mine(userId, id), select: WORKING, limit: 1 })),
    whole: async (userId, id) => first(await db.select('spaces', { filters: mine(userId, id), select: '*', limit: 1 })),
    /** The space of the person that is the one shared as `originId`, or came from it: its id, or ''. */
    async owned(userId, originId) {
      for (const column of ['id', 'origin_id']) {
        const row = first(await db.select('spaces', { filters: { user_id: `eq.${userId}`, [column]: `eq.${originId}` }, select: 'id', limit: 1 }));
        if (row) return row.id;
      }
      return '';
    },
    insert: (row) => db.insert('spaces', row, { returning: 'id' }),
    update: (userId, id, values) => db.update('spaces', mine(userId, id), { ...values, updated_at: new Date().toISOString() }),
    /** The same without touching when it was changed (what the clock writes down). */
    mark: (userId, id, values) => db.update('spaces', mine(userId, id), values),
    remove: (userId, id) => db.remove('spaces', mine(userId, id)),
    claim: (limit, leaseSeconds) => db.rpc('server_claim_space_jobs', { p_limit: limit, p_lease_seconds: leaseSeconds }),

    seal(userId, id, secrets) {
      const { envelope, keyVersion } = vault.seal(secrets, aad(userId, id));
      return { key_envelope: envelope, key_version: keyVersion };
    },
    open: (row) => vault.open(row.key_envelope, row.key_version, aad(row.user_id, row.id)),

    /** What a space remembers, as one object. */
    async data(spaceId) {
      const rows = await list('space_data', { filters: { space_id: `eq.${spaceId}` }, select: 'key,value', limit: 1000 });
      return Object.fromEntries(rows.map((row) => [row.key, row.value]));
    },
    keysOf: (spaceId) => list('space_data', { filters: { space_id: `eq.${spaceId}` }, select: 'key,bytes,updated_at', order: 'key.asc', limit: 200 }),
    put: (userId, spaceId, key, value) => db.rpc('server_space_put', { p_user_id: userId, p_space_id: spaceId, p_key: key, p_value: value }),
    append: (userId, spaceId, key, items, max) => db.rpc('server_space_append', { p_user_id: userId, p_space_id: spaceId, p_key: key, p_items: items, p_max: max }),

    /** The files in the chats of the person (public.server_space_files). */
    filesOfPerson: async (userId, limit) => (await db.rpc('server_space_files', { p_user_id: userId, p_limit: limit })) || [],
    filesOfSpace: (spaceId) => list('space_files', { filters: { space_id: `eq.${spaceId}` }, select: 'path,name,mime,size,note,created_at', order: 'created_at.desc', limit: 3000 }),
    addFiles: (rows) => (rows.length ? db.upsert('space_files', rows, { onConflict: 'space_id,path' }) : null),
    removeFile: (spaceId, path) => db.remove('space_files', { space_id: `eq.${spaceId}`, path: `eq.${path}` }),

    async keepVersion(row, note = '') {
      await db.insert('space_versions', { space_id: row.id, name: row.name, icon: row.icon, source: row.source, job: row.job, job_when: row.job_when, uses: row.uses, sites: row.sites, note: String(note).slice(0, 400) }, { returning: 'id' });
      const old = await list('space_versions', { filters: { space_id: `eq.${row.id}` }, select: 'id', order: 'id.desc', limit: 100 });
      const last = old[VERSIONS_KEPT - 1];
      if (old.length > VERSIONS_KEPT) await db.remove('space_versions', { space_id: `eq.${row.id}`, id: `lt.${last.id}` });
    },
    versions: (spaceId) => list('space_versions', { filters: { space_id: `eq.${spaceId}` }, select: 'id,note,created_at', order: 'id.desc', limit: VERSIONS_KEPT }),
    version: async (spaceId, id) => first(await db.select('space_versions', { filters: { space_id: `eq.${spaceId}`, id: `eq.${id}` }, select: '*', limit: 1 })),

    nameOf: async (userId) => String(await db.rpc('project_person_name', { p_user_id: userId }) || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    share: (row) => db.insert('space_shares', row, { returning: 'code' }),
    setSharedFiles: (code, files) => db.update('space_shares', { code: `eq.${code}` }, { files }, { returning: 'code' }),
    shared: async (code) => first(await db.select('space_shares', { filters: { code: `eq.${code}` }, select: SHARED, limit: 1 })),
    sharesOf: (userId, spaceId) => list('space_shares', { filters: { user_id: `eq.${userId}`, space_id: `eq.${spaceId}` }, select: 'code,share_id,with_private,created_at', order: 'created_at.desc', limit: 50 }),
    unshare: (userId, code) => db.remove('space_shares', { user_id: `eq.${userId}`, code: `eq.${code}` })
  };
}
