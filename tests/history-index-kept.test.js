import assert from 'node:assert/strict';
import test from 'node:test';

import { startOnDemandLoading, stopOnDemandLoading } from '../src/app/runtime/kernel/on-demand-loading.js';
import { createWorkspaceStoreV2 } from '../src/app/runtime/kernel/workspace-store-v2.js';
import { createBm25Index } from '../src/app/runtime/memory-notes/bm25.js';
import { keepPieces, makeSegment, takePieces } from '../src/app/runtime/memory-notes/segment.js';
import { terms } from '../src/app/runtime/memory-notes/tokenize.js';
import { createPageHistory } from '../src/app/runtime/memory-store/page-history.js';

// What the search over the past conversations holds of each is kept beside it on the device (NOU-284, docs/superpowers/specs/2026-12-30-sync-plan.md §12): a start takes that up instead of reading and cutting every
// conversation again. The real store, the real loading on demand, the real index; only the storage is in memory.

const P = 'chatWS2:ada:';
const quiet = { warn() {}, error() {}, info() {} };
const at = (minute) => new Date(Date.UTC(2026, 11, 1, 0, minute)).toISOString();
const chat = (id, words, extra = {}) => ({ id, title: id, createdAt: at(0), lastUpdatedAt: at(0), messages: [{ id: `${id}-1`, role: 'user', createdAt: at(0), parts: [{ text: words }, ...(extra.parts || [])] }, { id: `${id}-2`, role: 'model', createdAt: at(1), parts: [{ text: `好的，關於${words}，我的建議如下。` }] }] });
const picture = { inlineData: { mimeType: 'image/png', data: 'A'.repeat(40000) } };

function createDevice() {
  const values = new Map();
  const read = [];
  const storage = {
    getItem: async (key) => { read.push(key); return values.get(key) ?? null; },
    readItems: async (keys) => { read.push(...keys); return keys.map((key) => values.get(key) ?? null); },
    applyAtomic: async ({ puts = [], removes = [] }) => { for (const { key, value } of puts) values.set(key, value); for (const key of removes) values.delete(key); },
    getKeys: async () => [...values.keys()]
  };
  /** A page: what it holds comes as stubs. `read()` gives which conversations, kept words and files were read since it was asked last. */
  return {
    values,
    async open() {
      const store = createWorkspaceStoreV2({ storage, username: 'ada', logger: quiet, stubs: true });
      let conversations = ((await store.loadStubs()).workspace?.conversations) || [];
      startOnDemandLoading({ store, appDataStore: { getConversations: () => conversations }, normalizeRecord: (value) => value, trimEveryMs: 0, logger: quiet });
      const history = createPageHistory({ getConversations: () => conversations });
      read.length = 0;
      const settle = async () => { for (let turn = 0; turn < 30; turn += 1) await new Promise((resolve) => { setTimeout(resolve, 1); }); };
      return {
        store, history, settle,
        get conversations() { return conversations; },
        save: (next) => { conversations = next; return store.save({ conversations, folders: [], astras: [] }); },
        async ask(question) { history.lookup(question); await settle(); return history.lookup(question).map((hit) => hit.conversationId); },
        read: () => { const kinds = ['conv', 'words', 'att']; const found = Object.fromEntries(kinds.map((kind) => [kind, read.filter((key) => key.startsWith(`${P}${kind}:`)).map((key) => key.slice(P.length + kind.length + 1)).sort()])); read.length = 0; return found; }
      };
    }
  };
}
test.afterEach(() => stopOnDemandLoading());

test('the first use reads every conversation once and keeps its words; the next start reads only those', async () => {
  const device = createDevice();
  const first = await device.open();
  await first.save([chat('dog', '柴犬一直咬沙發怎麼辦'), chat('kyoto', '四月去京都看寺廟和茶屋'), chat('photo', '這張收據的金額', { parts: [picture] })]);
  const page = await device.open();
  assert.deepEqual(await page.ask('柴犬咬沙發'), ['dog']);
  const once = page.read();
  assert.deepEqual([once.conv, once.att], [['dog', 'kyoto', 'photo'], []], 'each is read once, and no file');
  const next = await device.open();
  assert.deepEqual(await next.ask('柴犬咬沙發'), ['dog']);
  assert.deepEqual(await next.ask('京都的寺廟'), ['kyoto']);
  assert.deepEqual(next.read(), { conv: [], words: ['dog', 'kyoto', 'photo'], att: [] });
  assert.deepEqual((await next.store.checkIntegrity()).orphans, []);
});

