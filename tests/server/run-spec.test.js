import assert from 'node:assert/strict';
import test from 'node:test';

import { PROTOCOL_VERSION } from '../../server/protocol.js';
import { validateRunSpec } from '../../server/run-spec.js';

const ID_A = '123e4567-e89b-12d3-a456-426614174000';
const ID_B = '223e4567-e89b-12d3-a456-426614174001';

const good = () => ({
  protocol: PROTOCOL_VERSION,
  clientVersion: '17.4.0',
  conversationId: ID_A,
  assistantMessageId: ID_B,
  sequence: 4,
  model: { provider: 'openrouter', id: 'some/model', info: { name: 'Some model', provider: 'openrouter' } },
  request: {
    history: [{ role: 'user', parts: [{ text: 'hi' }] }, { role: 'model', parts: [{ text: 'hello' }] }],
    currentMessage: { parts: [{ text: 'what is new?' }] },
    systemInstruction: 'Answer in English.',
    generation: { temperature: 0.7 },
    language: 'en'
  },
  tools: { webSearch: 'research', searchProvider: 'tinyfish', advanced: false },
  secrets: { providerKey: 'sk-provider-secret-value', searchKey: 'search-secret-value' }
});

test('a well-formed request is accepted and only its known fields are kept', () => {
  const result = validateRunSpec(good());
  assert.equal(result.ok, true);
  assert.equal(result.spec.model.id, 'some/model');
  assert.equal(result.spec.tools.searchProvider, 'tinyfish');
  assert.equal(result.spec.secrets.providerKey, 'sk-provider-secret-value');
  const minimal = good();
  delete minimal.request.generation;
  delete minimal.tools.searchProvider;
  delete minimal.secrets.searchKey;
  const small = validateRunSpec(minimal);
  assert.equal(small.ok, true);
  assert.equal(small.spec.tools.searchProvider, 'tavily', 'the usual search service when none is named');
  assert.equal('searchKey' in small.spec.secrets, false);
});

test('a request of another protocol version is told apart from a malformed one', () => {
  const other = validateRunSpec({ ...good(), protocol: PROTOCOL_VERSION + 1 });
  assert.equal(other.ok, false);
  assert.equal(other.unsupportedProtocol, true);
  const malformed = validateRunSpec({ ...good(), clientVersion: '' });
  assert.equal(malformed.ok, false);
  assert.equal(malformed.unsupportedProtocol, undefined);
  assert.equal(validateRunSpec(null).ok, false);
  assert.equal(validateRunSpec([]).ok, false);
});

test('each mistake is named by where it is', () => {
  const broken = good();
  broken.conversationId = 'nope';
  broken.sequence = -1;
  broken.model.provider = '';
  broken.request.history = [{ role: 'robot', parts: [] }];
  broken.request.currentMessage = { parts: [] };
  broken.request.language = 'de';
  broken.tools.webSearch = 'auto';
  broken.tools.advanced = 'yes';
  broken.secrets = { providerKey: '' };
  broken.extra = 1;
  const { ok, errors } = validateRunSpec(broken);
  assert.equal(ok, false);
  const paths = errors.map((error) => error.path);
  for (const path of ['conversationId', 'sequence', 'model.provider', 'request.history[0]', 'request.currentMessage', 'request.language', 'tools.webSearch', 'tools.advanced', 'secrets.providerKey', 'extra']) {
    assert.ok(paths.includes(path), `${path} is named`);
  }
});

test('an error never repeats a value, so a key cannot end up in a message or a log', () => {
  const broken = good();
  broken.secrets = { providerKey: 'sk-provider-secret-value', stolen: 'sk-another-secret' };
  broken.model.id = 'x'.repeat(500);
  const { errors } = validateRunSpec(broken);
  const shown = JSON.stringify(errors);
  assert.doesNotMatch(shown, /sk-provider-secret-value|sk-another-secret/);
  assert.ok(errors.some((error) => error.path === 'secrets.stolen'));
});

test('size limits are kept', () => {
  const tooMany = good();
  tooMany.request.history = Array.from({ length: 2001 }, () => ({ role: 'user', parts: [{ text: 'x' }] }));
  assert.equal(validateRunSpec(tooMany).ok, false);
  const tooLong = good();
  tooLong.request.systemInstruction = 'x'.repeat(400_001);
  assert.equal(validateRunSpec(tooLong).ok, false);
  const longKey = good();
  longKey.secrets.providerKey = 'k'.repeat(601);
  assert.equal(validateRunSpec(longKey).ok, false);
});

