import assert from 'node:assert/strict';
import test from 'node:test';

import { COUNCIL_CHECKPOINT_VERSION, executeCouncil } from '../../server/council-run.js';
import { ReplyError, scrubMessage } from '../../server/executor.js';
import { PROTOCOL_VERSION } from '../../server/protocol.js';
import { validateRunSpec } from '../../server/run-spec.js';
import { MODELS } from '../../src/app/runtime/shell/model-registry.js';
import { liftSandboxRunBlock } from '../../src/shared/run-record/sandbox-run-block.js';

// The text of a message after the record at its head (the council's line and timeline, its sources).
const bodyOf = (text) => liftSandboxRunBlock(text).text;

const KEYS = { openrouter: 'sk-or-secret-value', nvidia: 'nv-secret-value' };
const TAVILY = 'tvly-secret-value';
const byId = (id) => JSON.parse(JSON.stringify(MODELS.find((model) => model.id === id)));
const entry = (id) => { const model = byId(id); return { provider: model.provider, id: model.id, info: model }; };
const MEMBER_A = 'anthropic/claude-haiku-5.5';
const MEMBER_B = 'nvidia/z-ai/glm-5.3-flash';
const SYNTH = 'anthropic/claude-sonnet-5.6';

const rawSpec = ({ mode = 'consensus', search = false, history = [{ role: 'user', parts: [{ text: 'Earlier question' }] }, { role: 'model', parts: [{ text: 'Earlier answer' }] }], participants = [MEMBER_A, MEMBER_B], keys = KEYS } = {}) => ({
  protocol: PROTOCOL_VERSION,
  kind: 'council',
  clientVersion: '17.11.0',
  conversationId: '123e4567-e89b-12d3-a456-426614174000',
  assistantMessageId: '223e4567-e89b-12d3-a456-426614174001',
  sequence: 3,
  council: { mode, showRawResponses: true, showComparisonTable: true, participants: participants.map(entry), synthesizer: entry(SYNTH) },
  request: {
    history,
    currentMessage: { parts: [{ text: 'Compare the latest pricing of Vercel plans' }] },
    systemInstructions: { participant: 'SYS-MEMBER', deliberation: 'SYS-DELIB', synthesis: 'SYS-SYNTH' },
    language: 'en'
  },
  tools: { webSearch: search ? 'on' : 'off', searchProvider: 'tavily', searchDepth: 'basic' },
  secrets: { keys, ...(search ? { searchKey: TAVILY } : {}) }
});
const specFor = (options) => {
  const result = validateRunSpec(rawSpec(options));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result;
};
const secretsOf = (options) => specFor(options).spec.secrets;

