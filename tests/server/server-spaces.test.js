import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { PROTOCOL_VERSION } from '../../server/protocol.js';
import { startFullStack } from '../helpers/full-stack.js';

// The spaces with the real server, the real database (every migration, in memory) and a model that is made up: a chat makes one, its background program runs by the clock, and somebody else gets a copy.

let stack;
let ada;
let bob;
// What the model does, one answer for each time it is asked: words, or calls of tools.
let script = [];
const calls = (...list) => [{ choices: [{ delta: { tool_calls: list.map(([name, args], index) => ({ index, id: `c${index}${Math.random().toString(36).slice(2, 7)}`, function: { name, arguments: JSON.stringify(args) } })) } }] }];
before(async () => {
  stack = await startFullStack({ appUrl: 'https://noureon.test', reply: (body) => (script.length ? script.shift()(body) : 'Done.') });
  [ada, bob] = [await stack.addPerson({ fullName: 'Ada' }), await stack.addPerson({ fullName: 'Bob' })];
}, { timeout: 120_000 });
after(() => stack?.close());

const ask = async (method, path, body, person = ada) => {
  const response = await fetch(`${stack.apiUrl}${path}`, { method, headers: { ...(person ? { authorization: `Bearer ${person.session.access_token}` } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  try { return { status: response.status, data: JSON.parse(text) }; } catch { return { status: response.status, text, type: response.headers.get('content-type') }; }
};
const rows = async (text, values) => (await stack.database.db.query(text, values)).rows;
const until = async (what, look, ms = 30_000) => { for (const end = Date.now() + ms; ;) { const found = await look(); if (found) return found; if (Date.now() > end) assert.fail(`waited for ${what}\n${stack.lines.slice(-8).join('\n')}`); await new Promise((resolve) => setTimeout(resolve, 60)); } };
const model = { provider: 'openrouter', id: 'test/model', info: { name: 'Test', provider: 'openrouter', id: 'openrouter-test', apiId: 'test/model' } };
const toolAnswers = (body) => body.messages.filter((message) => message.role === 'tool').map((message) => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content)));

const newChat = async (person = ada) => {
  const id = randomUUID();
  await stack.database.asUser(person.id).query('select public.upsert_workspace_conversations($1::jsonb)', [JSON.stringify([{ id, title: 'A chat', model: 'test/model', provider: 'openrouter', metadata: {}, created_at: new Date().toISOString() }])]);
  return id;
};
/** Says something in a chat and waits for the whole answer: { text, metadata }. */
const say = async (conversationId, text, parts = []) => {
  const assistantMessageId = randomUUID();
  const started = await ask('POST', '/v1/runs', {
    protocol: PROTOCOL_VERSION, clientVersion: '20.7.0', conversationId, assistantMessageId, sequence: 10, model,
    request: { systemInstruction: 'Be brief.', language: 'en', history: [], currentMessage: { parts: [...parts, { text }] } },
    tools: { webSearch: 'off', advanced: false, spaces: { timeZone: 'Asia/Taipei' } }, secrets: { providerKey: 'sk-secret-1' }
  });
  assert.ok([200, 201, 202].includes(started.status), JSON.stringify(started));
  return until('the answer', async () => (await rows("select parts->0->>'text' as text, metadata, status from public.workspace_messages where id = $1 and status in ('complete', 'error')", [assistantMessageId]))[0]);
};
const PAGE = '<!doctype html><html><head><title>Water</title></head><body><h1 id="n"></h1><script>document.getElementById("n").textContent = space.load("cups", 0);</script></body></html>';

test('a chat makes a space: the guide, a page that is put right, a background program that is tried, and the card under the answer', async () => {
  const chat = await newChat();
  const heard = [];
  script = [
    () => calls(['space_guide', { idea: 'water' }]),
    (body) => { heard.push(...toolAnswers(body)); return calls(['space_create', { name: 'Water', icon: '💧', html: PAGE.replace('space.load("cups", 0)', 'space.load("cups", 0'), job: "await space.append('hours', { at: Date.now(), cups: space.load('cups', 0) }); console.log('ran');", job_every_minutes: 60, data_json: '{"cups": 3}' }]); },
    (body) => { heard.push(toolAnswers(body).at(-1)); return calls(['space_edit', { what: 'the script', edits: [{ find: 'space.load("cups", 0;', replace: 'space.load("cups", 0);' }] }]); },
    (body) => { heard.push(toolAnswers(body).at(-1)); return 'Your space counts cups.'; }
  ];
  const answer = await say(chat, 'I want to make a space, the subject is water');
  assert.equal(answer.status, 'complete');
  assert.match(answer.text, /Your space counts cups\./);
  assert.match(heard[0], /HOW TO MAKE A SPACE/);
  assert.match(heard[1], /does not parse/, 'a page with a fault is kept, and the model is told where it is');
  assert.match(heard[2], /run once and works.*hours/s);
  assert.match(heard[2], /ran/);
  const [card] = answer.metadata.spaceUpdates;
  assert.deepEqual([card.name, card.icon, card.action], ['Water', '💧', 'create']);

  const opened = (await ask('GET', `/v1/spaces/${card.id}`)).data;
  assert.equal(opened.source, PAGE);
  assert.equal(opened.data.cups, 3);
  assert.equal(opened.data.hours.length, 1);
  assert.equal(opened.space.job.times.minutes, 60);
  assert.equal((await ask('GET', `/v1/spaces/${card.id}`, null, bob)).status, 404, 'nobody else reaches it');
  const [row] = await rows('select * from public.spaces where id = $1', [card.id]);
  assert.doesNotMatch(JSON.stringify(row), /sk-secret/);
  assert.equal(new Date(row.next_run_at).getUTCMinutes(), 0, 'every hour is on the hour');

  // The next message knows which space is meant, and can go back.
  script = [
    (body) => { heard.push(JSON.stringify(body.messages[0])); return calls(['space_edit', { what: 'black', edits: [{ find: '<body>', replace: '<body style="background:#000">' }], name: 'Cups' }]); },
    () => 'Black now.',
    () => calls(['space_undo', {}]),
    () => 'As before.'
  ];
  await say(chat, 'Make it black');
  assert.match(heard.at(-1), new RegExp(card.id));
  assert.match((await ask('GET', `/v1/spaces/${card.id}`)).data.source, /background:#000/);
  await say(chat, 'No, as it was');
  const back = (await ask('GET', `/v1/spaces/${card.id}`)).data;
  assert.equal(back.source, PAGE);
  assert.equal(back.space.name, 'Cups', 'only the page and the program go back');
  assert.deepEqual(stack.problems, []);
}, { timeout: 60_000 });

const makeSpace = async (args) => {
  const chat = await newChat();
  script = [() => calls(['space_create', { name: 'One', icon: '⭐', html: PAGE, ...args }]), () => 'Made.'];
  return { chat, id: (await say(chat, 'Make a space')).metadata.spaceUpdates[0].id };
};

test('the clock runs the background program; what fails again and again is stopped; a key that is missing is waited for', async () => {
  const { id } = await makeSpace({ job: "await space.append('n', 1); if (space.load('stop')) throw new Error('no more');", job_every_minutes: 5 });
  const due = () => rows("update public.spaces set next_run_at = now(), claimed_until = null where id = $1", [id]);
  await due();
  await until('the second run', async () => (await rows("select 1 from public.space_data where space_id = $1 and key = 'n' and jsonb_array_length(value) = 2", [id]))[0]);
  await ask('POST', `/v1/spaces/${id}/call`, { name: 'save', args: { key: 'stop', value: true } });
  await rows('update public.spaces set failures = 4 where id = $1', [id]);
  await due();
  await until('the end', async () => (await rows("select 1 from public.spaces where id = $1 and failures = 5", [id]))[0]);
  const { space } = (await ask('GET', `/v1/spaces/${id}/data`)).data;
  assert.equal(space.job.stopped, true);
  assert.equal(space.job.lastStatus, 'failed');
  assert.match(space.job.lastError, /no more/);
  assert.equal(space.job.nextRunAt, null);

  const other = await makeSpace({ job: "const u = await space.usage(); await space.save('used', u.opencode ? u.opencode.weekly.usedPercent : u.reason);", job_every_minutes: 60 });
  // (The model was OpenRouter's: its key says what is left there, so nothing is missing.)
  assert.deepEqual((await ask('GET', `/v1/spaces/${other.id}`)).data.space.needs, []);
}, { timeout: 60_000 });

test('the page of a space reads only the sites it named, and only what it said it uses', async () => {
  const { id } = await makeSpace({ sites: ['api.example.org'], uses: ['files'] });
  const call = async (name, args) => (await ask('POST', `/v1/spaces/${id}/call`, { name, args })).data;
  assert.match((await call('fetch', { url: 'https://evil.example.net/?q=secret' })).error.message, /did not name the site/);
  assert.match((await call('fetch', { url: 'http://127.0.0.1/' })).error.message, /did not name the site/);
  assert.match((await call('chats.list', {})).error.message, /did not say that it uses "chats"/);
  assert.match((await call('nothing', {})).error.message, /There is no "nothing"/);
});

test('every file of the person is there with what was said about it, and is found in words', async () => {
  const chat = await newChat();
  const hash = createHash('sha256').update('receipt').digest('hex');
  const path = `${ada.id}/${hash}`;
  stack.files.set(`user-assets/${path}`, { bytes: Buffer.from('receipt'), type: 'text/plain' });
  const at = new Date().toISOString();
  await stack.database.asUser(ada.id).query('select public.upsert_workspace_messages($1::jsonb)', [JSON.stringify([
    { id: randomUUID(), conversation_id: chat, role: 'user', parts: [{ inlineData: { mimeType: 'text/plain', name: 'scan01.txt', size: 7, data: { __astraCloudAsset: { path, mimeType: 'text/plain', encoding: 'base64' } } } }, { text: 'what is this' }], sequence: 1, created_at: at, updated_at: at, status: 'complete' },
    { id: randomUUID(), conversation_id: chat, role: 'model', parts: [{ text: 'It is the receipt of a coffee machine.' }], sequence: 2, created_at: at, updated_at: at, status: 'complete' }
  ])]);
  const { id } = await makeSpace({ uses: ['files', 'model'] });
  const call = async (name, args, secrets) => (await ask('POST', `/v1/spaces/${id}/call`, { name, args, secrets })).data.value;
  const [file] = await call('files.list', { kind: 'document' });
  assert.deepEqual([file.id, file.name, file.source, file.chatId], [hash, 'scan01.txt', 'sent', chat]);
  assert.match(file.note, /what is this.*coffee machine/);
  assert.equal(await call('files.text', { id: hash }), 'receipt');
  script = [(body) => { assert.match(JSON.stringify(body.messages), /coffee machine/); return '[0]'; }];
  assert.deepEqual((await call('files.find', { words: 'the bill for the coffee maker' }, { providerKey: 'sk-secret-1' })).map((found) => found.id), [hash]);
  assert.equal((await ask('GET', `/v1/spaces/${id}/files/${hash}`)).text, 'receipt');
  assert.equal((await ask('GET', `/v1/spaces/${id}/files/${hash}`, null, bob)).status, 404);

  // Shared without what is private: the page alone. With it: a snapshot, which what is added later does not reach.
  await call('save', { key: 'plan', value: 'secret plan' });
  assert.deepEqual((({ data, files, uses, isPrivate, error }) => ({ data, files, uses, isPrivate, ...(error ? { error } : {}) }))((await ask('GET', `/v1/spaces/${id}/share`)).data), { data: 1, files: 1, uses: ['files'], isPrivate: true });
  const bare = (await ask('POST', `/v1/spaces/${id}/share`, { withPrivate: false })).data.code;
  const full = (await ask('POST', `/v1/spaces/${id}/share`, { withPrivate: true })).data;
  assert.deepEqual([full.files, full.left], [1, 0]);
  await call('save', { key: 'plan', value: 'changed later' });
  const seen = (await ask('GET', `/v1/shared-spaces/${bare}`, null, null)).data;
  assert.deepEqual([seen.data, seen.files, seen.withPrivate, seen.owner], [{}, [], false, 'Ada']);
  assert.doesNotMatch(JSON.stringify(seen), /secret plan|scan01/);
  assert.equal((await ask('GET', `/v1/shared-spaces/${full.code}`, null, null)).data.data.plan, 'secret plan');
  // The rounds that clear the public bucket leave the files of a shared space alone as long as its link is there.
  const folder = (await rows('select share_id from public.space_shares where code = $1', [full.code]))[0].share_id;
  const orphans = async () => (await rows('select name from public.orphan_shared_assets(100)')).map((row) => row.name);
  await rows("insert into storage.objects (bucket_id, name, metadata) values ('shared-assets', $1, '{\"size\": 10}'::jsonb)", [`${folder}/${'b'.repeat(64)}`]);
  assert.deepEqual(await orphans(), []);
  assert.equal((await ask('GET', `/v1/shared-spaces/${full.code}`)).data.mine, true);

  const added = await ask('POST', `/v1/shared-spaces/${full.code}/add`, { model, request: { language: 'en' }, tools: {}, timeZone: 'Europe/Paris' }, bob);
  assert.equal(added.status, 201, JSON.stringify(added.data));
  assert.equal(added.data.space.granted, true, 'it shows the files that came with it, not his');
  const his = `/v1/spaces/${added.data.space.id}`;
  assert.equal((await ask('GET', his, null, bob)).data.data.plan, 'secret plan');
  assert.deepEqual((await ask('POST', `${his}/call`, { name: 'files.list', args: {} }, bob)).data.value.map((one) => one.name), ['scan01.txt']);
  assert.ok(stack.files.has(`user-assets/${bob.id}/${hash}`), 'the file is his own now');
  assert.equal((await ask('POST', `/v1/shared-spaces/${bare}/add`, { model, timeZone: 'UTC' }, bob)).data.error.reason ?? 'owned', 'owned');
  await ask('DELETE', `/v1/shared-spaces/${full.code}`);
  assert.equal((await ask('GET', `/v1/shared-spaces/${full.code}`, null, null)).status, 404);
  assert.equal([...stack.files.keys()].filter((key) => key.startsWith('shared-assets/')).length, 0, 'its copies are gone');
  assert.deepEqual(await orphans(), [`${folder}/${'b'.repeat(64)}`]);
  await rows("delete from storage.objects where bucket_id = 'shared-assets'");
  assert.equal((await ask('GET', his, null, bob)).status, 200, 'what he added stays');

  // One that comes without the files shows those of its new owner, who is asked first.
  const cleo = await stack.addPerson();
  const theirs = (await ask('POST', `/v1/shared-spaces/${bare}/add`, { model, timeZone: 'UTC' }, cleo)).data.space;
  assert.equal(theirs.granted, false);
  assert.match((await ask('POST', `/v1/spaces/${theirs.id}/call`, { name: 'files.list', args: {} }, cleo)).data.error.message, /has not allowed/);
  await ask('POST', `/v1/spaces/${theirs.id}/grant`, null, cleo);
  assert.deepEqual((await ask('POST', `/v1/spaces/${theirs.id}/call`, { name: 'files.list', args: {} }, cleo)).data.value, []);
}, { timeout: 60_000 });
