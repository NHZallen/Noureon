// A message with files that a person adds while their reply is being made (NOU-258): what the server takes, how each form of request carries it, where it is kept, and what the tools of the reply may do with it.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import test from 'node:test';

import { executeReply } from '../../server/executor.js';
import { createKeyVault } from '../../server/key-vault.js';
import { LIMITS } from '../../server/protocol.js';
import { createRunStore } from '../../server/run-store.js';
import { createRunManager } from '../../server/runs.js';
import { readSteerMessage } from '../../server/steer-message.js';
import { createStreamApiCall } from '../../src/app/runtime/reply/stream-api-call.js';
import { createSteerQueue } from '../../src/app/runtime/reply/steer-queue.js';
import { MODELS, modelSupportsUploadedFile, modelSupportsVision } from '../../src/app/runtime/shell/model-registry.js';
import { cutOf } from '../../src/app/runtime/server-reply/server-reply.js';

const USER = '123e4567-e89b-12d3-a456-426614174000';
const OTHER = '999e4567-e89b-12d3-a456-426614174009';
const MESSAGE = '223e4567-e89b-12d3-a456-426614174001';
const CONVERSATION = '323e4567-e89b-12d3-a456-426614174002';
const RUN = '423e4567-e89b-12d3-a456-426614174003';
const STEER = '523e4567-e89b-12d3-a456-426614174004';
const KEY = 'sk-provider-secret-value';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CSV = Buffer.from('a,b\n1,2');
const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex');
const markerOf = (bytes, mimeType, user = USER) => ({ __astraCloudAsset: { path: `${user}/${hashOf(bytes)}`, mimeType, encoding: 'base64' } });
const filePart = (bytes, mimeType, name, user) => ({ inlineData: { mimeType, name, size: bytes.length, data: markerOf(bytes, mimeType, user) } });
/** The person's cloud space. */
const cloud = (...kept) => {
  const byPath = new Map(kept.map((bytes) => [`${USER}/${hashOf(bytes)}`, bytes]));
  return { load: async ({ userId, marker }) => {
    const { path } = marker.__astraCloudAsset;
    if (!path.startsWith(`${userId}/`) || !byPath.has(path)) throw new Error('not there');
    return new Uint8Array(byPath.get(path));
  } };
};
const reasonOf = (promise) => promise.then(() => 'taken', (error) => error.reason);
const words = { text: 'what is this?' };

test('the files are read from the person\'s own cloud space; one of somebody else, one that is in the request itself and one that is not there are refused', async () => {
  const files = cloud(PNG, CSV);
  const read = (message, more = {}) => readSteerMessage({ message, userId: USER, files, ...more });
  const taken = await read({ text: words.text, parts: [words, filePart(PNG, 'image/png', 'a.png')] });
  assert.deepEqual(taken.parts[1].inlineData.data, markerOf(PNG, 'image/png'), 'what the conversation keeps names the file');
  assert.equal(taken.given[1].inlineData.data, PNG.toString('base64'), 'what the model is given has its bytes');
  assert.equal((await read({ parts: Array.from({ length: 30 }, () => filePart(PNG, 'image/png', 'a.png')) })).given.length, 30, 'however many there are');

  assert.equal(await reasonOf(read({ parts: [filePart(PNG, 'image/png', 'a.png', OTHER)] })), 'bad_message');
  assert.equal(await reasonOf(read({ parts: [filePart(PNG, 'image/png', 'a.png', `${USER}/../${OTHER}`)] })), 'bad_message');
  assert.equal(await reasonOf(read({ parts: [words], given: [filePart(PNG, 'image/png', 'a.png', OTHER)] })), 'bad_message', 'nor in what is meant for the model');
  assert.equal(await reasonOf(read({ parts: [{ inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }] })), 'bad_message');
  assert.equal(await reasonOf(read({ parts: [{ text: 'x', other: markerOf(PNG, 'image/png', OTHER) }] })), 'bad_message', 'nor hidden somewhere else in a part');
  assert.equal(await reasonOf(read({ parts: [filePart(Buffer.from('gone'), 'text/plain', 'g.txt')] })), 'no_file');
  assert.equal(await reasonOf(read({ parts: [filePart(PNG, 'image/png', 'a.png'), filePart(CSV, 'text/csv', 'a.csv')] }, { maxBytes: 100 })), 'too_large');
  for (const bad of [null, 'words', {}, { parts: [] }, { parts: ['x'] }, { parts: [{}] }, { parts: [words], media: [{ id: 'x' }] }]) assert.equal(await reasonOf(read(bad)), 'bad_message', JSON.stringify(bad));
});

// ----- each form of request