const sseText = (text) => `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`;
const streaming = (text) => new Response(sseText(text), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
const idOf = (body) => String(body.model || '');
const isRewrite = (body) => /You write the web search query/.test(JSON.stringify(body.messages));

// One world: the providers and the search service. `answer(model, body, options)` may be replaced for a model that fails, hangs or breaks.
const world = ({ answer = null, searchResults = [{ title: 'Vercel Pro', url: 'https://vercel.com/pricing', content: 'Pro is $20 a month.' }] } = {}) => {
  const requests = [];
  const fetchImpl = async (url, options) => {
    if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const address = String(url);
    const body = options.body ? JSON.parse(options.body) : {};
    requests.push({ url: address, headers: options.headers, body, model: idOf(body) });
    if (address.includes('api.tavily.com')) return new Response(JSON.stringify({ results: searchResults }), { status: 200 });
    if (isRewrite(body)) return streaming('Vercel plans price');
    if (answer) {
      const custom = await answer({ model: idOf(body), body, options, address });
      if (custom) return custom;
    }
    const model = idOf(body);
    return streaming(model.includes('sonnet') ? 'SYNTH-ANSWER' : `ANSWER of ${model}`);
  };
  return { requests, fetchImpl };
};
const modelCalls = (requests) => requests.filter((request) => !request.url.includes('tavily') && !isRewrite(request.body));
const onlyModel = (requests, fragment) => modelCalls(requests).filter((request) => request.model.includes(fragment));

test('a council: the members answer with the key of their own provider, the synthesizer writes the answer, and the pages are shown every step', async () => {
  const w = world();
  const live = [];
  const updates = [];
  const result = await executeCouncil({ ...specFor(), secrets: secretsOf(), fetchImpl: w.fetchImpl, onLive: (event) => live.push(event), onUpdate: (parts) => updates.push(parts[0].text) });
  assert.equal(result.status, 'done');
  assert.match(bodyOf(result.parts[0].text), /^SYNTH-ANSWER/);
  assert.match(result.parts[0].text, /ANSWER of anthropic\/claude-haiku-5\.5/, 'the answers of the first round are in the block the council adds');
  const record = liftSandboxRunBlock(result.parts[0].text).run.council;
  assert.deepEqual(record.members.map((member) => [member.name, member.status]), [['Claude Haiku 5.5', 'done'], ['NVIDIA GLM-5.3 Flash', 'done']], 'the message keeps the council\'s line and timeline');
  assert.deepEqual(record.stages.map((stage) => stage.key), ['firstRound', 'synthesis']);

  const [a] = onlyModel(w.requests, 'haiku');
  const [b] = onlyModel(w.requests, 'glm');
  const [s] = onlyModel(w.requests, 'sonnet');
  assert.equal(a.headers.Authorization, `Bearer ${KEYS.openrouter}`);
  assert.equal(b.headers.Authorization, `Bearer ${KEYS.nvidia}`, 'a member of another provider gets that provider\'s key');
  assert.equal(s.headers.Authorization, `Bearer ${KEYS.openrouter}`);
  assert.match(JSON.stringify(a.body.messages), /SYS-MEMBER/, 'each kind of call is told what the page put together for it');
  assert.match(JSON.stringify(s.body.messages), /SYS-SYNTH/);
  assert.match(JSON.stringify(a.body.messages), /Earlier answer/, 'the members see the conversation');

  const stages = live.filter((event) => event.cs).map((event) => event.cs.stage);
  assert.deepEqual([...new Set(stages)], ['firstRound', 'synthesis', 'completed']);
  const last = live.filter((event) => event.cs).at(-1).cs;
  assert.deepEqual(last.modelStates.map((state) => state.status), ['done', 'done']);
  assert.equal(live.filter((event) => typeof event.a === 'string').map((event) => event.a).join(''), bodyOf(result.parts[0].text), 'the pages that watch are given the whole text, the council\'s blocks included');
  assert.ok(updates.length > 0 && updates.at(-1).startsWith('SYNTH-ANSWER'), 'the message is written as the synthesis comes');
  assert.equal(JSON.stringify(live).includes(KEYS.openrouter), false, 'no key reaches the pages');
});

const sse = (...objects) => `${objects.map((object) => `data: ${JSON.stringify(object)}\n\n`).join('')}data: [DONE]\n\n`;
const toolCall = (id, name, args) => ({ choices: [{ delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }] });
const offered = (body) => (body.tools || []).map((tool) => tool.function?.name || tool.name);
// A member that searches once by itself (when it has the tool), then answers citing the first page it was given.
const searchingMembers = ({ model, body }) => {
  if (model.includes('sonnet')) return streaming('SYNTH-ANSWER [1]');
  const sent = JSON.stringify(body.messages);
  if (offered(body).includes('web_search') && !sent.includes('Results for')) return new Response(sse(toolCall('c1', 'web_search', { query: `price ${model}` })), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  return streaming(`ANSWER of ${model} [1]`);
};

test('in a deliberation every member is asked again; each searches by itself with the council\'s key, and the pages keep one numbering and come with the message', async () => {
  const w = world({ answer: searchingMembers });
  const checkpoints = [];
  const live = [];
  const result = await executeCouncil({ ...specFor({ mode: 'deliberation', search: true }), secrets: secretsOf({ mode: 'deliberation', search: true }), fetchImpl: w.fetchImpl, onLive: (event) => live.push(event), onCheckpoint: async (checkpoint) => { checkpoints.push(checkpoint); } });
  assert.equal(result.status, 'done');
  assert.ok(onlyModel(w.requests, 'haiku').length >= 2, 'a first and a second round');
  const searches = w.requests.filter((request) => request.url.includes('tavily'));
  assert.ok(searches.length >= 2, 'each member searched by itself');
  assert.ok(searches.every((request) => request.headers.Authorization === `Bearer ${TAVILY}`));
  assert.match(result.parts[0].text, /^```noureon-run\n\{[^\n]*"sources":\[\{[^\n]*https:\/\/vercel\.com\/pricing[^\n]*\}\n```\n\nSYNTH-ANSWER \[1\]/, 'the pages are the message\'s sources, so [1] is a link');
  const synthesis = onlyModel(w.requests, 'sonnet')[0];
  assert.match(JSON.stringify(synthesis.body.messages), /\[1\] Vercel Pro — https:\/\/vercel\.com\/pricing/, 'the synthesizer is told the numbers');
  assert.equal(checkpoints.at(-1).version, COUNCIL_CHECKPOINT_VERSION);
  assert.equal(checkpoints.at(-1).sources[0].url, 'https://vercel.com/pricing');
  const member = live.filter((event) => event.cs).at(-1).cs.modelStates[0];
  assert.ok(member.counts.search >= 1, 'the page is told what each member did');
  assert.equal(JSON.stringify(live).includes(TAVILY), false);
});

test('a council taken up again does not ask the members that had answered, and keeps the numbers of their pages', async () => {
  const first = world({ answer: searchingMembers });
  const checkpoints = [];
  await executeCouncil({ ...specFor({ search: true }), secrets: secretsOf({ search: true }), fetchImpl: first.fetchImpl, onCheckpoint: async (checkpoint) => { checkpoints.push(checkpoint); } });
  const again = world({ answer: searchingMembers });
  const result = await executeCouncil({ ...specFor({ search: true }), secrets: secretsOf({ search: true }), resume: checkpoints.at(-1), fetchImpl: again.fetchImpl });
  assert.deepEqual(modelCalls(again.requests).map((request) => request.model), [SYNTH], 'only the synthesis is made again');
  assert.equal(again.requests.filter((request) => request.url.includes('tavily')).length, 0);
  assert.match(result.parts[0].text, /"url":"https:\/\/vercel\.com\/pricing","n":1/);
  const older = world({ answer: searchingMembers });
  await executeCouncil({ ...specFor({ search: true }), secrets: secretsOf({ search: true }), resume: { ...checkpoints.at(-1), version: 1 }, fetchImpl: older.fetchImpl });
  assert.ok(onlyModel(older.requests, 'haiku').length >= 1, 'a checkpoint of the older kind is not taken up');
});

test('the members may load the person\'s skills and read the connectors, only the tools that read and need no asking; the write tools are not theirs', async () => {
  const linear = { id: 'linear', name: 'Linear', tools: [
    { name: 'list_issues', description: 'Lists issues.', inputSchema: { type: 'object' }, kind: 'read', state: 'allow' },
    { name: 'get_issue', description: 'Gets an issue.', inputSchema: { type: 'object' }, kind: 'read', state: 'ask' },
    { name: 'create_issue', description: 'Creates an issue.', inputSchema: { type: 'object' }, kind: 'write', state: 'allow' }
  ] };
  const calls = [];
  const connectors = {
    forRun: async () => [JSON.parse(JSON.stringify(linear))],
    clientFor: () => ({ callTool: async (name) => { calls.push(name); return { text: 'ENG-1 open', isError: false, images: 0 }; }, close: async () => {} })
  };
  const skills = { body: async (userId, name) => ({ name, body: 'Answer in a table.' }) };
  const raw = rawSpec();
  raw.tools.skills = [{ name: 'tables', description: 'Answers as tables.' }];
  raw.tools.connectors = true;
  const checked = validateRunSpec(raw);
  assert.equal(checked.ok, true, JSON.stringify(checked.errors));
  assert.deepEqual(checked.spec.tools.skills.map((skill) => skill.name), ['tables']);
  assert.equal(checked.spec.tools.connectors, true);
  let haikuRound = 0;
  const w = world({
    answer: ({ model, body }) => {
      if (!model.includes('haiku')) return null;
      haikuRound += 1;
      if (haikuRound === 1) {
        assert.deepEqual(offered(body).sort(), ['connector_call', 'connector_tools', 'load_skill'], 'no search (it is off), the skill loader and the connector tools');
        assert.match(JSON.stringify(body.messages), /linear: Linear; tools: list_issues\b(?!, get_issue)(?!.*create_issue)/);
        return new Response(sse(toolCall('c1', 'connector_call', { connector: 'linear', tool: 'list_issues', arguments_json: '{}' })), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      return streaming('ANSWER of haiku');
    }
  });
  const result = await executeCouncil({ ...checked, secrets: checked.spec.secrets, userId: 'user-1', skills, connectors, fetchImpl: w.fetchImpl });
  assert.equal(result.status, 'done');
  assert.deepEqual(calls, ['list_issues']);
  assert.match(JSON.stringify(onlyModel(w.requests, 'haiku').at(-1).body.messages), /ENG-1 open/);
});

test('a member that fails does not end the council; a member that never answers runs out of time and is told as a failure', async () => {
  const failing = world({ answer: async ({ model }) => (model.includes('glm') ? new Response(JSON.stringify({ error: { message: `Rate limited for ${KEYS.nvidia}` } }), { status: 429 }) : null) });
  const one = await executeCouncil({ ...specFor(), secrets: secretsOf(), fetchImpl: failing.fetchImpl, retryDelayMs: 1 });
  assert.equal(one.status, 'done');
  assert.match(one.parts[0].text, /SYNTH-ANSWER/);
  assert.equal(one.parts[0].text.includes(KEYS.nvidia), false, 'the key is not in what is written');
  assert.equal(onlyModel(failing.requests, 'glm').length, 2, 'one more try');

  const hanging = world({
    answer: ({ model, options }) => (model.includes('glm')
      ? new Promise((_, reject) => options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
      : null)
  });
  const started = Date.now();
  const two = await executeCouncil({ ...specFor(), secrets: secretsOf(), fetchImpl: hanging.fetchImpl, callTimeoutMs: 60, retryDelayMs: 1 });
  assert.ok(Date.now() - started < 3000, 'the council did not wait for it');
  assert.equal(two.status, 'done');
  assert.match(two.parts[0].text, /did not answer within/);
  assert.equal(onlyModel(hanging.requests, 'glm').length, 1, 'a call that ran out of time is not tried again');
});

test('when every member fails the reply fails with their message, and no key is in it', async () => {
  const w = world({ answer: async ({ model }) => (model.includes('sonnet') ? null : new Response(JSON.stringify({ error: { message: `Bad key ${KEYS.openrouter} ${KEYS.nvidia}` } }), { status: 401 })) });
  await assert.rejects(
    () => executeCouncil({ ...specFor(), secrets: secretsOf(), fetchImpl: w.fetchImpl, retryDelayMs: 1 }),
    (error) => error instanceof ReplyError && error.code === 'provider_error' && !error.message.includes(KEYS.openrouter) && !error.message.includes(KEYS.nvidia)
  );
});

test('a synthesis that broke after it began is not tried again (the words would be written twice); the council gives the members\' answers instead', async () => {
  const w = world({
    answer: async ({ model }) => (model.includes('sonnet')
      ? new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'HALF-' } }] })}\n\n`)); setTimeout(() => controller.error(new Error('stream broke')), 10); } }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
      : null)
  });
  const live = [];
  const result = await executeCouncil({ ...specFor(), secrets: secretsOf(), fetchImpl: w.fetchImpl, retryDelayMs: 1, onLive: (event) => live.push(event) });
  assert.equal(onlyModel(w.requests, 'sonnet').length, 1, 'one call to the synthesizer');
  assert.equal(result.status, 'done');
  assert.match(result.parts[0].text, /ANSWER of anthropic\/claude-haiku-5\.5/, 'what the members said, as the council does when the synthesis fails');
});

test('a council taken up after a restart does not ask the models (or the search) again; only the synthesis is made again', async () => {
  const first = world();
  const checkpoints = [];
  const options = { mode: 'deliberation', search: true };
  await executeCouncil({ ...specFor(options), secrets: secretsOf(options), fetchImpl: first.fetchImpl, onCheckpoint: async (checkpoint) => { checkpoints.push(checkpoint); } });
  assert.ok(checkpoints.length >= 4, 'saved as the calls finished');
  const last = checkpoints.at(-1);
  assert.equal(last.version, COUNCIL_CHECKPOINT_VERSION);
  assert.equal(last.kind, 'council');
  assert.equal(JSON.stringify(last).includes(KEYS.openrouter), false, 'a checkpoint never holds a key');
  const memoed = Object.keys(last.memo).length;

  const again = world();
  const result = await executeCouncil({ ...specFor(options), secrets: secretsOf(options), resume: last, fetchImpl: again.fetchImpl });
  assert.equal(result.status, 'done');
  assert.equal(onlyModel(again.requests, 'haiku').length, 0, 'the members are not asked again');
  assert.equal(onlyModel(again.requests, 'glm').length, 0);
  assert.equal(again.requests.filter((request) => request.url.includes('tavily')).length, 0, 'nor the search');
  assert.equal(onlyModel(again.requests, 'sonnet').length, 1, 'the synthesis is made again');
  assert.match(bodyOf(result.parts[0].text), /^SYNTH-ANSWER/);
  assert.ok(memoed >= 5);
});

test('a stop keeps what the synthesis had written, and a stop before it leaves nothing', async () => {
  const controller = new AbortController();
  const w = world({
    answer: async ({ model, options }) => (model.includes('sonnet')
      ? new Response(new ReadableStream({
        async start(stream) {
          stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] })}\n\n`));
          await new Promise((resolve) => setTimeout(resolve, 30));
          if (options.signal?.aborted) { stream.error(new DOMException('Aborted', 'AbortError')); return; }
          stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'world' } }] })}\n\ndata: [DONE]\n\n`));
          stream.close();
        }
      }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
      : null)
  });
  const result = await executeCouncil({ ...specFor(), secrets: secretsOf(), signal: controller.signal, fetchImpl: w.fetchImpl, onUpdate: () => controller.abort() });
  assert.equal(result.status, 'stopped');
  assert.equal(bodyOf(result.parts[0].text), 'Hello ');

  const early = new AbortController();
  early.abort();
  const none = await executeCouncil({ ...specFor(), secrets: secretsOf(), signal: early.signal, fetchImpl: world().fetchImpl });
  assert.equal(none.status, 'stopped');
  assert.equal(none.parts[0].text, '');
});

test('a request for a council is checked: models, keys of their providers, search key, and what may be in it', () => {
  const places = (input) => validateRunSpec(input).errors.map((error) => error.path).join(' ');
  assert.equal(validateRunSpec(rawSpec()).ok, true);
  const accepted = validateRunSpec(rawSpec({ search: true })).spec;
  assert.equal(accepted.model.id, SYNTH, 'the model recorded with the run is the synthesizer\'s');
  assert.equal(accepted.tools.advanced, false);
  assert.deepEqual(Object.keys(accepted.secrets.keys).sort(), ['nvidia', 'openrouter']);

  assert.match(places(rawSpec({ keys: { openrouter: KEYS.openrouter } })), /secrets\.keys\.nvidia/, 'a model whose provider has no key');
  const oneMember = rawSpec(); oneMember.council.participants = oneMember.council.participants.slice(0, 1);
  assert.match(places(oneMember), /council\.participants/);
  const six = rawSpec(); six.council.participants = Array.from({ length: 6 }, (_, index) => ({ ...entry(MEMBER_A), id: `m${index}` }));
  assert.match(places(six), /council\.participants/);
  const twice = rawSpec(); twice.council.participants = [entry(MEMBER_A), entry(MEMBER_A)];
  assert.match(places(twice), /council\.participants/);
  const noSearchKey = rawSpec({ search: true }); delete noSearchKey.secrets.searchKey;
  assert.equal(validateRunSpec(noSearchKey).ok, true, 'without a search key the members answer without searching (Gemini searches with Google)');
  const badSkills = rawSpec(); badSkills.tools.skills = [{ name: 'Not A Name', description: 'x' }]; badSkills.tools.connectors = 'yes';
  assert.match(places(badSkills), /tools\.skills\[0\]/);
  assert.match(places(badSkills), /tools\.connectors/);
  const badMode = rawSpec(); badMode.council.mode = 'vote';
  assert.match(places(badMode), /council\.mode/);
  const extra = rawSpec(); extra.secrets.other = 'x'; extra.tools.advanced = true; extra.council.extra = 1;
  assert.match(places(extra), /secrets\.other/);
  assert.match(places(extra), /tools\.advanced/);
  assert.match(places(extra), /council\.extra/);
  const noInstructions = rawSpec(); delete noInstructions.request.systemInstructions.synthesis;
  assert.match(places(noInstructions), /request\.systemInstructions\.synthesis/);
  const unknownProvider = rawSpec(); unknownProvider.council.synthesizer.provider = 'acme';
  assert.match(places(unknownProvider), /council\.synthesizer\.provider/);
});

test('a key is hidden from a message wherever it sits in the secrets', () => {
  const secrets = { keys: { openrouter: 'sk-or-secret-value', nvidia: 'nv-secret-value' }, searchKey: 'tvly-secret-value' };
  const text = scrubMessage('failed with sk-or-secret-value and nv-secret-value and tvly-secret-value', secrets);
  assert.equal(/secret-value/.test(text), false);
  assert.match(text, /\[hidden\]/);
});

// ----- a model leaving the council

const OPUS = 'anthropic/claude-opus-5.6';
const threeModels = { participants: [MEMBER_A, MEMBER_B, OPUS] };
const hangUntilStopped = (fragment) => ({ model, options }) => (model.includes(fragment)
  ? new Promise((_, reject) => options.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
  : null);
const until = async (condition) => {
  for (let index = 0; index < 200 && !condition(); index += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(condition(), 'it did not come about in time');
};

test('a person lets a model leave the council: it stops, the others go on, and the page is told', async () => {
  const w = world({ answer: hangUntilStopped('haiku') });
  const control = {};
  const live = [];
  const checkpoints = [];
  const done = executeCouncil({ ...specFor(threeModels), secrets: secretsOf(threeModels), fetchImpl: w.fetchImpl, control, onLive: (event) => live.push(event), onCheckpoint: async (checkpoint) => { checkpoints.push(checkpoint); } });
  await until(() => onlyModel(w.requests, 'haiku').length === 1);
  await until(() => live.some((event) => event.cs?.modelStates?.some((state) => state.status === 'running')));
  const running = live.filter((event) => event.cs).at(-1).cs.modelStates.find((state) => state.modelId === MEMBER_A);
  assert.equal(running.canExit, true, 'the page is told which models may leave');
  assert.equal(control.exit(MEMBER_A), true);
  const result = await done;
  assert.equal(result.status, 'done');
  const states = live.filter((event) => event.cs).at(-1).cs.modelStates;
  assert.equal(states.find((state) => state.modelId === MEMBER_A).status, 'exited');
  assert.equal(states.find((state) => state.modelId === MEMBER_B).status, 'done');
  assert.doesNotMatch(result.parts[0].text, /ANSWER of anthropic\/claude-haiku/, 'its answer is not in the council');
  assert.match(result.parts[0].text, /ANSWER of z-ai\/glm/);
  assert.equal(onlyModel(w.requests, 'haiku').length, 1, 'it was not asked again');
  assert.deepEqual(checkpoints.at(-1).exited, [MEMBER_A], 'kept with the checkpoint');
  assert.equal(JSON.stringify(live).includes(KEYS.openrouter), false);
});

test('a request to let a model leave that cannot be done is told so, and one before the council has begun has nobody to go to', async () => {
  const w = world({ answer: hangUntilStopped('haiku') });
  const control = {};
  assert.equal(control.exit?.('x') ?? false, false);
  const done = executeCouncil({ ...specFor(), secrets: secretsOf(), fetchImpl: w.fetchImpl, control, callTimeoutMs: 80, retryDelayMs: 1 });
  assert.equal(control.exit(MEMBER_A), false, 'before the first report');
  await until(() => onlyModel(w.requests, 'haiku').length === 1);
  assert.equal(control.exit(MEMBER_A), false, 'two models: neither may leave (two have to stay)');
  assert.equal(control.exit('not-a-model'), false);
  await done;
});

test('a council taken up after a restart does not ask the models that had left', async () => {
  const first = world();
  const checkpoints = [];
  await executeCouncil({ ...specFor(threeModels), secrets: secretsOf(threeModels), resume: { version: COUNCIL_CHECKPOINT_VERSION, kind: 'council', memo: {}, exited: [MEMBER_A] }, fetchImpl: first.fetchImpl, onCheckpoint: async (checkpoint) => { checkpoints.push(checkpoint); } });
  assert.equal(onlyModel(first.requests, 'haiku').length, 0, 'the model that had left is not asked');
  assert.equal(onlyModel(first.requests, 'glm').length, 1);
  assert.deepEqual(checkpoints.at(-1).exited, [MEMBER_A], 'and it stays out of the next checkpoint');
});

// ----- the synthesis, made as a reply

test('the synthesizer acts as a reply does: it may change things through a connector (the person is asked first), and the message keeps its steps and the members\' pages', async () => {
  const linear = { id: 'linear', name: 'Linear', tools: [
    { name: 'list_issues', description: 'Lists issues.', inputSchema: { type: 'object' }, kind: 'read', state: 'allow' },
    { name: 'create_issue', description: 'Creates an issue.', inputSchema: { type: 'object', properties: { title: { type: 'string' } } }, kind: 'write', state: 'ask' }
  ] };
  const calls = [];
  const connectors = {
    forRun: async () => [JSON.parse(JSON.stringify(linear))],
    clientFor: () => ({ callTool: async (name, args) => { calls.push([name, args]); return { text: 'created ENG-7', isError: false, images: 0 }; }, close: async () => {} }),
    setPermissions: async () => {}
  };
  const raw = rawSpec({ search: true });
  raw.tools.connectors = true;
  raw.tools.synthesis = { advanced: false };
  const checked = validateRunSpec(raw);
  assert.equal(checked.ok, true, JSON.stringify(checked.errors));
  let synthRound = 0;
  const memberOffers = [];
  const w = world({
    answer: async ({ model, body }) => {
      if (!model.includes('sonnet')) {
        memberOffers.push(offered(body));
        return searchingMembers({ model, body });
      }
      synthRound += 1;
      if (synthRound === 1) {
        assert.ok(offered(body).includes('connector_call'), 'the synthesizer has the connectors');
        assert.equal(offered(body).includes('web_search'), false, 'and searches nothing: the members did');
        return new Response(sse(toolCall('s1', 'connector_call', { connector: 'linear', tool: 'create_issue', arguments_json: '{"title":"Pricing"}' })), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      return streaming('Filed ENG-7 [1].');
    }
  });
  const connectorControl = { answer: null };
  const live = [];
  const result = await executeCouncil({
    ...checked,
    secrets: checked.spec.secrets,
    userId: 'user-1',
    connectors,
    connectorControl,
    fetchImpl: w.fetchImpl,
    onLive: (event) => {
      live.push(event);
      if (event.ev?.event === 'ask') setImmediate(() => connectorControl.answer(event.ev.id, 'once'));
    }
  });
  assert.equal(result.status, 'done');
  assert.deepEqual(calls, [['create_issue', { title: 'Pricing' }]], 'the write tool ran, once the person said yes');
  assert.ok(memberOffers.length >= 2, 'the members answered (they read only)');
  const head = result.parts[0].text.split('\n')[1];
  const record = JSON.parse(head);
  assert.deepEqual(record.connectors, ['Linear']);
  assert.equal(record.sources[0].url, 'https://vercel.com/pricing', 'the members\' pages are the sources of the synthesis');
  assert.match(result.parts[0].text, /Filed ENG-7 \[1\]\./);
  assert.match(result.parts[0].text, /<details class="council-collapse">/, 'the council\'s record of the answers follows');
  assert.ok(live.some((event) => event.ev?.type === 'connector'), 'the pages see the synthesizer\'s steps');
  const synthesisRequest = onlyModel(w.requests, 'sonnet')[0];
  assert.match(JSON.stringify(synthesisRequest.body.messages), /SYS-SYNTH/, 'what the page put together for the synthesis');
  assert.match(JSON.stringify(synthesisRequest.body.messages), /council synthesizer/);
  assert.equal(synthesisRequest.headers.Authorization, `Bearer ${KEYS.openrouter}`);
  assert.equal(result.toolCalls, 1);
});

test('a synthesis asked to use Python where the server has none is made without it, and a stop while it writes keeps what it wrote', async () => {
  const raw = rawSpec();
  raw.tools.synthesis = { advanced: true, designs: { deck: 'auto', document: 'auto' } };
  const checked = validateRunSpec(raw);
  assert.equal(checked.ok, true, JSON.stringify(checked.errors));
  const plain = await executeCouncil({ ...checked, secrets: checked.spec.secrets, fetchImpl: world().fetchImpl });
  assert.equal(plain.status, 'done');
  assert.match(bodyOf(plain.parts[0].text), /^SYNTH-ANSWER/);

  const controller = new AbortController();
  const stopping = world({
    answer: ({ model, options }) => {
      if (!model.includes('sonnet')) return null;
      const encoder = new TextEncoder();
      return new Response(new ReadableStream({
        start(stream) {
          stream.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Half of it' } }] })}\n\n`));
          setTimeout(() => controller.abort(), 20);
          options.signal?.addEventListener('abort', () => stream.error(new DOMException('Aborted', 'AbortError')));
        }
      }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
  });
  const stopped = await executeCouncil({ ...checked, secrets: checked.spec.secrets, signal: controller.signal, fetchImpl: stopping.fetchImpl });
  assert.equal(stopped.status, 'stopped');
  assert.match(stopped.parts[0].text, /Half of it/);
});