test('the Design menu\'s choices and the files of the message are checked, and kept when right', () => {
  const given = good();
  given.tools.advanced = true;
  given.tools.designs = { deck: 'Slate' };
  given.tools.inputs = [{ name: 'a.csv', mimeType: 'text/csv', data: 'YSxi' }];
  const result = validateRunSpec(given);
  assert.equal(result.ok, true);
  assert.deepEqual(result.spec.tools.designs, { deck: 'Slate', document: 'auto' });
  assert.deepEqual(result.spec.tools.inputs, [{ name: 'a.csv', mimeType: 'text/csv', data: 'YSxi' }]);
  assert.equal('designs' in validateRunSpec(good()).spec.tools, false);

  for (const [change, path] of [
    [(spec) => { spec.tools.designs = 'Slate'; }, 'tools.designs'],
    [(spec) => { spec.tools.designs = { deck: 5 }; }, 'tools.designs.deck'],
    [(spec) => { spec.tools.inputs = 'a'; }, 'tools.inputs'],
    [(spec) => { spec.tools.inputs = [{ name: 'a' }]; }, 'tools.inputs[0]']
  ]) {
    const broken = good();
    change(broken);
    const outcome = validateRunSpec(broken);
    assert.equal(outcome.ok, false);
    assert.ok(outcome.errors.some((error) => error.path === path), path);
  }
});

test('a deep research carries its topic, searches with tools, and is not made with Python or with Gemini', () => {
  const research = () => ({ ...good(), kind: 'research', research: { topic: '  Solid-state batteries  ' }, tools: { webSearch: 'research', searchProvider: 'tavily', advanced: false } });
  const ok = validateRunSpec(research());
  assert.equal(ok.ok, true);
  assert.equal(ok.spec.kind, 'research');
  assert.deepEqual(ok.spec.research, { topic: 'Solid-state batteries' });
  assert.equal(validateRunSpec(good()).spec.kind, undefined, 'an ordinary reply has no kind');
  const paths = (input) => validateRunSpec(input).errors.map((error) => error.path);
  assert.deepEqual(paths({ ...research(), research: undefined }), ['research.topic']);
  assert.deepEqual(paths({ ...research(), research: { topic: 'x'.repeat(4001) } }), ['research.topic']);
  assert.deepEqual(paths({ ...research(), research: { topic: 'x', extra: 1 } }), ['research.extra']);
  assert.deepEqual(paths({ ...research(), tools: { ...research().tools, webSearch: 'off' } }), ['tools.webSearch']);
  assert.deepEqual(paths({ ...research(), tools: { ...research().tools, advanced: true } }), ['tools.advanced']);
  assert.deepEqual(paths({ ...research(), model: { ...research().model, provider: 'gemini' } }), ['model.provider']);
  assert.deepEqual(paths({ ...good(), research: { topic: 'x' } }), ['research'], 'a topic is only for a research');
  assert.deepEqual(paths({ ...good(), kind: 'other' }), ['kind']);
});