const turnWith = (steer) => ({ assistant: { text: '', toolCalls: [{ id: 'c1', name: 'look', args: {}, arguments: '{}' }] }, results: [{ id: 'c1', name: 'look', content: 'the answer of the tool' }], steer });
async function requestOf(model, steer) {
  let sent = null;
  const stream = createStreamApiCall({
    getActiveConversation: () => ({ messages: [] }), normalizeConversationModel: () => model, getModelApiId: () => model.apiId || model.id, getApiKeyForProvider: () => 'k',
    getDefaultGenConfig: () => ({ temperature: null, topP: null, maxTokens: null }), getConfig: () => ({ aiDefaultLanguage: 'en' }), getAstras: () => [], modelSupportsUploadedFile, modelSupportsVision,
    fetchImpl: async (_url, init) => { sent = JSON.parse(init.body); return new Response('data: [DONE]\n\n', { status: 200 }); }
  });
  await stream([{ text: 'go' }], () => {}, undefined, false, { historyForApi: [], tools: [{ name: 'look', description: 'd', parameters: { type: 'object', properties: {} } }], toolTurns: [turnWith(steer)] }).catch(() => {});
  return sent;
}
const picture = { inlineData: { mimeType: 'image/png', name: 'a.png', data: PNG.toString('base64') } };
const withPicture = { text: words.text, parts: [words, picture] };
const modelOf = (provider, more = () => true) => MODELS.find((model) => model.provider === provider && !model.outputModality && modelSupportsVision(model) && more(model));
const forms = [
  ['OpenRouter', modelOf('openrouter', (model) => !model.responsesApiForTools), (body) => body.messages.at(-1), (content) => content.find((part) => part.type === 'image_url').image_url.url.startsWith('data:image/png;base64,')],
  ['OpenRouter, Responses', modelOf('openrouter', (model) => model.responsesApiForTools), (body) => body.input.at(-1), (content) => content.find((part) => part.type === 'input_image').image_url.startsWith('data:image/png;base64,')],
  ['Gemini', modelOf('gemini'), (body) => ({ role: body.contents.at(-1).role, content: body.contents.at(-1).parts.slice(1) }), (content) => content.find((part) => part.inlineData).inlineData.data === picture.inlineData.data],
  ['NVIDIA', modelOf('nvidia'), (body) => body.messages.at(-1), (content) => content.some((part) => part.type === 'image_url')],
  ...['chat', 'responses', 'messages', 'gemini'].map((form) => [`OpenCode, ${form}`, modelOf('opencode-go', (model) => model.opencodeFormat === form || model.format === form), (body) => body.messages?.at(-1) || body.input?.at(-1) || { role: 'user', content: body.contents.at(-1).parts.slice(1) }, (content) => /image/.test(JSON.stringify(content))])
].filter(([, model]) => model);

test('there is a model for the forms that are tried', () => assert.ok(forms.length >= 4, forms.map(([name]) => name).join(', ')));
for (const [name, model, lastOf, hasPicture] of forms) {
  test(`${name}: what was added comes after the answers of the tools, in the person's words, with its picture`, async () => {
    const body = await requestOf(model, ['make it short', withPicture]);
    const { role, content } = lastOf(body);
    assert.equal(role, 'user');
    const said = JSON.stringify(content);
    assert.match(said, /The user added these messages while you were working, with what is attached/);
    assert.ok(said.indexOf('- make it short') > 0 && said.indexOf('- make it short') < said.indexOf('what is this?'), 'in the order they came');
    assert.match(said, /\[Image 1 of 1 in this message: a\.png\]/, 'the picture is named like any attachment');
    assert.ok(hasPicture(content));
    assert.ok(JSON.stringify(body).indexOf('the answer of the tool') < JSON.stringify(body).indexOf('The user added'));
    // Only words: as it always was.
    assert.match(JSON.stringify(lastOf(await requestOf(model, ['make it short']))), /The user added this message while you were working\. Take it into account/);
  });
}

// ----- the reply

