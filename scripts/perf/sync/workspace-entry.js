// The browser side of workspace.mjs: a real IndexedDB through the storage of the app.
import { createRuntimeStorageAdapter } from '../../../src/app/runtime/kernel/storage-adapter.js';
import { createWorkspaceStoreV2 } from '../../../src/app/runtime/kernel/workspace-store-v2.js';
import { repairCloudWorkspaceGeneratedImageKeys } from '../../../src/app/sync/cloud-workspace-image-repair.js';

const username = 'supabase:user-1';
const quiet = { warn() {}, error() {}, info() {} };
let storage;
let store;

async function setUp(chats, attached, size) {
  storage = createRuntimeStorageAdapter();
  store = createWorkspaceStoreV2({ storage, username, logger: quiet });
  const text = 'A sentence of an ordinary reply, of the length replies have. '.repeat(12);
  const conversations = Array.from({ length: chats }, (_, index) => ({
    id: `c${index}`, title: `Chat ${index}`, createdAt: '2026-12-01T00:00:00.000Z', lastUpdatedAt: '2026-12-01T00:00:00.000Z',
    messages: Array.from({ length: 20 }, (_unused, at) => ({ id: `c${index}-m${at}`, role: at % 2 ? 'model' : 'user', parts: [{ text }] }))
  }));
  for (let index = 0; index < attached; index += 1) {
    const bytes = new Uint8Array(size).map((_, at) => (at * 31 + index) % 251);
    let binary = '';
    for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
    conversations[index * Math.floor(chats / attached)].messages[0].parts.push({ inlineData: { mimeType: 'image/png', data: btoa(binary) } });
  }
  await store.save({ conversations, folders: [], astras: [], memoryState: { version: 2 } });
}

async function time(work, runs = 5) {
  const times = [];
  for (let run = 0; run < runs; run += 1) {
    const start = performance.now();
    await work();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return Math.round(times[Math.floor(runs / 2)]);
}

window.bench = async () => {
  await setUp(200, 20, 768 * 1024);
  const ids = Array.from({ length: 200 }, (_, index) => `c${index}`);
  return {
    search: await time(() => store.readConversations(ids)),
    searchWords: await time(() => store.readConversations(ids, { withFiles: false })),
    load: await time(() => store.load()),
    repair: await time(() => repairCloudWorkspaceGeneratedImageKeys({ storage, username, appDataKey: 'unused', workspaceStore: store, withExclusive: (work) => work() }))
  };
};
