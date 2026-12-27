// What a space may read and do of what the person has in Noureon besides their chats and files (abilities.js has those): who they are, their settings, Nouras, skills, shared links, other spaces, every answer that was
// made for them, a whole project, and the notes and tasks, which it may change too (docs/superpowers/specs/2026-12-27-spaces-design.md, §12). Keys, passwords, logins and codes are in none of it.

import { randomUUID } from 'node:crypto';

import { addByUser } from '../../src/app/runtime/memory-notes/manage.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH = /^[0-9a-f]{64}$/;
const SOURCE_CHARS = 100_000;
// The settings a space is told: named one by one, so that nothing else ever goes out with them.
const SETTINGS = ['uiLanguage', 'aiDefaultLanguage', 'colorScheme', 'uiTheme', 'reduceMotion', 'defaultModel', 'lastUsedModel', 'recentModelIds', 'replyRunLocation', 'replyInputMode', 'searchProvider', 'enableAutoWebSearch', 'openaiWebSearch',
  'tavilySearchDepth', 'historyRecallEnabled', 'enableAutoMemory', 'visualReplies', 'autoNaming', 'replySuggestionEnabled', 'visionCheckEnabled', 'sandboxNetwork', 'decisionModel', 'cliEnabledIds', 'cliModelUseIds', 'skillEnabledIds', 'skillModelUseIds',
  'keyboardShortcuts', 'councilGroups', 'isLearningMode', 'enableUpdateNotifications', 'lastSeenVersion'];

const refuse = (message) => { throw new Error(message); };
const words = (value, most) => String(value ?? '').slice(0, most);
const count = (value, fallback, most) => Math.min(most, Math.max(1, Math.round(Number(value)) || fallback));
const timeOf = (value) => { const at = value === undefined || value === null || value === '' ? NaN : new Date(value).getTime(); return Number.isFinite(at) ? new Date(at).toISOString() : null; };

