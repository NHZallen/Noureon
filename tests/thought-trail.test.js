import assert from 'node:assert/strict';
import test from 'node:test';

import { createThoughtTrail, STRETCH_CHARS } from '../src/shared/run-record/thought-trail.js';

const clockOf = () => {
  let at = 1000;
  return { now: () => at, pass: (ms) => { at += ms; } };
};

test('one stretch with nothing beside it is kept as a thought; more than that, one by one with their order', () => {
  const clock = clockOf();
  const trail = createThoughtTrail({ now: clock.now });
  assert.equal(trail.record(), null, 'nothing thought');
  trail.think('Hm');
  clock.pass(2000);
  assert.equal(trail.end(), 2000);
  assert.equal(trail.end(), 0, 'it was over already');
  assert.deepEqual(trail.record('summary'), { thought: 'Hm', thoughtKind: 'summary', thoughtMs: 2000 });

  // A search, thinking again, then a skill and words.
  clock.pass(60_000);
  trail.rows({ w: 1 });
  trail.think('So');
  clock.pass(1000);
  trail.end();
  trail.rows({ w: 1, o: 1 });
  assert.deepEqual(trail.record(), { thoughts: [{ text: 'Hm', ms: 2000 }, { text: 'So', ms: 1000 }], order: 'twto', thoughtKind: 'model', thoughtMs: 3000 });
  trail.clear();
  assert.equal(trail.any, false);
  assert.equal(trail.record(), null);
});

test('a search before the thinking is noted first, and a stretch is no longer than a message keeps', () => {
  const trail = createThoughtTrail({ now: () => 0 });
  trail.rows({ w: 1 });
  trail.think('x'.repeat(STRETCH_CHARS + 500));
  trail.end();
  const record = trail.record();
  assert.equal(record.order, 'wt');
  assert.equal(record.thoughts[0].text.length, STRETCH_CHARS);
});

test('after the server is replaced the stretches of before are there again, with their times', () => {
  const clock = clockOf();
  const first = createThoughtTrail({ now: clock.now });
  first.think('One');
  clock.pass(4000);
  first.end();
  first.rows({ w: 1 });
  const again = createThoughtTrail({ now: clock.now, state: first.state() });
  again.think('Two');
  clock.pass(1000);
  again.end();
  assert.deepEqual(again.record().thoughts, [{ text: 'One', ms: 4000 }, { text: 'Two', ms: 1000 }]);
  assert.equal(again.record().order, 'tt', 'the other rows of before went with the process that made them');
  // A checkpoint from before stretches were kept: one text and when it began.
  const old = createThoughtTrail({ now: () => 100_000, state: { text: 'hm', kind: 'model', first: 90_000 } });
  assert.deepEqual(old.state().stretches, [{ text: 'hm', ms: 10_000 }]);
});

test('a stretch with nothing to read in it (a quote mark, blanks) is not shown and not kept', () => {
  const clock = clockOf();
  const trail = createThoughtTrail({ now: clock.now });
  assert.equal(trail.think('"'), '', 'nothing to show yet');
  assert.equal(trail.think(' "\n'), '');
  assert.equal(trail.any, false);
  clock.pass(1000);
  assert.equal(trail.end(), 0, 'and no line is closed for it');
  assert.equal(trail.record(), null);
  trail.rows({ o: 1 });
  trail.think('  ');
  assert.equal(trail.think('好'), '  好', 'the first words come with what was held back');
  assert.equal(trail.think('的'), '的');
  clock.pass(500);
  trail.end();
  assert.deepEqual(trail.record(), { thoughts: [{ text: '  好的', ms: 500 }], order: 'ot', thoughtKind: 'model', thoughtMs: 500 });
});
