import assert from 'node:assert/strict';
import test from 'node:test';

import { consumeOpenAiCompatibleStream } from '../../src/app/runtime/reply/stream-api-call.js';

const bytes = (text) => new TextEncoder().encode(text);
const readerOf = (chunks) => {
  let at = 0;
  return { read: async () => (at < chunks.length ? { value: chunks[at++], done: false } : { value: undefined, done: true }) };
};
const delta = (text) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}`;
const run = async (chunks) => {
  const seen = [];
  const text = await consumeOpenAiCompatibleStream({ reader: readerOf(chunks), decoder: new TextDecoder(), onChunk: (piece) => seen.push(piece) });
  return { text, seen };
};

test('the last event of a stream that ends without a line break is not lost', async () => {
  const { text } = await run([bytes(`${delta('Hel')}\n\n${delta('lo')}`)]);
  assert.equal(text, 'Hello');
});

test('an event with no space after the colon is read, and a stream cut at any byte gives the same text', async () => {
  const whole = `${delta('日本')}\r\ndata:${JSON.stringify({ choices: [{ delta: { content: '語😀' } }] })}\r\n\r\n${delta('!')}\n\ndata: [DONE]\n\n`;
  const all = bytes(whole);
  for (let cut = 0; cut <= all.length; cut += 1) {
    const { text } = await run([all.slice(0, cut), all.slice(cut)].filter((chunk) => chunk.length));
    assert.equal(text, '日本語😀!', `cut at ${cut}`);
  }
});

test('lines that are not events, a broken event and the end marker are skipped', async () => {
  const { text } = await run([bytes(`: keep-alive\n\nevent: ping\n${delta('a')}\ndata: {broken\n${delta('b')}\ndata: [DONE]\n`)]);
  assert.equal(text, 'ab');
});
