// The page's side of the spaces (docs/superpowers/specs/2026-12-27-spaces-design.md): every question goes to the server, which keeps them. The functions that change something resolve { ok: true, … } or
// { ok: false, reason } and never throw; the reasons are the names of the words the person is told (ui/spaces/space-texts.js). `serve` answers what the page of a space asks for, and throws with the words its page is told.

import { USAGE_NAMES, USAGE_PROVIDERS } from '../../../shared/spaces/usage-keys.js';
import { serverRequest } from '../cli/cli-server-bridge.js';

const REASONS = { not_found: 'gone', busy: 'busy', too_many: 'tooMany', owned: 'owned', quota: 'shareFull' };
const LIST_KEY = 'noureon-spaces';
const CALL_MS = 100_000;
const HASH = /^[0-9a-f]{64}$/;
// What a call needs a key for: the others are sent without any.
const NEEDS_KEYS = { ask: ['model', 'search'], 'files.find': ['model'], search: ['search'], usage: ['usage'] };
const AT_ONCE = 8;

const base64Of = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let words = '';
  for (let at = 0; at < bytes.length; at += 0x8000) words += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(words);
};

/** `getKey(provider)`, `getConfig()`: the keys and the settings of the person; `userId()`: whose list is kept in `storage` (so that the side bar has it at once the next time). */
export function createSpaceClient({ request = serverRequest, getKey = () => '', getConfig = () => ({}), userId = () => '', storage = null } = {}) {
  let known = null;
  const opened = new Map();
  const ears = new Set();
  const told = () => { for (const ear of ears) ear(known); };
  const keep = () => { try { const id = userId(); if (id && known) storage?.setItem(LIST_KEY, JSON.stringify({ id, spaces: known })); } catch { /* asked again the next time */ } };
  const setKnown = (list) => { known = list; keep(); told(); };
  const failure = (result) => {
    if (result?.status === 401) return { ok: false, reason: 'needAccount' };
    if (!result || result.status === 0) return { ok: false, reason: 'offline' };
    return { ok: false, reason: result.status === 404 ? 'gone' : REASONS[result.data?.error?.reason] || 'failed' };
  };
  const ask = async (method, path, body, options = {}) => {
    try { return await request(method, path, { ...(body === undefined ? {} : { body: JSON.stringify(body) }), timeoutMs: 30_000, ...options }); } catch { return null; }
  };
  const put = (space) => {
    const kept = opened.get(space.id);
    if (kept) kept.space = space;
    setKnown((known || []).some((one) => one.id === space.id) ? known.map((one) => (one.id === space.id ? space : one)) : [space, ...(known || [])]);
    return space;
  };
  const spaceOf = (result) => (result?.ok && result.data?.space ? { ok: true, space: put(result.data.space) } : failure(result));

  /** The keys for what a space needs one for: { providerKey, searchKey, searchKeyAlt, usageKeys }. `provider`: of the model that answers for the space. */
  const keysFor = (wanted, provider = '') => {
    const search = wanted.includes('search') ? [getConfig()?.searchProvider === 'tinyfish' ? 'tinyfish' : 'tavily', getConfig()?.searchProvider === 'tinyfish' ? 'tavily' : 'tinyfish'] : [];
    const [first, second] = search.map((name) => getKey(name));
    return {
      ...(wanted.includes('model') && provider && getKey(provider) ? { providerKey: getKey(provider) } : {}),
      ...(first ? { searchKey: first } : {}),
      ...(second ? { searchKeyAlt: second } : {}),
      ...(wanted.includes('usage') ? { usageKeys: Object.fromEntries(USAGE_NAMES.map((name) => [name, getKey(USAGE_PROVIDERS[name])]).filter(([, key]) => key)) } : {})
    };
  };

  // A few at a time: a gallery asks for all its pictures at once.
  const line = [];
  let going = 0;
  const inTurn = (work) => new Promise((resolve, reject) => {
    const run = () => { going += 1; work().then(resolve, reject).finally(() => { going -= 1; line.shift()?.(); }); };
    if (going < AT_ONCE) run(); else line.push(run);
  });
  const value = (result) => {
    if (result?.ok) return result.data?.value;
    throw new Error(result?.data?.error?.message || (result?.status === 401 ? 'The person is not signed in.' : 'The server cannot be reached.'));
  };
  const bytes = async (path) => {
    const result = await inTurn(() => ask('GET', path, undefined, { bytes: true, timeoutMs: CALL_MS }));
    if (!result?.ok) return value(result);
    return { type: result.type, bytes: result.data };
  };

  // What is remembered is sent one after the other for each key; of several changes that wait only the last is sent (a slider writes on every move).
  const sending = new Map();
  const save = (id, key, change) => {
    const name = `${id}\n${key}`;
    const at = sending.get(name);
    if (at) { at.next = change; return at.after ||= at.now.catch(() => {}).then(() => { const { next } = at; sending.delete(name); return save(id, key, next); }); }
    const entry = { now: null, next: null, after: null };
    entry.now = ask('POST', `/v1/spaces/${id}/call`, change).then(value).finally(() => { if (!entry.after) sending.delete(name); });
    sending.set(name, entry);
    return entry.now;
  };

  return {
    get known() { return known; },
    /** `ear(list)` is told whenever the spaces of the person are other than they were. Returns what ends it. */
    onChange(ear) { ears.add(ear); return () => ears.delete(ear); },
    /** The list as it was at the last visit of this person; everything of somebody else is let go of. */
    recall() {
      try {
        const kept = JSON.parse(storage?.getItem(LIST_KEY) || 'null');
        if (kept && kept.id === userId() && Array.isArray(kept.spaces)) { if (!known) { known = kept.spaces; told(); } } else if (kept) storage.removeItem(LIST_KEY);
      } catch { /* asked for in a moment */ }
    },
    forget() { known = null; opened.clear(); try { storage?.removeItem(LIST_KEY); } catch { /* nothing is kept */ } told(); },
    async list() {
      const result = await ask('GET', '/v1/spaces');
      if (!result?.ok || !Array.isArray(result.data?.spaces)) return failure(result);
      const fresh = result.data.spaces;
      if (JSON.stringify(fresh) !== JSON.stringify(known)) setKnown(fresh);
      for (const one of fresh) { const kept = opened.get(one.id); if (kept && kept.space.updatedAt !== one.updatedAt) opened.delete(one.id); }
      return { ok: true, spaces: known };
    },
    /** The spaces that replies are making now, also replies this page does not follow: the list, or null when it cannot be had. */
    async making() {
      const result = await ask('GET', '/v1/spaces/making', undefined, { timeoutMs: 8000 });
      return result?.ok && Array.isArray(result.data?.making) ? result.data.making : null;
    },
    /** A space with all it needs to be shown: { ok, opened: { space, source, language, timeZone, data } }. As it was last seen when it was (then `kept`), unless `fresh`. */
    async open(id, { fresh = false } = {}) {
      const kept = opened.get(id);
      if (kept && !fresh) return { ok: true, opened: kept, kept: true };
      const result = await ask('GET', `/v1/spaces/${id}`);
      if (!result?.ok) return failure(result);
      opened.set(id, result.data);
      put(result.data.space);
      return { ok: true, opened: result.data };
    },
    /** What it remembers now, and how its background program goes. `changed`: whether it is other than what this page had. */
    async refresh(id) {
      const result = await ask('GET', `/v1/spaces/${id}/data`);
      if (!result?.ok) return failure(result);
      const kept = opened.get(id);
      const changed = Boolean(kept) && JSON.stringify(kept.data) !== JSON.stringify(result.data.data);
      const other = Boolean(kept) && kept.space.updatedAt !== result.data.space.updatedAt;
      if (kept && !other) kept.data = result.data.data;
      put(result.data.space);
      return { ok: true, data: result.data.data, space: result.data.space, changed, other };
    },
    /** Changes the name, the icon or whether it is pinned: shown at once, and taken back when the server does not agree. */
    async set(id, change) {
      const before = known?.find((one) => one.id === id);
      if (before) setKnown(known.map((one) => (one === before ? { ...one, ...change } : one)));
      const result = spaceOf(await ask('PUT', `/v1/spaces/${id}`, change));
      if (!result.ok && before) setKnown(known.map((one) => (one.id === id ? { ...one, ...Object.fromEntries(Object.keys(change).map((name) => [name, before[name]])) } : one)));
      return result;
    },
    async remove(id) {
      const at = (known || []).findIndex((one) => one.id === id);
      const before = known?.[at];
      if (before) setKnown(known.filter((one) => one !== before));
      const result = await ask('DELETE', `/v1/spaces/${id}`);
      if (result?.ok || result?.status === 404) { opened.delete(id); return { ok: true }; }
      if (before) { const list = [...known]; list.splice(at, 0, before); setKnown(list); }
      return failure(result);
    },
    async grant(id) { return spaceOf(await ask('POST', `/v1/spaces/${id}/grant`)); },
    /** Gives the background program of a space the keys of the person that it uses. `only`: one was taken away here, so the server lets go of the ones it had. */
    async giveKeys(space, { only = false } = {}) {
      const secrets = keysFor((space.uses || []).filter((name) => ['model', 'search', 'usage'].includes(name)), space.provider);
      const has = Object.keys(secrets).some((name) => name !== 'usageKeys' || Object.keys(secrets.usageKeys).length);
      return has || only ? spaceOf(await ask('POST', `/v1/spaces/${space.id}/keys`, { secrets, ...(only ? { only } : {}) })) : { ok: false, reason: 'noKey' };
    },
    async tell(id, data) { return (await ask('POST', `/v1/spaces/${id}/tell`, { data }))?.ok === true; },
    async about(id) { const result = await ask('GET', `/v1/spaces/${id}/share`); return result?.ok ? { ok: true, about: result.data } : failure(result); },
    async share(id, withPrivate) { const result = await ask('POST', `/v1/spaces/${id}/share`, { withPrivate }, { timeoutMs: 180_000 }); return result?.ok && result.data?.code ? { ok: true, ...result.data } : failure(result); },
    async unshare(code) { const result = await ask('DELETE', `/v1/shared-spaces/${code}`); return result?.ok ? { ok: true } : failure(result); },
    async add(code, body) { return spaceOf(await ask('POST', `/v1/shared-spaces/${code}/add`, body, { timeoutMs: 180_000 })); },
    /** What the reply that made it is told of how it went (server/spaces/tool.js). */
    report: (runId, checkId, report) => ask('POST', `/v1/runs/${runId}/space`, { checkId, report }, { timeoutMs: 20_000 }),

    /** What the page of a space asks for. `provider`: of the model that answers for it. */
    async serve(id, name, args, { provider = '', signal } = {}) {
      const kept = opened.get(id);
      const call = (sent = args) => ({ name, args: sent });
      if (name === 'save' || name === 'remove') {
        if (kept) { if (name === 'save') kept.data[args.key] = args.value; else delete kept.data[args.key]; }
        return save(id, args.key, call());
      }
      if (name === 'append') {
        if (kept) kept.data[args.key] = [...(Array.isArray(kept.data[args.key]) ? kept.data[args.key] : []), ...(args.items || [])].slice(-(args.max || 2000));
        return value(await ask('POST', `/v1/spaces/${id}/call`, call()));
      }
      // (A file is asked for by its own address: the browser keeps it, so a gallery that is opened again is there at once.)
      if ((name === 'files.picture' || name === 'files.open') && HASH.test(String(args.id))) return bytes(`/v1/spaces/${id}/files/${args.id}${name === 'files.picture' ? `?side=${Math.min(2000, Math.max(40, Number(args.side) || 480))}` : ''}`);
      if (name === 'files.add' && args.bytes) { const { bytes: held, ...rest } = args; return value(await ask('POST', `/v1/spaces/${id}/call`, call({ ...rest, base64: base64Of(held) }), { timeoutMs: CALL_MS })); }
      const wanted = NEEDS_KEYS[name];
      return value(await inTurn(() => ask('POST', `/v1/spaces/${id}/call`, { ...call(), ...(wanted ? { secrets: keysFor(wanted, provider) } : {}) }, { timeoutMs: CALL_MS, signal })));
    }
  };
}
