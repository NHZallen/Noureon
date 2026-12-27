import assert from 'node:assert/strict';
import test from 'node:test';

import { runSkillsReply } from '../../src/app/runtime/reply/skills-reply.js';
import { createAbilities } from '../../server/spaces/abilities.js';
import { LOOKUPS_BEFORE, MAKE_IT_NOW, createSpaceFirst } from '../../server/spaces/space-first.js';

const isSpaceTool = (name) => name.startsWith('space_');

test('a message that asks for a space: after a few look-ups the next ones are answered with "make it now", until there is one', () => {
  const first = createSpaceFirst({ making: true, isSpaceTool });
  const round = (...names) => { const all = names.map((name) => ({ name })); const held = first.heldBack(all); return all.map((call) => held.get(call) || ''); };
  assert.equal(LOOKUPS_BEFORE, 3);
  assert.deepEqual(round('web_search', 'search_memory'), ['', '']);
  assert.deepEqual(round('space_try', 'view_images', 'load_skill'), ['', '', ''], 'its own tools, the pictures it was given and a skill are no look-ups');
  assert.deepEqual(round('web_search', 'google__drive_search', 'space_create'), ['', MAKE_IT_NOW, '']);
  first.made();
  assert.deepEqual(round('web_search', 'web_search', 'web_search'), ['', '', '']);

  // Not asked for one: nothing is held back, until the model takes the guide by itself.
  const own = createSpaceFirst({ making: false, isSpaceTool });
  assert.equal(own.heldBack(Array.from({ length: 9 }, () => ({ name: 'web_search' }))).size, 0);
  own.begin();
  assert.equal(own.heldBack(Array.from({ length: 9 }, () => ({ name: 'web_search' }))).size, 6);
  // A website that has to be worked for what the space shows is worked first, for as long as it takes.
  const site = createSpaceFirst({ making: true, isSpaceTool, isNeeded: (name) => name.startsWith('browser_') });
  assert.equal(site.heldBack(Array.from({ length: 12 }, () => ({ name: 'browser_click' }))).size, 0);
  assert.equal(site.heldBack(Array.from({ length: 5 }, () => ({ name: 'web_search' }))).size, 2);
  // One that will not hear is let go on in the end.
  for (let index = 0; index < 4; index += 1) own.heldBack([{ name: 'web_search' }]);
  assert.equal(own.heldBack([{ name: 'web_search' }]).size, 0);
});

test('the plain loop of a reply honours what a loader holds back', async () => {
  const ran = [];
  const told = [];
  let round = 0;
  await runSkillsReply({
    streamApiCall: async (_parts, emit, _signal, _json, options) => {
      round += 1;
      if (options.toolTurns.length) told.push(JSON.stringify(options.toolTurns.at(-1).results));
      if (round < 3) options.onResponseComplete({ toolCalls: [{ id: `c${round}`, name: 'look', args: {} }] });
      else emit('Done.');
    },
    requestParts: [{ text: 'x' }],
    loader: { list: [], used: 0, instruction: 'x', tools: [{ name: 'look' }], handles: () => true, noteFor: () => null, stepEvent: () => null, heldBack: (calls) => new Map(round > 1 ? calls.map((call) => [call, 'not now']) : []), run: async (call) => { ran.push(call.id); return 'seen'; } }
  });
  assert.deepEqual(ran, ['c1']);
  assert.match(told[1], /not now/);
});

test('what is left of a plan is read with the key of the model that made the space, by its real name', async () => {
  const asked = [];
  const abilities = createAbilities({
    store: {}, files: {}, db: { rpc: async () => [] },
    fetchImpl: async (url, options) => { asked.push([String(url), options?.headers?.Authorization || options?.headers?.authorization]); return new Response(JSON.stringify({ usage: { weekly: { status: 'ok', percent: 42, resetsAt: '2027-01-01T00:00:00Z' } } }), { status: 200 }); }
  });
  const space = { id: 's', user_id: 'u', uses: ['usage'], sites: [], granted: true, time_zone: 'UTC', template: { model: { provider: 'opencode-go' } } };
  const seen = await abilities.call({ space, name: 'usage', secrets: { providerKey: 'key-go' } });
  assert.equal(seen.opencode.weekly.usedPercent, 42);
  assert.ok(asked.some(([url, key]) => /opencode\.ai/.test(url) && key === 'Bearer key-go'));
});

test('a request of another kind goes to a site that was named, as it was asked for', async () => {
  const sent = [];
  const abilities = createAbilities({ store: {}, files: {}, db: {}, load: async (url, options) => { sent.push([url, options.method, options.headers, options.body, options.anyStatus]); return { url: new URL(url), bytes: Buffer.from('{"ok":1}'), status: 422, type: 'application/json' }; } });
  const space = { id: 's', user_id: 'u', uses: [], sites: ['api.example.org'], granted: true };
  const got = await abilities.call({ space, name: 'fetch', args: { url: 'https://api.example.org/v1', method: 'post', headers: { Authorization: 'Bearer mine', Host: 'inside', 'X-Bad': 'a\r\nb' }, body: { q: 1 } } });
  assert.deepEqual(sent, [['https://api.example.org/v1', 'POST', { Authorization: 'Bearer mine', 'Content-Type': 'application/json' }, '{"q":1}', true]]);
  assert.deepEqual([got.status, got.text], [422, '{"ok":1}']);
  await assert.rejects(abilities.call({ space, name: 'fetch', args: { url: 'https://other.example.org/', method: 'POST' } }), /did not name the site/);
  await assert.rejects(abilities.call({ space, name: 'fetch', args: { url: 'https://api.example.org/', method: 'TRACE' } }), /not a method/);
});
