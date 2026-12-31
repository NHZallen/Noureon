import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startOnDemandLoading, stopOnDemandLoading } from '../../src/app/runtime/kernel/on-demand-loading.js';
import { watermarkToReadFrom } from '../../src/app/sync/cloud-sync-v2-check.js';
import { createCloudCopyStore } from '../../src/app/sync/cloud-sync-v2-copy.js';
import { createDatabase } from '../helpers/database/supabase-database.js';
import { createDevice } from '../helpers/sync-devices.js';

// Two devices and the server on one account, doing things in any order, with a network that fails and pages that are closed in the middle of a step (docs/superpowers/specs/2026-12-30-sync-plan.md §6). When all is
// quiet again both devices and the cloud say the same, no message that was sent is gone, and what only one device changed is as that device left it.
//
//   ROUNDS=2000 SEED=1 node --test tests/database/sync-two-devices.test.js      (a round that fails says its seed: SEED=<it> ROUNDS=1)

const ROUNDS = Number(process.env.ROUNDS || 25);
const SEED = Number(process.env.SEED || 1);

const numbers = (seed) => { let state = seed >>> 0; return () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const FIELDS = ['title', 'pinned', 'archived'];
const textsOf = (conversation) => (conversation.messages || []).filter((message) => !message.deletedAt).map((message) => message.parts.map((part) => part.text || '').join(''));

let database;
test.before(async () => { database = await createDatabase(); });
test.after(async () => { await database.close(); });

async function playRound(seed, { onDemand }) {
  const random = numbers(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const userId = await database.createUser();
  let clock = Date.parse('2026-12-30T10:00:00Z');
  const now = () => (clock += 1000);
  const iso = () => new Date(now()).toISOString();
  const luck = { network: 0, close: 0 };
  const devices = ['phone', 'computer'].map((name) => createDevice({ name, database, userId, random, luck, now, onDemand, models: name === 'phone' ? ['m', 'new'] : ['old', 'm'] }));
  const log = [];
  const sent = new Map(); // words -> the chat
  const mayBeGone = new Set();
  const trashed = new Set();
  const models = new Map();
  let changes = new Map(); // chat|field -> Map(device -> value)
  let words = 0;

  const all = () => devices[0].page.data.getConversations().filter((entry) => /-/.test(entry.id));
  const settle = async (why) => {
    luck.network = 0;
    luck.close = 0;
    for (const device of devices) if (!device.page || device.page.life.over) await device.open(); else device.page.online.value = true;
    for (let turn = 0; turn < 5; turn += 1) {
      for (const device of devices) {
        await device.page.save();
        await device.page.flush();
        await device.page.retry();
        if (device.page.status().state !== 'ready') await device.page.retry();
      }
    }
    const context = `${why} (seed ${seed})\n${log.join('\n')}`;
    for (const device of devices) assert.equal(device.page.status().state, 'ready', `${device.name}: ${JSON.stringify(device.page.status().error)} ${context}`);
    const cloud = (await database.asUser(userId).query("select c.id, c.title, c.pinned, c.archived, c.deleted_at is not null as gone, coalesce((select json_agg(m.parts -> 0 ->> 'text' order by m.sequence) from public.workspace_messages m where m.conversation_id = c.id and m.deleted_at is null), '[]') as texts from public.workspace_conversations c order by c.id"))
      .map(({ id, title, pinned, archived, gone, texts }) => ({ id, title, pinned, archived, gone, texts }));
    // The copy of the cloud each device keeps is what the cloud holds, and every record is the one its head describes.
    const [{ summary }] = await database.asUser(userId).query('select public.workspace_sync_summary() as summary');
    for (const device of devices) {
      const store = createCloudCopyStore({ storage: { readItems: async (keys) => keys.map((key) => device.values.get(key) ?? null) }, userId, username: device.username });
      const copy = store.open(...await store.readMany([store.keys.head, store.keys.shared]));
      assert.equal(watermarkToReadFrom(copy, summary), null, `${device.name}: its copy is not what the cloud holds, ${context}`);
      assert.equal((await store.readChats(copy.head, Object.keys(copy.head.chats))).size, cloud.length, context);
    }
    for (const device of devices) {
      const here = [];
      for (const { id } of cloud) {
        const entry = await device.page.whole(id);
        assert.ok(entry, `${device.name} has no chat ${id} ${context}`);
        here.push({ id, title: entry.title, pinned: Boolean(entry.pinned), archived: Boolean(entry.archived), gone: Boolean(entry.deletedAt), texts: textsOf(entry) });
      }
      assert.deepEqual(here, cloud, `${device.name} and the cloud ${context}`);
    }
    // It is quiet now: to save and to sync again writes nothing and sends nothing, though every page has the chats in its own way.
    for (const device of devices) {
      await device.page.save();
      device.count.writes = 0;
      device.count.requests = [];
      for (const id of cloud.map((entry) => entry.id)) await device.page.whole(id);
      await device.page.save();
      await device.page.flush();
      await device.page.retry();
      assert.deepEqual([device.count.writes, device.count.requests.filter((name) => name.startsWith('upsert'))], [0, []], `${device.name} writes when nothing changed ${context}`);
    }
    // And a device that does not know a model leaves it as it is.
    for (const { id, model } of await database.asUser(userId).query('select id, model from public.workspace_conversations')) assert.ok(models.get(id).has(model), `the model of ${id} is ${model} ${context}`);
    const byId = new Map(cloud.map((entry) => [entry.id, entry]));
    for (const [text, id] of sent) if (!mayBeGone.has(text)) assert.ok(byId.get(id)?.texts.includes(text), `the message "${text}" is gone ${context}`);
    for (const [key, by] of changes) {
      const [id, field] = key.split('|');
      if (trashed.has(id)) continue;
      const values = [...by.values()];
      if (by.size === 1) assert.equal(byId.get(id)[field], values[0], `${field} of ${id}, changed on ${[...by.keys()][0]} alone ${context}`);
      else assert.ok(values.includes(byId.get(id)[field]), `${field} of ${id} is nobody's ${context}`);
    }
    changes = new Map();
  };

  const act = {
    async create(device) {
      const id = randomUUID();
      const text = `m${words += 1}`;
      const at = iso();
      const model = device.name === 'phone' && random() < 0.6 ? 'new' : 'm';
      models.set(id, new Set([model]));
      device.page.data.replaceConversations([{ id, title: `chat ${words}`, model, provider: 'p', createdAt: at, lastUpdatedAt: at, pinned: false, archived: false, messages: [{ id: randomUUID(), role: 'user', parts: [{ text }], createdAt: at }] }, ...device.page.data.getConversations()]);
      log.push(`${device.name} makes ${id.slice(0, 4)} with ${text}`);
      return () => sent.set(text, id);
    },
    async say(device, id) {
      const entry = await device.page.whole(id);
      // (Who writes in a chat uses the model the page shows: that one is the chat's from then on.)
      models.get(id).add(entry.model);
      const text = `m${words += 1}`;
      const at = iso();
      entry.messages.push({ id: randomUUID(), role: 'user', parts: [{ text }], createdAt: at });
      entry.lastUpdatedAt = at;
      log.push(`${device.name} says ${text} in ${id.slice(0, 4)}`);
      return () => sent.set(text, id);
    },
    async change(device, id) {
      const entry = device.page.find(id);
      const field = pick(FIELDS);
      const value = field === 'title' ? `title ${words += 1}` : !entry[field];
      entry[field] = value;
      if (field === 'title') entry.isRenamed = true;
      entry.stateUpdatedAt = iso();
      log.push(`${device.name} sets ${field} of ${id.slice(0, 4)} to ${value}`);
      return () => { const key = `${id}|${field}`; const by = changes.get(key) || new Map(); by.set(device.name, value); changes.set(key, by); };
    },
    async cut(device, id) {
      const entry = await device.page.whole(id);
      if (entry.messages.length < 2) return null;
      const from = 1 + Math.floor(random() * (entry.messages.length - 1));
      entry.messages.splice(from);
      entry.messagesCutAt = iso();
      entry.lastUpdatedAt = entry.messagesCutAt;
      for (const [text, chat] of sent) if (chat === id) mayBeGone.add(text);
      log.push(`${device.name} cuts ${id.slice(0, 4)} to ${from}`);
      return () => {};
    },
    async trash(device, id) {
      const entry = await device.page.whole(id);
      const at = iso();
      Object.assign(entry, { deletedAt: at, trashStateUpdatedAt: at, stateUpdatedAt: at, folderId: null, archived: false });
      trashed.add(id);
      log.push(`${device.name} puts ${id.slice(0, 4)} in the trash`);
      return () => {};
    }
  };
  const serverSays = async (id) => {
    const text = `m${words += 1}`;
    await database.service.query('select public.server_upsert_workspace_message($1, $2::jsonb)', [userId, JSON.stringify({ id: randomUUID(), conversation_id: id, role: 'model', parts: [{ text }], status: 'complete', created_at: iso() })]);
    sent.set(text, id);
    log.push(`the server says ${text} in ${id.slice(0, 4)}`);
  };

  await settle('the start');
  for (let made = 0; made < 3; made += 1) { const done = await act.create(devices[0]); await devices[0].page.save(); done(); }
  await settle('three chats');

  for (let part = 0; part < 3; part += 1) {
    luck.network = random() < 0.5 ? 0.15 : 0;
    luck.close = random() < 0.4 ? 0.02 : 0;
    for (let nth = 0; nth < 10; nth += 1) {
      const device = pick(devices);
      if (device.page.life.over) {
        // (A page that is closed again while it loads is opened at the next turn.)
        await device.open().catch(() => {});
        log.push(`${device.name} is opened again${device.page.life.over ? ', and closed' : ''}`);
        continue;
      }
      const luckyId = pick(all().filter((entry) => !entry.deletedAt))?.id;
      const id = luckyId && device.page.find(luckyId) && !device.page.find(luckyId).deletedAt ? luckyId : null;
      const roll = random();
      if (roll < 0.12) { device.page.online.value = !device.page.online.value; log.push(`${device.name} is ${device.page.online.value ? 'online' : 'offline'}`); continue; }
      if (roll < 0.3) { log.push(`${device.name} looks`); await device.page.refresh(); continue; }
      if (roll < 0.38 && luckyId) { await serverSays(luckyId).catch(() => {}); continue; }
      if (roll < 0.42) { log.push(`${device.name} is closed`); device.close(); continue; }
      const what = roll < 0.5 ? 'create' : roll < 0.68 ? 'say' : roll < 0.93 ? 'change' : roll < 0.97 ? 'cut' : 'trash';
      if (what !== 'create' && !id) continue;
      try {
        const kept = await act[what](device, id);
        if (!kept) continue;
        await device.page.save();
        // (Only what was kept on the device counts: a page closed before that lost it, as it would.)
        kept();
      } catch { log.push('  (not kept: the page was closed)'); continue; }
      if (random() < 0.7) await device.page.flush();
    }
    await settle(`part ${part + 1}`);
  }
}

for (const [name, onDemand] of [['every chat in memory', false], ['chats kept as stubs', true]]) {
  test(`two devices and the server end with the same, and lose nothing: ${name}`, async () => {
    // (Told to the sync that this page loads its chats on demand; every device here reads its own.)
    if (onDemand) startOnDemandLoading({ store: { backfillStubs: async () => ({ written: 0, remaining: 0 }) }, appDataStore: { getConversations: () => [] }, normalizeRecord: (value) => value, trimEveryMs: 0 });
    try {
      for (let round = 0; round < ROUNDS; round += 1) await playRound(SEED + round, { onDemand });
    } finally {
      stopOnDemandLoading();
    }
  });
}
