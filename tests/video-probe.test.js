import assert from 'node:assert/strict';
import test from 'node:test';

import { FORMS, answerText, verdictOf } from '../scripts/video-probe.mjs';

test('the video probe tells a model that watched the whole clip from one that saw a frame, guessed or said nothing', () => {
  assert.equal(verdictOf('Blue, yellow, red'), 'watched');
  assert.equal(verdictOf('blue, blue, yellow, red.'), 'watched', 'a colour said twice in a row is one');
  assert.equal(verdictOf('Blue'), 'one-frame');
  assert.equal(verdictOf('red, green, blue'), 'not-seen');
  assert.equal(verdictOf('NO VIDEO'), 'not-seen');
  assert.equal(verdictOf(''), 'empty');
});

test('the video probe reads the answer of each form of API, without the thinking', () => {
  assert.equal(answerText({ choices: [{ message: { content: 'a' } }] }), 'a');
  assert.equal(answerText({ candidates: [{ content: { parts: [{ text: 'hm', thought: true }, { text: 'b' }] } }] }), 'b');
  assert.equal(answerText({ output: [{ type: 'reasoning' }, { type: 'message', content: [{ text: 'c' }] }] }), 'c');
  assert.equal(answerText({ content: [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'd' }] }), 'd');
  for (const forms of Object.values(FORMS)) for (const [, , body] of forms) assert.match(JSON.stringify(body('m', 'QUJD')), /QUJD/, 'the clip is in every form of request');
});
