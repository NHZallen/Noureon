import assert from 'node:assert/strict';
import test from 'node:test';

import { CLICK_IT_THERE, READ_IT_THERE, createInSight } from '../../server/computers/in-sight.js';

const call = (name, args = {}) => ({ name, args });
const at = 'https://www.news.test/business';

test('once the browser is at work a page is read there and not behind the back of the person; a search is a search', () => {
  const inSight = createInSight();
  const calls = [call('open_page', { url: 'https://other.test/a' }), call('web_search', { query: 'x' }), call('find_in_page', { pattern: 'y' })];
  assert.equal(inSight.held(calls, { at, atWork: false }).size, 0, 'a question that needs no browser');
  assert.deepEqual([...inSight.held(calls, { at, atWork: true })].map(([{ name }, words]) => [name, words]), [['open_page', READ_IT_THERE], ['find_in_page', READ_IT_THERE]]);
  for (let round = 0; round < 5; round += 1) assert.equal(inSight.held(calls, { at, atWork: true }).size, 2);
  assert.equal(inSight.held(calls, { at, atWork: true }).size, 0, 'a model that does not listen is not held up for ever');
});

test('on the site it is on the model clicks; an address is opened when it asks twice, when the person gave it, or for another site', () => {
  const inSight = createInSight({ said: 'read news.test/given/ for me' });
  const open = (url) => inSight.held([call('browser_open', { url })], { at, atWork: true }).size;
  const story = call('browser_open', { url: 'https://news.test/story' });
  assert.deepEqual([...inSight.held([story], { at, atWork: true })], [[story, CLICK_IT_THERE]]);
  assert.equal(open('https://news.test/story'), 0, 'it is not to be found on the page');
  assert.equal(open('https://www.news.test/given'), 0);
  assert.equal(open('https://www.news.test/'), 0, 'the front page');
  assert.equal(open('https://other.test/story'), 0);
  assert.equal(open('https://news.test/b'), 1);
  assert.equal(open('https://news.test/c'), 1);
  assert.equal(open('https://news.test/d'), 0, 'not for ever');
  assert.equal(createInSight().held([story], { at: '', atWork: true }).size, 0, 'on no page yet');
});
