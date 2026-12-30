// How often the server writes a reply that is streaming (server/message-writer.js), against a database that takes `latency` to answer: 30 pieces a second for 10 seconds.
// `node scripts/perf/reply/writer-sim.mjs`
import { createMessageWriter } from '../../../server/message-writer.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
for (const latency of [30, 80, 250, 500]) {
  let writes = 0;
  const store = { rpc: async () => { writes += 1; await wait(latency); } };
  const writer = createMessageWriter({ store, userId: 'u', conversationId: 'c', messageId: 'm', sequence: 1 });
  const pieces = 300;
  const started = Date.now();
  for (let index = 0; index < pieces; index += 1) { writer.update([{ text: 'x'.repeat(index) }]); await wait(33); }
  const streamed = Date.now() - started;
  const finishing = Date.now();
  await writer.finish([{ text: 'done' }]);
  console.log(`latency ${latency}ms: ${writes - 1} writes while streaming (the 300ms pace would give about ${Math.ceil(streamed / 300)}), the end waited ${Date.now() - finishing}ms`);
}