test('a visual check asked for again names the reply and its files, and makes no reply of its own', () => {
  const marker = { __astraCloudAsset: { path: 'user/deck', mimeType: 'application/octet-stream' } };
  const vision = () => ({
    ...good(),
    kind: 'vision',
    tools: { webSearch: 'off', advanced: false, visionCheck: { deckDesign: 'Slate', advanced: true } },
    source: { messageId: 'message-1', text: 'Here it is.', parts: [{ sandboxFile: { id: 'deck-1', name: 'deck.pptx', data: marker, size: 9 } }], fileIds: ['deck-1', 'deck-1', 'block-2'] }
  });
  const ok = validateRunSpec(vision());
  assert.equal(ok.ok, true);
  assert.equal(ok.spec.kind, 'vision');
  assert.deepEqual(ok.spec.source, { messageId: 'message-1', text: 'Here it is.', parts: [{ sandboxFile: { id: 'deck-1', name: 'deck.pptx', data: marker } }], fileIds: ['deck-1', 'block-2'] });
  assert.deepEqual(ok.spec.tools.visionCheck, { deckDesign: 'Slate', advanced: true });
  const paths = (input) => validateRunSpec(input).errors.map((error) => error.path);
  assert.deepEqual(paths({ ...vision(), source: undefined }), ['source']);
  assert.deepEqual(paths({ ...vision(), source: { ...vision().source, fileIds: [] } }), ['source.fileIds']);
  assert.deepEqual(paths({ ...vision(), source: { ...vision().source, extra: 1 } }), ['source.extra']);
  assert.deepEqual(paths({ ...vision(), source: { ...vision().source, parts: [{ text: 'x' }] } }), ['source.parts[0]']);
  assert.deepEqual(paths({ ...vision(), source: { ...vision().source, parts: [{ sandboxFile: { id: 'a', name: 'a.pptx', data: { path: 'x' } } }] } }), ['source.parts[0]']);
  assert.deepEqual(paths({ ...vision(), tools: { webSearch: 'off', advanced: false } }), ['tools.visionCheck']);
  assert.deepEqual(paths({ ...vision(), tools: { ...vision().tools, webSearch: 'research' } }), ['tools.webSearch']);
  assert.deepEqual(paths({ ...vision(), tools: { ...vision().tools, advanced: true } }), ['tools.advanced']);
  assert.deepEqual(paths({ ...good(), source: vision().source }), ['source'], 'the files are only for a visual check');
});

test('the rules for the sites of CLI tools are checked, and kept only with a tool', () => {
  const withTools = (tools) => validateRunSpec({ ...good(), tools: { webSearch: 'off', advanced: true, ...tools } });
  const ok = withTools({ cli: [{ id: 'officecli' }], net: { mode: 'always', rules: { 'Example.ORG.': 'allow', 'bad.example': 'deny', 'x.com': 'ask' } } });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.spec.tools.net, { mode: 'always', rules: { 'example.org': 'allow', 'bad.example': 'deny', 'x.com': 'ask' } }, 'in one form');
  // The sites are for Python too, so they are kept with no tool; the switch for no network is kept when it is off, and said nowhere when it is on.
  assert.deepEqual(withTools({ net: { mode: 'new', rules: {} } }).spec.tools.net, { mode: 'new', rules: {} });
  assert.deepEqual(withTools({ net: { rules: {}, enabled: false } }).spec.tools.net, { mode: 'new', rules: {}, enabled: false });
  assert.deepEqual(withTools({ net: { rules: {}, enabled: true } }).spec.tools.net, { mode: 'new', rules: {} });
  assert.equal(withTools({ net: { enabled: 'no' } }).ok, false, 'the switch is true or false');
  assert.equal(validateRunSpec({ ...good(), tools: { webSearch: 'off', advanced: false, net: { mode: 'new', rules: {} } } }).spec.tools.net, undefined, 'without Python there is no sandbox to reach the web from');
  assert.equal(withTools({ cli: [{ id: 'officecli' }] }).spec.tools.net, undefined);
  for (const [net, what] of [[[], 'a list'], [{ mode: 'sometimes' }, 'a mode that is not one'], [{ rules: { 'a b': 'allow' } }, 'a site that is not a name'], [{ rules: { '127.0.0.1': 'allow' } }, 'an address'], [{ rules: { 'a.example': 'maybe' } }, 'a rule that is not one'], [{ rules: [] }, 'rules as a list'], [{ other: 1 }, 'an unknown field'], [{ rules: Object.fromEntries(Array.from({ length: 501 }, (_, index) => [`site${index}.example`, 'allow'])) }, 'too many sites']]) {
    const bad = withTools({ cli: [{ id: 'officecli' }], net });
    assert.equal(bad.ok, false, what);
    assert.ok(bad.errors.every((error) => error.path.startsWith('tools.net')), what);
  }
});

test('the slip of the memory is kept when it is a short text, and refused when it is not', () => {
  const given = good();
  given.request.memorySlip = '<memory-context>\n- Note: The user has a dog named Mochi\n</memory-context>';
  const result = validateRunSpec(given);
  assert.equal(result.ok, true);
  assert.equal(result.spec.request.memorySlip, given.request.memorySlip);
  assert.equal('memorySlip' in validateRunSpec(good()).spec.request, false, 'no slip, no field');
  const tooLong = good();
  tooLong.request.memorySlip = 'x'.repeat(4_001);
  assert.equal(validateRunSpec(tooLong).ok, false);
  const notText = good();
  notText.request.memorySlip = { text: 'no' };
  assert.equal(validateRunSpec(notText).ok, false);
});

