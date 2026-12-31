// The table of the scheduled tasks (supabase/migrations/20261226100000_scheduled_tasks.sql). Everything is by the person's id: nobody reaches the task of somebody else. The keys of a task are sealed for
// that person and that task (key-vault.js), so an envelope moved to another row cannot be opened, and they are opened here only to start a run.

export const MAX_TASKS = 200;
const TABLE = 'scheduled_tasks';
const SHARES = 'scheduled_task_shares';
// (Without the template and the envelope: what a list needs.)
const LISTED = 'id,user_id,conversation_id,run_conversation_id,new_chat,title,emoji,prompt,status,schedule,time_zone,next_run_at,last_run_at,last_status,last_error,failures,run_id,origin_id,created_at,updated_at,model:template->model,effort:template->request->>reasoningEffort,language:template->request->>language,web:template->tools->>webSearch,advanced:template->tools->>advanced';

export const aad = (userId, id) => ({ userId, messageId: `schedule:${id}` });

export function createScheduleStore({ db, vault }) {
  const mine = (userId, id) => ({ user_id: `eq.${userId}`, id: `eq.${id}` });
  const first = (rows) => (Array.isArray(rows) ? rows[0] || null : null);
  return {
    list: async (userId) => (await db.select(TABLE, { filters: { user_id: `eq.${userId}` }, select: LISTED, order: 'created_at.desc', limit: MAX_TASKS })) || [],
    /** One task of the person as the list gives it, or null. */
    get: async (userId, id) => first(await db.select(TABLE, { filters: mine(userId, id), select: LISTED, limit: 1 })),
    /** One task with all it needs to run. */
    whole: async (userId, id) => first(await db.select(TABLE, { filters: mine(userId, id), select: '*', limit: 1 })),
    /** The sealed form of the keys, as columns of the row. */
    seal(userId, id, secrets) {
      const { envelope, keyVersion } = vault.seal(secrets, aad(userId, id));
      return { key_envelope: envelope, key_version: keyVersion };
    },
    /** The keys of a task (throws when there are none, or they cannot be opened). */
    open: (row) => vault.open(row.key_envelope, row.key_version, aad(row.user_id, row.id)),
    insert: (row) => db.insert(TABLE, row, { returning: 'id' }),
    /** The task of the person that is the one shared as `originId`, or came from it: its id, or ''. */
    async owned(userId, originId) {
      for (const column of ['id', 'origin_id']) {
        const row = first(await db.select(TABLE, { filters: { user_id: `eq.${userId}`, [column]: `eq.${originId}` }, select: 'id', limit: 1 }));
        if (row) return row.id;
      }
      return '';
    },
    update: (userId, id, values) => db.update(TABLE, mine(userId, id), { ...values, updated_at: new Date().toISOString() }),
    remove: (userId, id) => db.remove(TABLE, mine(userId, id)),
    claim: (limit, leaseSeconds) => db.rpc('server_claim_scheduled_tasks', { p_limit: limit, p_lease_seconds: leaseSeconds }),
    chat: (userId, conversationId) => db.rpc('server_schedule_conversation', { p_user_id: userId, p_conversation_id: conversationId, p_max_messages: 12 }),
    hasChat: async (userId, conversationId) => Boolean((await db.rpc('server_schedule_conversation', { p_user_id: userId, p_conversation_id: conversationId, p_max_messages: 1 }))?.exists),
    /** The end of the chat that was opened for a run: whether it stays (it has something in it). One with nothing in it is gone after this. */
    closeChat: async (userId, conversationId) => await db.rpc('server_close_schedule_conversation', { p_user_id: userId, p_conversation_id: conversationId }) === true,
    openChat: ({ userId, id, title, model }) => db.rpc('server_create_schedule_conversation', { p_user_id: userId, p_conversation_id: id, p_title: title, p_model: String(model?.info?.id || model?.id || ''), p_provider: String(model?.provider || '') }),
    /** The name of an account, as the projects show it (public.project_person_name). */
    nameOf: async (userId) => String(await db.rpc('project_person_name', { p_user_id: userId }) || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    share: (row) => db.insert(SHARES, row, { returning: 'code' }),
    /** The last link of a task: { code, title, emoji, prompt, schedule, owner_name }, or null. */
    lastShare: async (userId, taskId) => first(await db.select(SHARES, { filters: { user_id: `eq.${userId}`, task_id: `eq.${taskId}` }, select: 'code,title,emoji,prompt,schedule,owner_name', order: 'created_at.desc', limit: 1 })),
    shared: async (code) => first(await db.select(SHARES, { filters: { code: `eq.${code}` }, select: 'user_id,task_id,origin_id,owner_name,title,emoji,prompt,schedule', limit: 1 })),
    unshare: (userId, code) => db.remove(SHARES, { user_id: `eq.${userId}`, code: `eq.${code}` })
  };
}