test('a synthesis with the visual check gives the run manager what the check needs (the synthesis\'s request and its key), with Python or without', async () => {
  for (const advanced of [false, true]) {
    const raw = rawSpec();
    raw.tools.synthesis = { advanced, visionCheck: { deckDesign: 'swiss', advanced } };
    const checked = validateRunSpec(raw);
    assert.equal(checked.ok, true, JSON.stringify(checked.errors));
    assert.deepEqual(checked.spec.tools.synthesis.visionCheck, { deckDesign: 'swiss', advanced });
    const result = await executeCouncil({ ...checked, secrets: checked.spec.secrets, fetchImpl: world().fetchImpl });
    assert.equal(result.visionSource.spec.model.id, SYNTH);
    assert.deepEqual(result.visionSource.spec.tools.visionCheck, { deckDesign: 'swiss', advanced: false }, 'no sandbox here: the check without Python');
    assert.equal(result.visionSource.secrets.providerKey, KEYS.openrouter);
    assert.equal(result.visionSource.spec.assistantMessageId, checked.spec.assistantMessageId);
  }
  const plain = await executeCouncil({ ...specFor(), secrets: secretsOf(), fetchImpl: world().fetchImpl });
  assert.equal(plain.visionSource, undefined);
});

test('the members look into the files of the project the chat is in, read-only; only a member that can see pictures can look at them; the synthesizer is not given them', async () => {
  const HASH = 'a'.repeat(64);
  const projectFiles = { vector: { provider: 'gemini' }, entries: [{ id: 's1', name: 'plan.md', size: 60, text: 'The Hsinchu office opens in March with ten people.' }], media: [{ id: 'p1', name: 'office.png', kind: 'image', size: 90, fileHash: HASH, mimeType: 'image/png', attached: false }] };
  const raw = rawSpec({ participants: [MEMBER_A, 'nvidia/nemotron-3-ultra-550b-a55b:free'] });
  raw.tools.projectFiles = projectFiles;
  raw.secrets.embeddingKey = 'g-key';
  const checked = validateRunSpec(raw);
  assert.equal(checked.ok, true, JSON.stringify(checked.errors));
  assert.equal(checked.spec.secrets.embeddingKey, 'g-key');
  assert.deepEqual(checked.spec.tools.projectFiles.entries.map((item) => item.name), ['plan.md']);
  // The key without a search by meaning, a search by meaning without the key, and a broken list are refused.
  for (const bad of [{ ...raw, tools: { ...raw.tools, projectFiles: { entries: projectFiles.entries } } }, { ...raw, secrets: { keys: KEYS } }, { ...raw, tools: { ...raw.tools, projectFiles: { entries: [] } } }]) assert.equal(validateRunSpec(bad).ok, false);
  const searches = [];
  const loads = [];
  const files = { load: async ({ marker }) => { loads.push(marker.__astraCloudAsset.path); return new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]); } };
  const rounds = new Map();
  const seen = new Map();
  const w = world({
    answer: ({ model, body }) => {
      seen.set(model, [...(seen.get(model) || []), offered(body)]);
      const round = (rounds.get(model) || 0) + 1;
      if (model.includes('sonnet')) return null;
      rounds.set(model, round);
      if (round === 1) return new Response(sse(toolCall('c1', 'search_project_files', { query: 'Hsinchu opening' })), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      return streaming(`ANSWER of ${model}`);
    }
  });
  const result = await executeCouncil({
    ...checked, secrets: checked.spec.secrets, userId: 'user-1', files, fetchImpl: w.fetchImpl,
    memory: { projectVectors: { forReply: ({ userId }) => async (query, options) => { searches.push([userId, query, options.fileIds]); return []; } } }
  });
  assert.equal(result.status, 'done');
  const member = (fragment) => [...seen.entries()].find(([model]) => model.includes(fragment))[1];
  const projectTools = (list) => list.filter((name) => /project_file/.test(name));
  assert.deepEqual(projectTools(member('haiku')[0]), ['search_project_files', 'read_project_file', 'view_project_file'], 'a member that sees pictures can look at them');
  assert.deepEqual(projectTools(member('nemotron-3-ultra')[0]), ['search_project_files', 'read_project_file'], 'one that cannot sees none');
  assert.deepEqual(member('sonnet').flat().filter((name) => /project_file/.test(name)), [], 'the synthesizer has no tools of the project');
  assert.equal(searches.length, 2, 'each member searched once');
  assert.deepEqual(searches[0].slice(0, 2), ['user-1', 'Hsinchu opening']);
  assert.deepEqual([...searches[0][2]].sort(), ['p1', 's1']);
  const answer = JSON.stringify(onlyModel(w.requests, 'haiku').at(-1).body.messages);
  assert.match(answer, /Hsinchu office opens in March/);
  assert.deepEqual(loads, [], 'nothing was read from the storage: the text came with the request, and no picture was looked at');
});

test('members that ask for the connectors at the same time all get them, and the list is read once', async () => {
  let reads = 0;
  const connectors = {
    forRun: async () => {
      reads += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return [{ id: 'linear', name: 'Linear', tools: [{ name: 'list_issues', description: 'Lists issues.', inputSchema: { type: 'object' }, kind: 'read', state: 'allow' }] }];
    },
    clientFor: () => ({ callTool: async () => ({ text: '', isError: false, images: 0 }), close: async () => {} })
  };
  const raw = rawSpec();
  raw.tools.connectors = true;
  const checked = validateRunSpec(raw);
  const w = world();
  const result = await executeCouncil({ ...checked, secrets: checked.spec.secrets, userId: 'user-1', connectors, fetchImpl: w.fetchImpl });
  assert.equal(result.status, 'done');
  for (const member of ['haiku', 'glm']) assert.ok(JSON.stringify(onlyModel(w.requests, member)[0].body.tools || []).includes('connector_call'), `${member} has the connectors`);
  // (The synthesizer reads its own list: it may also change things.)
  assert.ok(reads <= 2, `read ${reads} times`);
});