test('the browser switch of a conversation is a plain true or false, kept for a reply', () => {
  const on = good();
  on.tools.browser = true;
  const accepted = validateRunSpec(on);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.spec.tools.browser, true);
  const off = good();
  assert.equal(validateRunSpec(off).spec.tools.browser, undefined, 'nothing is added when it is off');
  const bad = good();
  // Asked for in the extension: which computer, and the page beside the panel.
  const own = structuredClone(on); own.tools.computer = { id: '223E4567-e89b-12d3-a456-426614174001', page: { title: 'Shop', url: 'https://shop.test/', more: 1 } };
  assert.deepEqual(validateRunSpec(own).spec.tools.computer, { id: '223e4567-e89b-12d3-a456-426614174001', page: { title: 'Shop', url: 'https://shop.test/' } });
  for (const computer of ['x', { id: 'x' }, { id: own.tools.computer.id, page: { title: 'x' } }]) assert.equal(validateRunSpec({ ...own, tools: { ...own.tools, computer } }).ok, false);
  assert.equal(validateRunSpec({ ...own, tools: { ...own.tools, browser: false } }).ok, false, 'not without the browser');
  const firstOf = structuredClone(on); firstOf.tools.browserFirst = true;
  assert.equal(validateRunSpec(firstOf).spec.tools.browserFirst, true, 'the message is a task for the browser');
  assert.equal(validateRunSpec(on).spec.tools.browserFirst, undefined);
  // The model the person chose for the browser comes with the key of its provider, and only when the browser is worked apart.
  const worker = { provider: 'nvidia', id: 'moonshotai/kimi-k3.1-pro', info: { id: 'kimi' } };
  const apart = structuredClone(on); Object.assign(apart.tools, { browserApart: true, browserModel: worker }); apart.secrets.browserKey = 'nv-key';
  assert.deepEqual(validateRunSpec(apart).spec.tools.browserModel, worker);
  assert.equal(validateRunSpec(apart).spec.secrets.browserKey, 'nv-key');
  const keyless = structuredClone(apart); delete keyless.secrets.browserKey;
  assert.equal(validateRunSpec(keyless).ok, false);
  const together = structuredClone(apart); delete together.tools.browserApart;
  assert.equal(validateRunSpec(together).ok, false);
  const stray = structuredClone(on); stray.secrets.browserKey = 'nv-key';
  assert.equal(validateRunSpec(stray).ok, false);
  const noKeep = structuredClone(on); noKeep.tools.browserKeepLogin = false;
  assert.equal(validateRunSpec(noKeep).spec.tools.browserKeepLogin, false, 'a person who does not want the login kept says so');
  const quick = structuredClone(apart); quick.tools.browserEffort = 'low';
  assert.equal(validateRunSpec(quick).spec.tools.browserEffort, 'low');
  const odd = structuredClone(apart); odd.tools.browserEffort = 'forever';
  assert.equal(validateRunSpec(odd).spec.tools.browserEffort, undefined);
  const keeps = structuredClone(on); keeps.tools.browserKeepLogin = true;
  assert.equal(validateRunSpec(keeps).spec.tools.browserKeepLogin, undefined, 'kept is the default and is not stored');
  bad.tools.browser = 'yes';
  assert.equal(validateRunSpec(bad).ok, false);
});

test('the times the page took to send the message are kept (a few numbers of milliseconds), and anything else in their place is refused', () => {
  const kept = validateRunSpec({ ...good(), clientMarks: { decisions: 420, saved: 1800, prepared: 2300, history: 2600 } });
  assert.equal(kept.ok, true);
  assert.deepEqual(kept.spec.clientMarks, { decisions: 420, saved: 1800, prepared: 2300, history: 2600 });
  assert.equal(validateRunSpec(good()).spec.clientMarks, undefined);
  for (const bad of [{ Decisions: 1 }, { decisions: 'slow' }, { decisions: -1 }, { decisions: 9_999_999_999 }, 'x', { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 }]) {
    assert.equal(validateRunSpec({ ...good(), clientMarks: bad }).ok, false, JSON.stringify(bad));
  }
});