/** `uses(space, name)` refuses what a space did not name. Returns the calls by their names, as abilities.js has them. */
export function createOwnThings({ db, store, memory = null, schedules = null, uses, now = Date.now }) {
  const own = (table, space, options) => db.select(table, { ...options, filters: { user_id: `eq.${space.user_id}`, ...options?.filters } });
  const projectOf = async (space, id) => (UUID.test(String(id)) ? (await db.rpc('server_space_folders', { p_user_id: space.user_id, p_project_id: id }))?.[0] : null) || refuse('There is no such project.');
  const chatOf = (chat) => ({
    id: chat.id, title: chat.title, project: chat.project, projectId: chat.project_id || null, messages: Number(chat.messages) || 0, provider: chat.provider, model: chat.model, pinned: chat.pinned === true, archived: chat.archived === true,
    createdAt: chat.created_at, at: chat.updated_at
  });
  const chatsOf = async (space, limit, projectId = null) => ((await db.rpc('server_space_chats', { p_user_id: space.user_id, p_limit: limit, p_project_id: projectId })) || []).map(chatOf);
  const taskOf = ({ id, title, emoji, prompt, status, schedule, timeZone, conversationId, nextRunAt, lastRunAt, lastStatus, lastError, model }) => ({ id, title, emoji, prompt, status, schedule, timeZone, chatId: conversationId, nextRunAt, lastRunAt, lastStatus, lastError, model: model?.name || model?.id || '' });
  const withTasks = (space) => { uses(space, 'tasks'); return schedules || refuse('The scheduled tasks cannot be reached.'); };
  const withNotes = (space) => { uses(space, 'memory'); return memory || refuse('The notes cannot be reached.'); };
  const noteOf = (note) => ({ id: note.id, text: note.text, kind: note.kind, at: note.updatedAt });

  /** The originals of the sources of the projects, as files: { path, name, mime, size, at, source: 'project', chat (the name of the project) }. */
  async function projectFiles(userId) {
    const rows = (await db.rpc('server_space_folders', { p_user_id: userId })) || [];
    return rows.flatMap((row) => (Array.isArray(row.sources) ? row.sources : []).filter((source) => HASH.test(String(source?.file?.hash || ''))).map((source) => ({
      path: `${userId}/${source.file.hash}`, name: source.file.name || source.title || '', mime: source.file.mimeType || source.mime || '', size: Number(source.file.size) || Number(source.size) || 0, at: source.addedAt || '', source: 'project', chat: row.name || '',
      note: words(source.transcript?.text || source.text, 600)
    })));
  }

  const calls = {
    account: async ({ space }) => { uses(space, 'account'); return (await db.rpc('server_space_account', { p_user_id: space.user_id })) || refuse('The account cannot be read now.'); },
    settings: async ({ space }) => { uses(space, 'account'); return (await db.rpc('server_space_settings', { p_user_id: space.user_id, p_names: SETTINGS })) || {}; },
    nouras: async ({ space }) => { uses(space, 'account'); return ((await db.rpc('server_space_nouras', { p_user_id: space.user_id })) || []).map(({ updated_at: at, ...one }) => ({ ...one, at })); },
    skills: async ({ space }) => {
      uses(space, 'account');
      return ((await own('user_skills', space, { select: 'name,description,body,file_count,created_at,updated_at', order: 'updated_at.desc', limit: 200 })) || []).map((one) => ({ name: one.name, description: one.description || '', text: words(one.body, 40_000), files: Number(one.file_count) || 0, at: one.updated_at }));
    },
    shares: async ({ space }) => {
      uses(space, 'account');
      const [chats, tasks, spaces] = await Promise.all([
        db.select('conversation_shares', { filters: { owner_id: `eq.${space.user_id}`, status: 'eq.active' }, select: 'code,title,mode,created_at', order: 'created_at.desc', limit: 200 }),
        own('scheduled_task_shares', space, { select: 'code,title,created_at', order: 'created_at.desc', limit: 200 }),
        own('space_shares', space, { select: 'code,name,created_at', order: 'created_at.desc', limit: 200 })
      ]);
      return [...(chats || []).map((one) => ({ kind: 'chat', title: one.title || '', path: `/s/${one.code}`, mode: one.mode, at: one.created_at })), ...(tasks || []).map((one) => ({ kind: 'task', title: one.title || '', path: `/schedules/${one.code}`, at: one.created_at })),
        ...(spaces || []).map((one) => ({ kind: 'space', title: one.name || '', path: `/spaces/${one.code}`, at: one.created_at }))].sort((left, right) => String(right.at).localeCompare(String(left.at)));
    },
    // The other spaces of the person, so that one can show or go on with what another keeps.
    'spaces.list': async ({ space }) => { uses(space, 'account'); return (await store.list(space.user_id)).map((one) => ({ id: one.id, name: one.name, icon: one.icon || '', pinned: one.pinned === true, at: one.updated_at, self: one.id === space.id })); },
    'spaces.data': async ({ space, args }) => { uses(space, 'account'); const other = UUID.test(String(args.id)) ? await store.get(space.user_id, args.id) : null; return other ? store.data(other.id) : refuse('There is no such space.'); },
    answers: async ({ space, args }) => {
      uses(space, 'account');
      return ((await db.rpc('server_space_answers', { p_user_id: space.user_id, p_since: timeOf(args.since), p_limit: count(args.limit, 500, 5000) })) || [])
        .map((one) => ({ at: one.at, chatId: one.conversation_id, chat: one.chat, provider: one.provider, model: one.model, status: one.status, seconds: one.seconds === null ? null : Number(one.seconds), toolCalls: Number(one.tool_calls) || 0 }));
    },
    'chats.list': async ({ space, args }) => { uses(space, 'chats'); return chatsOf(space, count(args.limit, 100, 2000), UUID.test(String(args.project)) ? args.project : null); },
    'projects.read': async ({ space, args }) => {
      uses(space, 'projects');
      const row = await projectOf(space, args.id);
      return {
        id: row.id, name: row.name, instructions: row.instructions || '', pinned: row.pinned === true, shared: row.shared === true, at: row.updated_at, chats: await chatsOf(space, 500, row.id),
        sources: (Array.isArray(row.sources) ? row.sources : []).map((source) => ({
          id: source.id, kind: source.kind, title: source.title || source.file?.name || '', type: source.file?.mimeType || source.mime || '', size: Number(source.size) || 0, url: source.url || '', at: source.addedAt || '',
          fileId: HASH.test(String(source.file?.hash || '')) ? source.file.hash : '', text: words(source.text || source.transcript?.text, SOURCE_CHARS)
        }))
      };
    },
    memory: async ({ space }) => (await withNotes(space).load(space.user_id)).notes.filter((note) => note.text).slice(0, 500).map(noteOf),
    'memory.add': async ({ space, args }) => {
      const notes = withNotes(space);
      const before = await notes.load(space.user_id);
      const result = addByUser(before.notes, { text: words(args.text, 2000), createId: randomUUID, now: () => new Date(now()).toISOString() });
      if (!result.ok) return result.code === 'duplicate' ? noteOf(result.note) : refuse({ empty: 'A note has words.', full: 'There is no room for another note.' }[result.code] || 'The note could not be kept.');
      await notes.saveWrite(space.user_id, { before, result });
      return noteOf(result.note);
    },
    tasks: async ({ space }) => (await withTasks(space).list(space.user_id)).map(taskOf),
    'tasks.run': async ({ space, args }) => taskOf(await withTasks(space).runNow(space.user_id, String(args.id || ''))),
    'tasks.pause': async ({ space, args }) => taskOf(await withTasks(space).pause(space.user_id, String(args.id || '')))
  };
  return { calls, projectFiles };
}
