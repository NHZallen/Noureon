// The memory of a person as the server reaches it (docs/superpowers/specs/2026-10-30-memory-redesign-design.md, §5): when the model of a reply asks to remember something
// the page may be closed, so the server writes the note into the same table the page reads (workspace_memory_records), with the service key. What it writes went through the
// check of writes (src/app/runtime/memory-notes/write-check.js) first. The version and the time are the database's; a note that changed under it (the person edited it
// from a page, another reply saved one) is joined with what is there and saved again, as the page does.

import { isActive } from '../src/app/runtime/memory-notes/notes.js';
import { changedNotes, cursorKey, eventKey, expiredEventKeys, keyKind, mergeNotes, noteFromRow, noteKey, normalizeCursor, normalizeSettings, SETTINGS_KEY } from '../src/app/runtime/memory-notes/records.js';

const TABLE = 'workspace_memory_records';
const COLUMNS = 'record_key,payload,version,updated_at,deleted_at';
const ATTEMPTS = 4;
// The database answers at most so many rows at a time.
const PAGE = 1000;

export function createMemoryRecords({ db, now = () => new Date().toISOString() }) {
  const readRows = (userId, { prefix = '' } = {}) => db.select(TABLE, { select: COLUMNS, filters: { user_id: `eq.${userId}`, ...(prefix ? { record_key: `like.${prefix}*` } : {}), deleted_at: 'is.null' }, order: 'record_key', limit: 1000 });
  const readRow = async (userId, key) => (await db.select(TABLE, { select: COLUMNS, filters: { user_id: `eq.${userId}`, record_key: `eq.${key}` }, limit: 1 }))[0] || null;

  /** Every row that matches, however many. */
  async function readAll(userId, filters) {
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
      const page = await db.select(TABLE, { select: COLUMNS, filters: { user_id: `eq.${userId}`, deleted_at: 'is.null', ...filters }, order: 'record_key', limit: PAGE, ...(offset ? { offset } : {}) });
      rows.push(...page);
      if (page.length < PAGE) return rows;
    }
  }

  /** Saves one row with the version that was read; returns { ok: true, version } or { ok: false, row } when it moved on. */
  async function save(userId, key, payload, baseVersion) {
    if (baseVersion == null) {
      try {
        const [row] = await db.insert(TABLE, { user_id: userId, record_key: key, payload }, { returning: COLUMNS });
        return { ok: true, row };
      } catch (error) {
        if (error?.code === '23505') return { ok: false, row: await readRow(userId, key) };
        throw error;
      }
    }
    const rows = await db.update(TABLE, { user_id: `eq.${userId}`, record_key: `eq.${key}`, version: `eq.${baseVersion}` }, { payload }, { returning: COLUMNS });
    return rows.length ? { ok: true, row: rows[0] } : { ok: false, row: await readRow(userId, key) };
  }

  return {
    /** Who a person is in a shared project: { owner_id, role }, or null when they are not in it (the notes of the project are the owner's; server/shared-project-memory.js). */
    projectAccess: async (userId, projectId) => (await db.rpc('server_project_memory_access', { p_user_id: userId, p_project_id: projectId })) || null,
    /**
     * What a reply needs: all the notes (with the version each was read at), the settings, and how far the conversation was read. Only those: the events and the places
     * of other conversations are not read (they come before the notes in the order of the keys, and past a thousand rows the notes were cut off).
     * `allCursors`: how far every conversation was read (the rebuild).
     */
    async load(userId, { conversationId = '', allCursors = false } = {}) {
      const [noteRows, settingsRows, cursorRows] = await Promise.all([
        readAll(userId, { record_key: 'like.note:*' }),
        readAll(userId, { record_key: `eq.${SETTINGS_KEY}` }),
        allCursors ? readAll(userId, { record_key: 'like.cursor:*' }) : conversationId ? readAll(userId, { record_key: `eq.${cursorKey(conversationId)}` }) : []
      ]);
      const rows = [...noteRows, ...settingsRows, ...cursorRows];
      const versions = new Map(rows.map((row) => [row.record_key, row.version]));
      const notes = rows.map((row) => noteFromRow(row, { now })).filter(Boolean);
      const settings = normalizeSettings(rows.find((row) => row.record_key === SETTINGS_KEY)?.payload);
      const cursor = normalizeCursor(rows.find((row) => row.record_key === cursorKey(conversationId))?.payload);
      // How far each conversation was read (the rebuild reads many).
      const cursors = new Map(rows.filter((row) => keyKind(row.record_key) === 'cursor').map((row) => [row.record_key.slice('cursor:'.length), normalizeCursor(row.payload)]));
      return { notes, settings, cursor, cursors, versions };
    },
    /** Saves a change to the settings (the time of the last tidy): joined with what is there, so another setting changed meanwhile is kept. */
    async saveSettings(userId, patch) {
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        const row = await readRow(userId, SETTINGS_KEY);
        const merged = normalizeSettings({ ...(row && !row.deleted_at ? row.payload : {}), ...patch });
        const saved = await save(userId, SETTINGS_KEY, merged, row ? row.version : null);
        if (saved.ok) return merged;
      }
      return null;
    },
    /** Notes how far a conversation was read (the rebuild): merged with what is there. Resolves the cursor, or null when it could not be saved. */
    async setCursor(userId, conversationId, patch) {
      const key = cursorKey(conversationId);
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        const row = await readRow(userId, key);
        const merged = normalizeCursor({ ...(row && !row.deleted_at ? normalizeCursor(row.payload) : {}), ...patch });
        const saved = await save(userId, key, merged, row ? row.version : null);
        if (saved.ok) return merged;
      }
      return null;
    },
    /** Takes away the events older than thirty days (marked, as the page does). Returns how many. */
    async pruneEvents(userId) {
      const rows = await readRows(userId, { prefix: 'event:' });
      const old = expiredEventKeys(rows, now);
      let count = 0;
      for (const key of old) {
        const row = rows.find((entry) => entry.record_key === key);
        const marked = await db.update(TABLE, { user_id: `eq.${userId}`, record_key: `eq.${key}`, version: `eq.${row.version}` }, { deleted_at: new Date().toISOString() }, { returning: COLUMNS });
        count += marked.length;
      }
      return count;
    },
    /**
     * The notes a reply looked up were used: when, and how often (for fading and for the person to see in the list). Joined with what is there if a row moved on meanwhile.
     * Returns how many notes were marked; a note that is gone or no longer active is left alone.
     */
    async markUsed(userId, ids) {
      let count = 0;
      for (const id of [...new Set(ids || [])].slice(0, 20)) {
        for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
          const row = await readRow(userId, noteKey(id));
          const note = row && !row.deleted_at ? noteFromRow(row, { now }) : null;
          if (!note || !isActive(note)) break;
          const saved = await save(userId, noteKey(id), { ...note, lastUsedAt: now(), recallCount: note.recallCount + 1 }, row.version);
          if (saved.ok) { count += 1; break; }
        }
      }
      return count;
    },
    /**
     * Saves what an accepted write brought (see write-check.js `applyWrite`): the notes that are new or changed, the event, and the operation done for the conversation.
     * `before` is what `load` gave (the notes and the versions). Returns the number of rows written.
     */
    async saveWrite(userId, { before, result, conversationId = '' }) {
      const known = new Map(before.notes.map((note) => [note.id, note]));
      const versions = new Map(before.versions);
      const pending = changedNotes(known, result.notes).map((note) => ({ key: noteKey(note.id), payload: note }));
      if (result.event) pending.push({ key: eventKey(result.event.id), payload: result.event });
      for (const event of result.events || []) pending.push({ key: eventKey(event.id), payload: event });
      if (result.opId && conversationId) pending.push({ key: cursorKey(conversationId), payload: { ...before.cursor, appliedOps: [...before.cursor.appliedOps, result.opId].slice(-50) } });
      let written = 0;
      let todo = pending;
      for (let attempt = 0; attempt < ATTEMPTS && todo.length; attempt += 1) {
        const again = [];
        for (const item of todo) {
          const saved = await save(userId, item.key, item.payload, versions.get(item.key) ?? null);
          if (saved.ok) {
            written += 1;
            versions.set(item.key, saved.row.version);
            continue;
          }
          if (saved.row) versions.set(item.key, saved.row.version);
          if (keyKind(item.key) === 'note') {
            const joined = saved.row && !saved.row.deleted_at ? mergeNotes(item.payload, noteFromRow(saved.row, { now })) : item.payload;
            if (joined) again.push({ key: item.key, payload: joined });
          } else if (!saved.row || saved.row.deleted_at) again.push(item);
        }
        todo = again;
      }
      return written;
    }
  };
}
