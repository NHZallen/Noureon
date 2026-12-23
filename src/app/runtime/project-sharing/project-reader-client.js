// What the page asks of the server to read a shared project (server/project-reader.js). A reader is made for one project: `load()` reads all of it, `refresh()` reads only what changed since (the
// conversations whose words changed come again with all their messages), and `conversation(id)` reads one conversation as it is now (a branch is made from that, never from what was drawn
// a while ago). Every call resolves { ok: true, project, changed } or { ok: false, code: 'gone' | 'sign_in' | 'generic' }; `project` is { role, sharedAt, project, owner, conversations }.

import { serverRequest } from '../cli/cli-server-bridge.js';

const MAX_PAGES = 200;

export function createSharedProjectReader({ projectId, request = serverRequest }) {
  const byId = new Map();
  let head = null;
  let next = null;

  // A place in the list is the time of the last conversation and its id (several may have changed in the same moment); an older server gives the time alone.
  async function pages({ from = null, conversationId = null } = {}) {
    let cursor = from;
    let first = null;
    const got = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      let result;
      try { result = await request('POST', `/v1/projects/${projectId}/read`, { body: JSON.stringify({ ...(cursor ? { since: cursor.since, ...(cursor.afterId ? { afterId: cursor.afterId } : {}) } : {}), ...(conversationId ? { conversationId } : {}) }) }); } catch { return { ok: false, code: 'generic' }; }
      if (!result?.ok) return { ok: false, code: result?.status === 401 ? 'sign_in' : result?.status === 404 ? 'gone' : 'generic' };
      const data = result.data || {};
      first = first || data;
      got.push(...(data.conversations || []));
      const last = data.next ? { since: data.next, afterId: data.nextAfter || '' } : null;
      const stuck = last && last.since === cursor?.since && last.afterId === (cursor.afterId || '');
      cursor = last || cursor;
      if (!data.hasMore || !last || stuck) break;
    }
    return first ? { ok: true, first, got, cursor } : { ok: false, code: 'generic' };
  }

  const snapshot = () => ({ role: head.role, sharedAt: head.sharedAt, project: head.project, owner: head.owner, conversations: [...byId.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });

  let removed = [];
  function merge(result) {
    removed = [];
    let changed = !head || JSON.stringify(head.project) !== JSON.stringify(result.first.project) || head.role !== result.first.role;
    head = { role: result.first.role, sharedAt: result.first.sharedAt, project: result.first.project, owner: result.first.owner };
    for (const chat of result.got) {
      if (chat.deleted) { if (byId.delete(chat.id)) { changed = true; removed.push(chat.id); } } else { byId.set(chat.id, chat); changed = true; }
    }
    if (result.cursor) next = result.cursor;
    return changed;
  }

  return {
    async load() {
      const result = await pages();
      if (!result.ok) return result;
      byId.clear();
      head = null;
      merge(result);
      return { ok: true, project: snapshot(), changed: true };
    },
    async refresh() {
      if (!head) return this.load();
      const result = await pages({ from: next });
      if (!result.ok) return result;
      const changed = merge(result);
      return { ok: true, project: snapshot(), changed, removed };
    },
    /** Only the project (its instructions and sources, no conversation): a conversation id that nothing has is asked for. */
    async info() {
      const result = await pages({ conversationId: '00000000-0000-0000-0000-000000000000' });
      return result.ok ? { ok: true, project: { role: result.first.role, project: result.first.project, owner: result.first.owner } } : result;
    },
    /** A file of the project as base64 ('' when it cannot be read): the server gives it only for a file that the project holds. */
    async asset(path, hash = '') {
      try {
        const result = await request('POST', `/v1/projects/${projectId}/asset`, { body: JSON.stringify(path ? { path } : { hash }) });
        return result?.ok && typeof result.data?.data === 'string' ? result.data.data : '';
      } catch { return ''; }
    },
    /** An editor adds a file: the server keeps it in the owner's space. Resolves { ok: true, data: { hash, mimeType, size, asset } } or { ok: false, code: 'too_big' | 'forbidden' | 'generic' }. */
    async upload(file) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = '';
        for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
        return await this.uploadData({ data: btoa(binary), mimeType: file.type });
      } catch { return { ok: false, code: 'generic' }; }
    },
    /** The same for a file that is already base64 (a source that the page read and kept). */
    async uploadData({ data, mimeType }) {
      try {
        const result = await request('POST', `/v1/projects/${projectId}/upload`, { body: JSON.stringify({ mimeType: mimeType || 'application/octet-stream', data }) });
        if (result?.ok && result.data?.hash) return { ok: true, data: result.data };
        return { ok: false, code: result?.status === 413 ? 'too_big' : result?.status === 404 ? 'forbidden' : 'generic' };
      } catch { return { ok: false, code: 'generic' }; }
    },
    /** The conversation as it is now, put in the reader too ({ ok: true, chat } or { ok: false }). */
    async conversation(id) {
      const result = await pages({ conversationId: id });
      if (!result.ok) return result;
      const chat = result.got.find((entry) => entry.id === id && !entry.deleted) || null;
      if (chat) byId.set(chat.id, chat);
      return chat ? { ok: true, chat } : { ok: false, code: 'gone' };
    }
  };
}

/** All of a project at once (the reader used one time). */
export const readSharedProject = ({ projectId, request = serverRequest }) => createSharedProjectReader({ projectId, request }).load();
