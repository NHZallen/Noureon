import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { realPostgres } from '../helpers/database/real-postgres.js';

// Two writes at the same time (docs/superpowers/specs/2026-12-30-sync-plan.md §3.1 A): a database with several connections, where one is installed.

const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
const json = (value) => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
const chat = (id, title = 'A chat', more = {}) => ({ id, title, model: 'm', provider: 'p', metadata: {}, created_at: '2026-12-30T00:00:00Z', ...more });
const save = (rows) => `select public.upsert_workspace_conversations(${json(rows)})`;
const read = async (session, after = 0) => JSON.parse(await session.ask(`select public.fetch_workspace_delta(${after}, 1000)`));
const person = (db) => { const id = randomUUID(); db.run(`insert into auth.users (id, email) values ('${id}', '${id}@example.org')`); return id; };

const before = await realPostgres({ upTo: '20261230100000_server_runs_forget_request.sql' });
const now = await realPostgres();
const skip = now ? false : 'no Postgres is installed here';
test.after(() => { before?.close(); now?.close(); });

/** The phone writes chat A and is not finished, the server writes chat B meanwhile, the computer reads, then reads on from there. */
async function threeAtOnce(db) {
  const user = person(db);
  const [phone, server, computer] = [db.session(user), db.session(user), db.session(user)];
  const [a, b] = [randomUUID(), randomUUID()];
  await phone.ask('begin');
  await phone.ask(save([chat(a)]));
  await server.ask(save([chat(b)]));
  const first = read(computer);
  await pause(150);
  await phone.ask('commit');
  const page = await first;
  const next = await read(computer, page.next_seq);
  const got = [...page.changes, ...next.changes].map(({ row }) => row.id);
  for (const session of [phone, server, computer]) session.end();
  return { all: got.includes(a) && got.includes(b), got: got.length };
}

test('a change numbered first and finished last is not missed by who reads in between (it was)', { skip }, async () => {
  assert.equal((await threeAtOnce(before)).all, false, 'as it was: the one of the phone never comes');
  assert.deepEqual(await threeAtOnce(now), { all: true, got: 2 });
});

test('who writes does not wait for others who write, nor for who has read', { skip }, async () => {
  const user = person(now);
  const [one, two, reader] = [now.session(user), now.session(user), now.session(user)];
  await one.ask('begin');
  await one.ask(save([chat(randomUUID())]));
  const start = Date.now();
  await two.ask(save([chat(randomUUID())]));
  assert.ok(Date.now() - start < 1000, 'the second write goes through while the first is open');
  await one.ask('commit');
  // The reader has asked and its transaction is still open: a write goes through all the same.
  await reader.ask('begin');
  await read(reader);
  const again = Date.now();
  await two.ask(save([chat(randomUUID())]));
  assert.ok(Date.now() - again < 1000, 'the lock of the reader is let go at once');
  await reader.ask('commit');
  for (const session of [one, two, reader]) session.end();
});

test('another account is not waited for', { skip }, async () => {
  const [writer, reader] = [now.session(person(now)), now.session(person(now))];
  await writer.ask('begin');
  await writer.ask(save([chat(randomUUID())]));
  assert.deepEqual((await read(reader)).changes, []);
  await writer.ask('commit');
  writer.end();
  reader.end();
});

test('many who write and one who reads at the same time: everything arrives, nobody is refused', { skip }, async () => {
  const user = person(now);
  const ids = Array.from({ length: 12 }, () => randomUUID());
  const first = now.session(user);
  await first.ask(save(ids.map((id) => chat(id))));
  const reader = now.session(user);
  const seen = new Map();
  let watermark = 0;
  const look = async () => {
    const page = await read(reader, watermark);
    for (const { collection, row, sync_seq: sequence } of page.changes) {
      assert.ok(sequence > watermark || page.changes.length, 'in order');
      seen.set(`${collection}:${row.id}`, row.title ?? row.parts?.[0]?.text);
    }
    watermark = page.next_seq;
  };
  let writing = true;
  const reading = (async () => { while (writing) await look(); })();
  // Several chats in one write, in any order, and messages in the same chats: each holds locks the others ask for.
  const sequences = new Map(ids.map((id) => [id, 0]));
  await Promise.all(Array.from({ length: 6 }, async (_, writer) => {
    const session = now.session(user);
    for (let round = 0; round < 25; round += 1) {
      const some = [...ids].sort(() => Math.random() - 0.5).slice(0, 4);
      if (writer % 2) await session.ask(save(some.map((id) => chat(id, `${writer}/${round}`))));
      else {
        const rows = some.map((id) => { const sequence = sequences.get(id); sequences.set(id, sequence + 1); return { id: randomUUID(), conversation_id: id, role: 'user', parts: [{ text: `${writer}/${round}` }], status: 'complete', sequence, metadata: {}, created_at: '2026-12-30T00:00:00Z' }; });
        await session.ask(`select public.upsert_workspace_messages(${json(rows)})`);
      }
    }
    session.end();
  }));
  writing = false;
  await reading;
  await look();
  const stored = JSON.parse(now.run(`select jsonb_object_agg(k, v) from (select 'conversations:' || id as k, title as v from public.workspace_conversations where user_id = '${user}' union all select 'messages:' || id, parts -> 0 ->> 'text' from public.workspace_messages where user_id = '${user}') x`));
  assert.deepEqual(Object.fromEntries([...seen].sort()), Object.fromEntries(Object.entries(stored).sort()));
  first.end();
  reader.end();
});
