// What stays in memory of pictures and files after chats are left (runtime/images/generated-image-assets.js, shared/sandbox/sandbox-files.js).
// `node --expose-gc scripts/perf/reopen/memory.mjs`
import { createGeneratedImageAssetStore } from '../../../src/app/runtime/images/generated-image-assets.js';
import { createConversationLoader } from '../../../src/app/runtime/kernel/conversation-loader.js';
import { registerSandboxFileParts } from '../../../src/shared/sandbox/sandbox-files.js';
import * as sandboxFiles from '../../../src/shared/sandbox/sandbox-files.js';

// A chat with 4 pictures drawn again 10 times (a chat is drawn anew every time it is opened).
let made = 0;
const store = createGeneratedImageAssetStore({ setItem: async () => {}, getItem: async () => new Blob(['picture'], { type: 'image/png' }), createObjectURL: () => `blob:${(made += 1)}`, revokeObjectURL: () => {} });
const element = () => ({ addEventListener() {}, closest: () => null, style: {}, dataset: {} });
const root = { querySelector: () => null, querySelectorAll: () => [element()] };
const pictures = Array.from({ length: 4 }, (_, index) => ({ id: `p${index}`, storageKey: `k${index}`, mediaType: 'image/png', width: 10, height: 10 }));
for (let time = 0; time < 10; time += 1) await store.bind(root, pictures);
console.log(`picture addresses made for 4 pictures drawn 10 times: ${made}`);

// Ten chats, each with a 3 MB file made by Python, opened in turn; all but five are let go.
const conversations = Array.from({ length: 10 }, (_, index) => ({ id: `c${index}`, __stub: true, messages: [] }));
const record = (id) => ({ id, messages: [{ role: 'model', parts: [{ sandboxFile: { id: `file-${id}`, name: 'a.bin', size: 3e6, data: Buffer.alloc(2.25e6, id).toString('base64') } }] }] });
const loader = createConversationLoader({
  getStore: () => ({ readConversations: async (ids) => ({ found: new Map(ids.map((id) => [id, record(id)])), problems: [] }), isUnchanged: async () => true }),
  getConversations: () => conversations,
  keep: 5,
  ...(sandboxFiles.releaseSandboxFiles ? { onEvict: (conversation) => sandboxFiles.releaseSandboxFiles(conversation.messages) } : {})
});
const heap = () => { globalThis.gc(); globalThis.gc(); const use = process.memoryUsage(); return (use.heapUsed + use.external) / 1e6; };
const before = heap();
for (const conversation of conversations) {
  await loader.ensureLoaded([conversation.id]);
  for (const message of conversation.messages) registerSandboxFileParts(message.parts);
}
await loader.trim();
console.log(`memory held after 10 chats with 3 MB files, 5 of them let go: ${(heap() - before).toFixed(0)} MB`);
