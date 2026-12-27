import assert from 'node:assert/strict';
import test from 'node:test';

import { announceSpaceEvent, spacesBeingMade } from '../../src/app/ui/spaces/space-events.js';
import { makingProgress, spacesAtWork } from '../../src/app/ui/spaces/space-progress.js';

// What a reply says while it makes or changes a space, as the page keeps it: for the row in the menu, and for the page that shows it growing.

const say = (detail) => { announceSpaceEvent(null, detail); return detail; };
const one = (runId) => spacesBeingMade().find((entry) => entry.runId === runId);

test('what is being made is kept from the first word on, the page piece by piece, and is gone when the reply is over', () => {
  assert.equal(say({ event: 'stage', stage: 'thinking', runId: 'r1', conversationId: 'c1' }).changed, true);
  assert.equal(one('r1').stage, 'thinking');
  say({ event: 'stage', stage: 'writing', id: '', name: '', icon: '', runId: 'r1' });
  assert.equal(say({ event: 'draft', runId: 'r1', id: 'd1', from: 0, add: '<head></head>', name: '看盤K線', icon: '📈' }).changed, true);
  assert.equal(say({ event: 'draft', runId: 'r1', id: 'd1', from: 13, add: '<body>', name: '看盤K線', icon: '📈' }).changed, undefined, 'the menu is not drawn again for every piece');
  assert.equal(one('r1').html, '<head></head><body>');
  say({ event: 'draft', runId: 'r1', id: 'd2', from: 0, add: '<p>', name: '', icon: '' });
  assert.deepEqual([one('r1').html, one('r1').draftNo, one('r1').name], ['<p>', 2, '看盤K線'], 'another page is begun');
  say({ event: 'stage', stage: 'checking', id: 's1', name: '看盤K線', icon: '📈', runId: 'r1' });
  assert.deepEqual([one('r1').spaceId, Boolean(one('r1').checkedAt)], ['s1', true]);
  const over = say({ event: 'over', runId: 'r1' });
  assert.equal(over.was.spaceId, 's1');
  assert.equal(one('r1'), undefined);
  assert.equal(say({ event: 'over', runId: 'other' }).was, undefined, 'a reply that made nothing');
  say({ event: 'check', runId: 'r2', id: 'q', space: { id: 's' } });
  assert.equal(one('r2'), undefined, 'a question about a picture makes nothing');
});

test('the line goes by what happens: thought about, written, checked, and always forward within a stage', () => {
  const at = 1_000_000;
  const thinking = { stage: 'thinking', since: at, html: '', checkedAt: 0 };
  const writing = { ...thinking, stage: 'writing', html: 'x'.repeat(8000) };
  const checking = { ...writing, stage: 'checking', checkedAt: at + 60_000 };
  const values = [makingProgress(thinking, at), makingProgress(thinking, at + 30_000), makingProgress(writing, at), makingProgress({ ...writing, html: 'x'.repeat(30_000) }, at), makingProgress(checking, at + 60_000), makingProgress(checking, at + 90_000)];
  for (let index = 1; index < values.length; index += 1) assert.ok(values[index] > values[index - 1], `${index}: ${values}`);
  assert.ok(values.at(-1) < 1, 'it is never full before the reply is over');
});

test('a space that is there has its row lit; a new one has a row of its own until it is in the list', () => {
  const known = [{ id: 's1', conversationId: 'c1' }, { id: 's2', conversationId: 'c2' }];
  const { working, pending } = spacesAtWork([
    { runId: 'a', stage: 'writing', spaceId: 's2', conversationId: 'c9' },
    { runId: 'b', stage: 'writing', spaceId: '', conversationId: 'c1' },
    { runId: 'c', stage: 'thinking', spaceId: '', conversationId: 'c1' },
    { runId: 'd', stage: 'checking', spaceId: 's-new', conversationId: '' }
  ], known);
  assert.deepEqual([...working.keys()].sort(), ['s1', 's2']);
  assert.deepEqual(pending.map((entry) => entry.runId), ['b', 'd']);
});