const sse = (...objects) => `${objects.map((object) => `data: ${JSON.stringify(object)}\n\n`).join('')}data: [DONE]\n\n`;
const streamed = (...objects) => new Response(sse(...objects), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const content = (text) => ({ choices: [{ delta: { content: text } }] });
const toolCall = (id, name, args) => ({ choices: [{ delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }] });
const info = modelOf('openrouter', (model) => !model.responsesApiForTools);
const specFor = (tools = {}) => ({
  kind: 'chat', protocol: 4, clientVersion: '1', conversationId: CONVERSATION, assistantMessageId: MESSAGE, sequence: 5,
  model: { provider: 'openrouter', id: info.apiId || info.id, info },
  request: { history: [], currentMessage: { parts: [{ text: 'the question' }] }, systemInstruction: '', language: 'en' },
  tools: { webSearch: 'off', ...tools }, secrets: { providerKey: KEY }
});
const added = async (parts, media = []) => ({ ...(await readSteerMessage({ message: { parts, media }, userId: USER, files: cloud(PNG, CSV) })) });
const pictureEntry = { id: `chat-video:${hashOf(PNG).slice(0, 16)}`, name: 'a.png', kind: 'image', size: PNG.length, fileHash: hashOf(PNG), mimeType: 'image/png', attached: true };

test('with Python: the file is in /input before the next step runs, next to those that were there, and the model is told where', async () => {
  const mounts = [];
  const order = [];
  const host = { configured: true, getSandbox: () => ({
    prepare: async () => ({}), clear: async () => ({}), dispose: async () => {},
    mount: async (files) => { await new Promise((resolve) => setTimeout(resolve, 15)); mounts.push(await Promise.all(files.map(async (file) => [file.name, Buffer.from(await file.bytes).toString()]))); order.push('mount'); return {}; },
    run: async () => { order.push('run'); return { stdout: { text: 'ok' }, stderr: { text: '' }, error: '', files: [], skippedFiles: [], elapsedMs: 1 }; }
  }) };
  const steer = createSteerQueue({});
  const segments = [];
  const bodies = [];
  await executeReply({
    spec: specFor({ advanced: true, inputs: [{ name: 'first.txt', mimeType: 'text/plain', data: Buffer.from('one').toString('base64') }] }), secrets: { providerKey: KEY }, userId: USER, sandboxHost: host, files: cloud(PNG, CSV), steer,
    onSegment: (segment) => segments.push(segment),
    fetchImpl: async (_url, init) => {
      bodies.push(init.body);
      if (bodies.length === 1) {
        steer.push('use this', STEER, await added([{ text: 'use this' }, filePart(CSV, 'text/csv', 'table.csv')]));
        return streamed(toolCall('c1', 'run_python', { title: 'One', note: 'n', code: 'print(1)' }));
      }
      return bodies.length === 2 ? streamed(toolCall('c2', 'run_python', { title: 'Two', note: 'n', code: 'print(2)' })) : streamed(content('Done.'));
    }
  });
  assert.deepEqual(order, ['mount', 'run', 'mount', 'run'], 'the step waits for the file');
  assert.deepEqual(mounts[0], [['first.txt', 'one']]);
  assert.deepEqual(mounts[1], [['first.txt', 'one'], ['table.csv', CSV.toString()]]);
  assert.match(bodies[1], /\[In Python: \/input\/table\.csv\]/);
  assert.equal(segments[0].items[0].parts[1].inlineData.name, 'table.csv', 'the message that is kept has the file');
});

test('the model may look closer at a picture that came later, also when the reply had nothing to look at before; a reply with no loop still takes nothing', async () => {
  const steer = createSteerQueue({});
  const bodies = [];
  const skills = { body: async (_user, name) => ({ name, body: 'Text.' }) };
  await executeReply({
    spec: specFor({ skills: [{ name: 'notes', description: 'Notes.' }] }), secrets: { providerKey: KEY }, userId: USER, files: cloud(PNG, CSV), steer, onSegment: () => {}, skills,
    fetchImpl: async (_url, init) => {
      bodies.push(JSON.parse(init.body));
      if (bodies.length === 1) {
        steer.push('', STEER, await added([filePart(PNG, 'image/png', 'a.png')], [pictureEntry]));
        return streamed(toolCall('c1', 'load_skill', { name: 'notes' }));
      }
      return bodies.length === 2 ? streamed(toolCall('c2', 'view_project_file', { file: 'a.png', area: [0, 0, 50, 50] })) : streamed(content('A dot.'));
    }
  });
  const toolsOf = (body) => (body.tools || []).map((tool) => tool.function.name);
  assert.deepEqual(toolsOf(bodies[0]), ['load_skill'], 'no tool for looking while there is nothing to look at');
  assert.ok(toolsOf(bodies[1]).includes('view_project_file'));
  assert.match(JSON.stringify(bodies[2].messages), /The picture follows/);

  const plain = createSteerQueue({});
  await executeReply({ spec: specFor(), secrets: { providerKey: KEY }, userId: USER, files: cloud(), steer: plain, onSegment: () => {}, fetchImpl: async () => streamed(content('Hi.')) });
  assert.equal(plain.supported(), false);
});

// ----- the run: what is written, and what a restart knows

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (check, what) => { for (let i = 0; i < 200; i += 1) { if (check()) return; await wait(10); } assert.fail(`waited for ${what}`); };
function database() {
  const row = {};
  const messages = new Map();
  const db = {
    row, messages, lost: false,
    async rpc(name, args) {
      if (name === 'server_start_run') { Object.assign(row, { id: RUN, user_id: args.p_user_id, message_id: args.p_message_id, key_envelope: args.p_key_envelope, key_version: args.p_key_version, status: 'queued' }); return RUN; }
      if (name === 'server_upsert_workspace_message') { messages.set(args.p_row.id, args.p_row); return null; }
      if (name === 'server_claim_stale_runs') { if (!db.lost) return []; db.lost = false; return [{ ...row, attempts: 1 }]; }
      return null;
    },
    async select() { return row.spec ? [{ spec: row.spec }] : []; },
    async update(_table, filters, values) { if (filters.key_expires_at) return []; Object.assign(row, JSON.parse(JSON.stringify(values))); return [{ id: RUN, stop_requested: false }]; }
  };
  return db;
}
const vault = createKeyVault([{ version: 1, key: randomBytes(32).toString('base64') }]);
const manager = (db, options) => createRunManager({ store: createRunStore({ db, limits: LIMITS }), db, vault, closeWait: async () => {}, log: () => {}, sandbox: { host: null, files: cloud(PNG, CSV) }, ...options });
const steerWith = (runs, message, user = USER) => runs.control({ userId: user, runId: RUN, action: 'steer', payload: { id: STEER, message } });
const message = { text: words.text, parts: [words, filePart(PNG, 'image/png', 'a.png')], media: [pictureEntry] };

test('the message is written into the conversation with its files, the pages are told of them, and a restart goes on with them', async () => {
  const db = database();
  const first = manager(db, { execute: async ({ steer, onSegment, signal }) => {
    steer.support();
    steer.setBatchHandler((items) => onSegment({ items, finishing: Promise.resolve([{ text: 'the first half' }]) }));
    await until(() => steer.has(), 'the message');
    steer.take();
    await new Promise((resolve) => signal.addEventListener('abort', resolve));
    throw new Error('put down');
  } });
  await first.start({ userId: USER, spec: specFor() });
  await wait(20);
  assert.deepEqual(await steerWith(first, message, OTHER), { ok: false, reason: 'not_running' });
  assert.deepEqual(await steerWith(first, { ...message, parts: [filePart(PNG, 'image/png', 'a.png', OTHER)] }), { ok: false, reason: 'bad_message' });
  const told = [];
  first.watch({ userId: USER, runId: RUN, send: (event) => told.push(event), close: () => {} });
  assert.deepEqual(await steerWith(first, message), { ok: true });
  await until(() => db.row.message_id !== MESSAGE, 'the cut');
  assert.deepEqual(db.messages.get(STEER).parts, message.parts);
  assert.deepEqual(db.messages.get(STEER).metadata, { steer: true });
  const cut = cutOf(told.find((event) => event.seg).seg);
  assert.deepEqual(cut.users.map((user) => [user.id, user.text, user.parts]), [[STEER, words.text, message.parts]]);
  assert.ok(!JSON.stringify(told).includes(PNG.toString('base64')), 'the bytes are not sent to the pages');
  await first.shutdown();

  let taken = null;
  const second = manager(db, { execute: async (args) => { taken = args; return { parts: [{ text: 'the second half' }], status: 'done', run: { elapsedMs: 1 }, toolCalls: 0 }; } });
  db.lost = true;
  await second.sweep();
  await until(() => db.row.status === 'done', 'the end');
  assert.equal(taken.spec.request.currentMessage.parts[1].inlineData.data, PNG.toString('base64'));
  assert.deepEqual(taken.spec.tools.projectFiles.media.map((entry) => entry.name), ['a.png'], 'and may still look closer');
});

test('a message with files that no boundary took is kept with the reply for the page to send, and nothing is taken once the reply is being closed', async () => {
  const db = database();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const runs = manager(db, { execute: async ({ steer }) => { steer.support(); await gate; return { parts: [{ text: 'done' }], status: 'done', run: { elapsedMs: 1 }, toolCalls: 0 }; } });
  await runs.start({ userId: USER, spec: specFor() });
  await wait(20);
  assert.deepEqual(await steerWith(runs, message), { ok: true });
  release();
  await until(() => db.messages.get(MESSAGE)?.metadata?.steersLeft, 'the end');
  const [left] = db.messages.get(MESSAGE).metadata.steersLeft;
  assert.deepEqual([left.id, left.text, left.parts, left.given, left.media], [STEER, words.text, message.parts, undefined, undefined]);
  assert.equal((await steerWith(runs, message)).ok, false);
});
