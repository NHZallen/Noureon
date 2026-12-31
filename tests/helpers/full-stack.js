// The whole of Noureon on one computer: the database is a real Postgres in memory with every migration applied (tests/helpers/database), in front of it stands a small stand-in
// for Supabase's REST interface and sign-in service, and the server is the real one (server/main.js in a process of its own). Only the providers of the models are made up.

import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { createDatabase } from './database/supabase-database.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const name = (text) => { if (!/^[a-z_][a-z0-9_]*$/i.test(text)) throw Object.assign(new Error(`bad name ${text}`), { status: 400 }); return `"${text}"`; };
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

/** `a,b:c->d->>e` as SQL. */
const columnsOf = (select) => (select || '*').split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
  if (part === '*') return '*';
  const [, alias, path] = /^(?:([a-z_0-9]+):)?(.+)$/i.exec(part);
  const steps = path.split(/(->>|->)/);
  const sql = steps.slice(1).reduce((made, step, index) => (index % 2 ? `${made}'${step.replace(/'/g, '')}'` : `${made}${step}`), name(steps[0]));
  return alias || steps.length > 1 ? `${sql} as ${name(alias || steps.at(-1))}` : sql;
}).join(', ');

function whereOf(params, values) {
  const one = (column, condition) => {
    let [, not, op, value] = /^(not\.)?([a-z]+)\.([\s\S]*)$/.exec(condition) || [];
    const left = columnsOf(column).replace(/ as .*$/, '');
    const put = (entry) => { values.push(entry); return `$${values.length}`; };
    let sql;
    if (op === 'is') sql = `${left} is ${{ null: 'null', true: 'true', false: 'false' }[value]}`;
    else if (op === 'in') sql = `${left}::text in (${(value.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) || ['']).map((entry) => put(entry.replace(/^"|"$/g, ''))).join(',') || 'null'})`;
    // (As PostgREST does: in `like`, `*` stands for `%`.)
    else sql = `${left} ${{ eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' }[op]} ${put(op === 'like' || op === 'ilike' ? value.replaceAll('*', '%') : value)}`;
    return not ? `not (${sql})` : sql;
  };
  const parts = [];
  for (const [key, value] of params) {
    if (RESERVED.has(key)) continue;
    parts.push(key === 'or' ? `(${value.slice(1, -1).split(/,(?![^(]*\))/).map((entry) => { const at = entry.indexOf('.'); return one(entry.slice(0, at), entry.slice(at + 1)); }).join(' or ')})` : one(key, value));
  }
  return parts.length ? ` where ${parts.join(' and ')}` : '';
}

const orderOf = (order) => (order ? ` order by ${order.split(',').map((entry) => { const [column, ...rest] = entry.split('.'); return `${name(column)}${rest.includes('desc') ? ' desc' : ''}${rest.includes('nullslast') ? ' nulls last' : rest.includes('nullsfirst') ? ' nulls first' : ''}`; }).join(', ')}` : '');

