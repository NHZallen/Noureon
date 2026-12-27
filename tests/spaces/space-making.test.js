import assert from 'node:assert/strict';
import test from 'node:test';

import { announceSpaceEvent, spacesBeingMade, takeServerMaking } from '../../src/app/ui/spaces/space-events.js';
import { makingProgress, spacesAtWork } from '../../src/app/ui/spaces/space-progress.js';

// What a reply says while it makes or changes a space, as the page keeps it: for the row in the menu, and for the page that shows it growing.

const say = (detail) => { announceSpaceEvent(null, detail); return detail; };
const one = (runId) => spacesBeingMade().find((entry) => entry.runId === runId);

test('what is being made is kept from the first word on, with how much is written, and is gone when the reply is over', () => {
  assert.equal(say({ event: 'stage', stage: 'thinking', runId: 'r1', conversationId: 'c1' }).changed, true);
  assert.deepEqual([one('r1').stage, one('r1').live], ['thinking', true]);
  assert.equal(say({ event: 'stage', stage: 'writing', id: '', name: '看盤K線', icon: '📈', written: 120, runId: 'r1' }).changed, true);
  assert.equal(say({ event: 'stage', stage: 'writing', id: '', name: '看盤K線', icon: '📈', written: 900, runId: 'r1' }).changed, undefined, 'the menu is not drawn again for every word of how much');
  assert.equal(one('r1').written, 900);
  say({ event: 'stage', stage: 'checking', id: 's1', name: '看盤K線', icon: '📈', runId: 'r1' });
  assert.deepEqual([one('r1').spaceId, Boolean(one('r1').checkedAt)], ['s1', true]);
  const over = say({ event: 'over', runId: 'r1' });
  assert.equal(over.was.spaceId, 's1');
  assert.equal(one('r1'), undefined);
  assert.equal(say({ event: 'over', runId: 'other' }).was, undefined, 'a reply that made nothing');
  say({ event: 'check', runId: 'r2', id: 'q', space: { id: 's' } });
  assert.equal(one('r2'), undefined, 'a question about a picture makes nothing');
});

test('a page that was loaded anew is told by the server what is being made; a reply it follows is not overruled; one that is told no more is over', () => {
  const heard = [];
  const document = { defaultView: { CustomEvent }, documentElement: {}, dispatchEvent: (event) => heard.push(event.detail) };
  document.documentElement.ownerDocument = document;
  takeServerMaking([{ runId: 'far', conversationId: 'c7', startedAt: 500, stage: 'writing', id: '', name: '記帳', icon: '🧾', written: 40 }], document);
  assert.deepEqual([one('far').live, one('far').since, one('far').written, one('far').name], [false, 500, 40, '記帳']);
  assert.equal(heard[0].polled, true);
  say({ event: 'stage', stage: 'writing', written: 4000, runId: 'far' });
  takeServerMaking([{ runId: 'far', stage: 'thinking', written: 1 }], document);
  assert.deepEqual([one('far').live, one('far').written], [true, 4000], 'the reply itself is heard now');
  say({ event: 'over', runId: 'far' });
  takeServerMaking([{ runId: 'gone', stage: 'thinking' }], document);
  takeServerMaking([], document);
  assert.equal(one('gone'), undefined);
  assert.equal(heard.at(-1).event, 'over');
});

test('the line goes by what happens: thought about, written, checked, and always forward within a stage', () => {
  const at = 1_000_000;
  const thinking = { stage: 'thinking', since: at, written: 0, checkedAt: 0 };
  const writing = { ...thinking, stage: 'writing', written: 8000 };
  const checking = { ...writing, stage: 'checking', checkedAt: at + 60_000 };
  const values = [makingProgress(thinking, at), makingProgress(thinking, at + 30_000), makingProgress(writing, at), makingProgress({ ...writing, written: 30_000 }, at), makingProgress(checking, at + 60_000), makingProgress(checking, at + 90_000)];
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