test('only what was stored since is read and cut again, and what is kept of a conversation goes with it', async () => {
  const device = createDevice();
  await (await device.open()).save([chat('dog', '柴犬一直咬沙發怎麼辦'), chat('kyoto', '四月去京都看寺廟和茶屋')]);
  await (await device.open()).ask('柴犬');
  const page = await device.open();
  const changed = chat('dog', '柴犬一直咬沙發怎麼辦');
  changed.messages.push({ id: 'dog-3', role: 'user', createdAt: at(5), parts: [{ text: '改成討論貓抓板的材質' }] });
  changed.lastUpdatedAt = at(5);
  await page.save([changed, ...page.conversations.filter((entry) => entry.id !== 'dog')]);
  const next = await device.open();
  assert.deepEqual(await next.ask('貓抓板材質'), ['dog']);
  assert.deepEqual(next.read().conv, ['dog']);
  await next.save(next.conversations.filter((entry) => entry.id !== 'dog'));
  assert.deepEqual([...device.values.keys()].filter((key) => key.includes(':words:')), [`${P}words:kyoto`]);
  // Another tab deleted it while its words were being made: nothing is left behind.
  assert.equal(await next.store.keepWords([{ id: 'dog', fp: 'x', text: 'words' }, { id: 'kyoto', fp: 'older', text: 'words' }]), 0);
  assert.equal(device.values.has(`${P}words:dog`), false);
});

test('what is kept of another making, or cannot be read, is made again', async () => {
  const device = createDevice();
  await (await device.open()).save([chat('dog', '柴犬一直咬沙發怎麼辦'), chat('kyoto', '四月去京都看寺廟和茶屋')]);
  await (await device.open()).ask('柴犬');
  const [dog, kyoto] = [device.values.get(`${P}words:dog`), device.values.get(`${P}words:kyoto`)];
  device.values.set(`${P}words:dog`, dog.replace(/"by":"[^"]*"/, '"by":"0.old"'));
  device.values.set(`${P}words:kyoto`, kyoto.slice(0, 80));
  device.values.set(`${P}words:gone`, dog); // of a conversation that a tab of an older version deleted
  const page = await device.open();
  assert.deepEqual(await page.ask('柴犬咬沙發'), ['dog']);
  assert.deepEqual(page.read().conv, ['dog', 'kyoto']);
  assert.deepEqual([device.values.get(`${P}words:dog`), device.values.get(`${P}words:kyoto`), device.values.has(`${P}words:gone`)], [dog, kyoto, false]);
});

test('the files of the conversations are read only for the search by meaning, and only where there are any', async () => {
  const device = createDevice();
  await (await device.open()).save([chat('dog', '柴犬一直咬沙發怎麼辦'), chat('photo', '這張收據的金額', { parts: [picture] })]);
  await (await device.open()).ask('柴犬');
  const page = await device.open();
  page.history.setVectors({ isEnabled: () => true });
  await page.ask('柴犬');
  const { conv, att } = page.read();
  assert.deepEqual([conv, att.length], [['photo'], 1]);
  assert.equal(page.history.complete(), true);
  assert.deepEqual(page.history.mediaPieces().map((piece) => piece.id), ['photo:0:m1']);
});

test('the words taken up again are those that were kept, and a search over several conversations is one over all their texts', () => {
  const pieces = ['The quick brown foxes', '柴犬 柴犬 shiba 沙發', '沙發 and foxes'].map((text, part) => ({ id: `c:0:${part}`, conversationId: 'c', at: at(part), role: part % 2 ? 'model' : 'user', text }));
  const segment = makeSegment(pieces.map((piece) => terms(piece.text)));
  assert.deepEqual(takePieces('c', keepPieces(pieces, segment, { media: true })), { pieces, segment, more: { media: true } });
  assert.deepEqual(takePieces('c', keepPieces([], makeSegment([]))), { pieces: [], segment: makeSegment([]), more: {} });
  assert.equal(takePieces('c', 'nothing'), null);
  // The formula written out plainly.
  const texts = pieces.map((piece) => ({ id: piece.id, terms: terms(piece.text) }));
  const average = texts.reduce((sum, text) => sum + text.terms.length, 0) / texts.length;
  const query = [...new Set(terms('柴犬 沙發 foxes'))];
  const plain = texts.map((text) => ({ id: text.id, score: query.reduce((sum, term) => {
    const times = text.terms.filter((entry) => entry === term).length;
    const holding = texts.filter((entry) => entry.terms.includes(term)).length;
    return times ? sum + Math.log(1 + (3 - holding + 0.5) / (holding + 0.5)) * (term[0] === 'b' ? 0.35 : 1) * ((times * 2.2) / (times + 1.2 * (0.25 + 0.75 * (text.terms.length / average)))) : sum;
  }, 0) })).sort((left, right) => right.score - left.score);
  const found = createBm25Index(texts).search(query, { limit: 3 });
  assert.deepEqual(found.map((hit) => hit.id), plain.map((hit) => hit.id));
  found.forEach((hit, index) => assert.ok(Math.abs(hit.score - plain[index].score) < 1e-9));
});