/** Answers a request to /rest/v1/ from the database `db` (PGlite), as the person or the server that asks. */
async function rest(db, { method, path, params, body, prefer, claims, single, range }) {
  const role = claims?.role || 'anon';
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true), set_config('request.jwt.claims', $3, true), set_config('request.headers', '{}', true)", [claims?.sub || '', role, JSON.stringify(claims || {})]);
    if (path.startsWith('rpc/')) {
      const called = path.slice(4);
      const { rows: [made] } = await tx.query("select p.proargnames as names, (select array_agg(format_type(t, null) order by o) from unnest(p.proargtypes) with ordinality as a(t, o)) as types, p.proretset as many, format_type(p.prorettype, null) as gives from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1 order by p.pronargs desc limit 1", [called]);
      if (!made) throw Object.assign(new Error(`Could not find the function public.${called}`), { status: 404, code: 'PGRST202' });
      await tx.exec(`set local role ${role}`);
      const given = Object.entries(body || {}).filter(([key]) => made.names?.includes(key));
      const args = given.map(([key, value], index) => {
        const type = made.types[made.names.indexOf(key)];
        const list = /\[\]$/.test(type);
        return [`${name(key)} => ${list ? `(select case when $${index + 1}::jsonb is null then null else array(select jsonb_array_elements_text($${index + 1}::jsonb))::${type} end)` : `$${index + 1}::${type}`}`, value === null ? null : list || /json/.test(type) ? JSON.stringify(value) : String(value)];
      });
      const call = `public.${name(called)}(${args.map(([sql]) => sql).join(', ')})`;
      const values = args.map(([, value]) => value);
      if (made.gives === 'void') { await tx.query(`select ${call}`, values); return { status: 204 }; }
      const { rows } = await tx.query(made.many ? `select coalesce(json_agg(r), '[]') as v from ${call} r` : `select to_json(${call}) as v`, values);
      return { status: 200, data: rows[0].v };
    }
    const table = `public.${name(path)}`;
    const values = [];
    await tx.exec(`set local role ${role}`);
    const given = prefer.includes('return=representation');
    const cast = `null::${table}`;
    let rows = [];
    if (method === 'GET' || method === 'HEAD') {
      const where = whereOf(params, values);
      const limit = range ? range[1] - range[0] + 1 : params.get('limit');
      const offset = range ? range[0] : params.get('offset');
      const query = `select ${columnsOf(params.get('select'))} from ${table}${where}`;
      const count = prefer.includes('count=exact') ? (await tx.query(`select count(*)::int as n from ${table}${where}`, values)).rows[0].n : null;
      if (method === 'GET') rows = (await tx.query(`select coalesce(json_agg(r), '[]') as v from (${query}${orderOf(params.get('order'))}${limit ? ` limit ${Number(limit)}` : ''}${offset ? ` offset ${Number(offset)}` : ''}) r`, values)).rows[0].v;
      if (single) return rows.length === 1 ? { status: 200, data: rows[0] } : { status: 406, data: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows` } };
      return { status: 200, data: rows, headers: { 'content-range': `0-${Math.max(0, rows.length - 1)}/${count ?? '*'}` } };
    }
    if (method === 'POST') {
      const list = Array.isArray(body) ? body : [body];
      const columns = [...new Set(list.flatMap((row) => Object.keys(row)))].map(name).join(', ');
      const conflict = params.get('on_conflict')?.split(',').map(name).join(', ');
      const merge = prefer.includes('resolution=merge-duplicates') ? ` on conflict (${conflict}) do update set ${columns.split(', ').map((column) => `${column} = excluded.${column}`).join(', ')}` : prefer.includes('resolution=ignore-duplicates') ? ' on conflict do nothing' : '';
      const sql = `insert into ${table} (${columns}) select ${columns} from json_populate_recordset(${cast}, $1::json)${merge}`;
      rows = given ? (await tx.query(`with made as (${sql} returning *) select coalesce(json_agg(r), '[]') as v from (select ${columnsOf(params.get('select'))} from made) r`, [JSON.stringify(list)])).rows[0].v : (await tx.query(sql, [JSON.stringify(list)]), null);
    } else if (method === 'PATCH') {
      values.push(JSON.stringify(body));
      const columns = Object.keys(body).map(name).join(', ');
      const sql = `update ${table} set (${columns}) = (select ${columns} from json_populate_record(${cast}, $1::json))${whereOf(params, values)}`;
      const set = Object.keys(body).length === 1 ? sql.replace(`(${columns}) =`, `${columns} =`) : sql;
      rows = given ? (await tx.query(`with made as (${set} returning *) select coalesce(json_agg(r), '[]') as v from (select ${columnsOf(params.get('select'))} from made) r`, values)).rows[0].v : (await tx.query(set, values), null);
    } else if (method === 'DELETE') {
      const where = whereOf(params, values);
      if (!where) throw Object.assign(new Error('DELETE requires a WHERE clause'), { status: 400, code: '21000' });
      await tx.query(`delete from ${table}${where}`, values);
      rows = null;
    }
    return { status: method === 'POST' ? 201 : rows ? 200 : 204, data: single && rows ? rows[0] : rows };
  });
}

/**
 * The live changes of Supabase, as far as the app listens to them (postgres_changes): a trigger on each table somebody follows writes what was changed in a list, and whoever follows it is told, when the row is theirs.
 */
async function serveLive(server, db) {
  const { WebSocketServer } = await import('ws');
  await db.exec("create schema if not exists live; create table live.changes (n bigserial primary key, relation text, kind text, record jsonb); create function live.note() returns trigger language plpgsql security definer as $$ declare made bigint; begin insert into live.changes (relation, kind, record) values (tg_table_name, tg_op, case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) returning n into made; perform pg_notify('live', made::text); return null; end $$;");
  const watched = new Set();
  const members = new Set();
  const sockets = new WebSocketServer({ server });
  sockets.on('connection', (socket) => {
    socket.on('message', async (raw) => {
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(raw));
      const say = (name, words, at = ref) => socket.send(JSON.stringify([joinRef, at, topic, name, words]));
      if (event === 'phx_join') {
        const follows = (payload?.config?.postgres_changes || []).map((entry, index) => ({ ...entry, id: index + 1 + members.size * 100 }));
        for (const { table } of follows) if (!watched.has(table)) { watched.add(table); await db.exec(`create trigger live_note after insert or update or delete on public.${name(table)} for each row execute function live.note()`); }
        members.add({ socket, topic, joinRef, follows });
        say('phx_reply', { status: 'ok', response: { postgres_changes: follows } });
        say('system', { status: 'ok', channel: topic.replace('realtime:', ''), extension: 'postgres_changes', message: 'Subscribed to PostgreSQL' }, null);
        return;
      }
      if (event === 'phx_leave') for (const member of members) if (member.socket === socket && member.topic === topic) members.delete(member);
      say('phx_reply', { status: 'ok', response: {} });
    });
    socket.on('close', () => { for (const member of members) if (member.socket === socket) members.delete(member); });
  });
  await db.listen('live', async (n) => {
    const { rows: [change] } = await db.query('select relation, kind, record from live.changes where n = $1', [Number(n)]);
    for (const { socket, topic, joinRef, follows } of members) {
      const ids = follows.filter((entry) => entry.table === change.relation && ['*', change.kind].includes(entry.event) && (!entry.filter || `${change.record[entry.filter.split('=eq.')[0]]}` === entry.filter.split('=eq.')[1])).map((entry) => entry.id);
      if (ids.length) socket.send(JSON.stringify([joinRef, null, topic, 'postgres_changes', { ids, data: { schema: 'public', table: change.relation, commit_timestamp: new Date().toISOString(), type: change.kind, columns: Object.keys(change.record).map((column) => ({ name: column, type: 'json' })), record: change.record, old_record: {}, errors: null } }]));
    }
  });
  return () => { for (const socket of sockets.clients) socket.terminate(); sockets.close(); };
}

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/**
 * Starts everything. `reply(body)` gives the words (or the events) a model answers with. `live`: the changes are told to the pages that listen, for a page in a real browser (a development server started with
 * VITE_SUPABASE_URL and VITE_SERVER_API_URL; the second one has to be https). Resolves { supabaseUrl, apiUrl, database, addPerson, restartServer, close, asked (what the models were asked), answer (the model for
 * the page), lines (the log of the server), problems (what the database refused) }.
 */
export async function startFullStack({ appUrl, apiPort = 0, supabasePort = 0, live = false, reply = () => 'Hello.' }) {
  const database = await createDatabase({ strict: true });
  const people = new Map();
  const files = new Map();
  const problems = [];
  const asked = [];
  const claimsOf = (authorization) => { try { return JSON.parse(Buffer.from(String(authorization).split('.')[1], 'base64url').toString()); } catch { return null; } };
  const listen = (handler, at = 0) => new Promise((resolve) => { const server = createServer(handler); server.listen(at, '127.0.0.1', () => resolve(server)); });
  const supabase = await listen(async (request, response) => {
    const send = (status, data, headers = {}) => { response.writeHead(status, { ...CORS, 'content-type': 'application/json', ...headers }); response.end(status === 204 || request.method === 'HEAD' ? undefined : typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data ?? null)); };
    if (request.method === 'OPTIONS') { send(204); return; }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const url = new URL(request.url, 'http://x');
    const claims = claimsOf(request.headers.authorization);
    if (url.pathname.startsWith('/auth/v1/')) {
      const person = people.get(claims?.sub);
      if (url.pathname === '/auth/v1/user') { send(person ? 200 : 401, person || { message: 'no session' }); return; }
      if (url.pathname === '/auth/v1/token') { const found = [...people.values()].find((entry) => entry.refresh === JSON.parse(raw.toString() || '{}').refresh_token); send(found ? 200 : 400, found ? sessionOf(found) : { message: 'no session' }); return; }
      send(url.pathname.includes('jwks') ? 200 : 200, { keys: [] });
      return;
    }
    if (url.pathname.startsWith('/storage/v1/')) {
      const key = url.pathname.replace(/^\/storage\/v1\/object\/(?:authenticated\/|public\/|info\/)?/, '');
      const given = () => JSON.parse(raw.toString() || '{}');
      if (url.pathname.includes('/object/info/')) { const file = files.get(key); send(file ? 200 : 404, file ? { size: file.bytes.length, content_type: file.type } : { message: 'not found' }); return; }
      if (url.pathname.endsWith('/object/copy')) { const { bucketId, sourceKey, destinationBucket = bucketId, destinationKey } = given(); const file = files.get(`${bucketId}/${sourceKey}`); if (file) files.set(`${destinationBucket}/${destinationKey}`, file); send(file ? 200 : 404, { Key: destinationKey }); return; }
      if (url.pathname.includes('/object/list/')) { const folder = `${url.pathname.split('/list/')[1]}/${given().prefix}/`; send(200, [...files.keys()].filter((name) => name.startsWith(folder)).map((name) => ({ name: name.slice(folder.length) }))); return; }
      if (request.method === 'DELETE') { for (const name of given().prefixes || []) files.delete(`${key}/${name}`); send(200, []); return; }
      if (request.method === 'GET') { const file = files.get(key); send(file ? 200 : 404, file?.bytes || { message: 'not found' }, file ? { 'content-type': file.type } : {}); return; }
      if (['POST', 'PUT'].includes(request.method) && !url.pathname.includes('/list')) { files.set(key, { bytes: raw, type: request.headers['content-type'] || 'application/octet-stream' }); send(200, { Key: key, Id: randomUUID() }); return; }
      send(200, []);
      return;
    }
    try {
      const range = /^(\d+)-(\d+)$/.exec(request.headers.range || '');
      const answer = await rest(database.db, {
        method: request.method, path: decodeURIComponent(url.pathname.replace('/rest/v1/', '')), params: url.searchParams, body: raw.length ? JSON.parse(raw.toString()) : null, prefer: String(request.headers.prefer || ''), claims,
        single: String(request.headers.accept || '').includes('vnd.pgrst.object'), range: range && [Number(range[1]), Number(range[2])]
      });
      send(answer.status, JSON.stringify(answer.data ?? null), answer.headers);
    } catch (error) {
      problems.push(`${request.method} ${url.pathname}: ${error.message}`);
      send(error.status || (error.code === '42501' ? 403 : error.code === '23505' ? 409 : 400), { code: error.code || '', message: error.message, details: error.detail || null, hint: null });
    }
  }, supabasePort);
  const endLive = live ? await serveLive(supabase, database.db) : () => {};
  const supabaseUrl = `http://127.0.0.1:${supabase.address().port}`;
  const sessionOf = (person) => ({ access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: person.id, role: 'authenticated', email: person.email, aal: 'aal1', session_id: person.session, exp: Math.floor(Date.now() / 1000) + 3000 })}.x`, refresh_token: person.refresh, token_type: 'bearer', expires_in: 3000, expires_at: Math.floor(Date.now() / 1000) + 3000, user: person });

  // The provider of the models, for the server (its process is told to ask here: `fakeProvider` below) and for the page (`answer`).
  const provider = await listen(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const { url, body } = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    const made = await answer(url, body);
    response.writeHead(made.status, { 'content-type': made.type });
    // (`every`: a model that takes its time, one event after the other.)
    if (made.every) for (const event of made.body.split(/(?<=\n\n)/)) { response.write(event); await new Promise((resolve) => setTimeout(resolve, made.every)); }
    response.end(made.every ? '' : made.body);
  });
  async function answer(url, body) {
    if (!/chat\/completions/.test(url || '')) return { status: 503, type: 'application/json', body: '{"error":"not here"}' };
    const parsed = JSON.parse(body || '{}');
    asked.push(parsed);
    const said = await reply(parsed);
    if (said?.status) return { status: said.status, type: 'application/json', body: JSON.stringify(said.body || {}) };
    const events = typeof said === 'string' ? [{ choices: [{ delta: { content: said } }] }] : said;
    if (parsed.stream === false) return { status: 200, type: 'application/json', body: JSON.stringify({ choices: [{ message: { content: events.map((event) => event.choices?.[0]?.delta?.content || '').join('') } }] }) };
    return { status: 200, type: 'text/event-stream', every: said.every || 0, body: `${[...events, { choices: [{ delta: {}, finish_reason: events.some((event) => event.choices?.[0]?.delta?.tool_calls) ? 'tool_calls' : 'stop' }] }].map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')}data: [DONE]\n\n` };
  }

  const lines = [];
  const serverPort = apiPort || 20_000 + Math.floor(Math.random() * 20_000);
  // What the operator changed in the environment since (restartServer).
  let settings = {};
  const start = () => {
    const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(`const real = globalThis.fetch; globalThis.fetch = async (input, init = {}) => { const url = String(input?.url || input); if (url.startsWith('https://stack.supabase.test')) return real(url.replace('https://stack.supabase.test', '${supabaseUrl}'), init); return real('http://127.0.0.1:${provider.address().port}/', { method: 'POST', body: JSON.stringify({ url, body: typeof init.body === 'string' ? init.body : '' }), signal: init.signal }); };`)}`, 'server/main.js'], {
      cwd: new URL('../../', import.meta.url).pathname,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(serverPort), SUPABASE_URL: 'https://stack.supabase.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_KEY: `x.${b64({ role: 'service_role' })}.x`, KEY_ENCRYPTION_KEY: encryptionKey, ALLOWED_ORIGINS: appUrl, ...settings }
    });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => lines.push(...String(data).split('\n').filter(Boolean)));
    return child;
  };
  const encryptionKey = randomBytes(32).toString('base64');
  let child = start();
  const apiUrl = `http://127.0.0.1:${serverPort}`;
  const isUp = async () => { for (let tries = 0; tries < 100; tries += 1) { if (await fetch(`${apiUrl}/healthz`).then((response) => response.ok, () => false)) return; await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error(`The server did not start:\n${lines.slice(-10).join('\n')}`); };
  await isUp();
  return {
    supabaseUrl, apiUrl, database, files, problems, lines, asked, answer, encryptionKey,
    /** A person with an account: { id, email, session } (`session` as the browser keeps it). */
    async addPerson({ email = `p${people.size + 1}@example.test`, fullName = '' } = {}) {
      const id = await database.createUser(email);
      if (fullName) await database.db.query("update auth.users set raw_user_meta_data = jsonb_build_object('full_name', $2::text) where id = $1", [id, fullName]);
      const person = { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: fullName ? { full_name: fullName } : {}, created_at: '2026-01-01T00:00:00Z', refresh: `r-${id}`, session: randomUUID() };
      people.set(id, person);
      return { id, email, session: sessionOf(person) };
    },
    /** The server ends as at a new version, and another takes its place. `changed`: settings of its environment that are other from now on. */
    async restartServer(changed = {}) { settings = { ...settings, ...changed }; const gone = new Promise((resolve) => child.once('exit', resolve)); child.kill('SIGTERM'); await gone; child = start(); await isUp(); },
    async close() { child.kill('SIGKILL'); endLive(); supabase.closeAllConnections(); provider.closeAllConnections(); supabase.close(); provider.close(); await database.close(); }
  };
}
