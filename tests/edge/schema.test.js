import assert from 'node:assert/strict';
import test from 'node:test';

import { array, boolean, integer, literal, object, optional, parse, string } from '../../src/app/runtime/utils/schema.js';

const answer = object({ askId: string({ pattern: /^[A-Za-z0-9-]{8,64}$/ }), decision: literal('once', 'always', 'deny') });

test('a value that has the shape comes back with only the fields the schema names', () => {
  assert.deepEqual(parse(answer, { askId: 'ask-12345678', decision: 'once' }), { ok: true, value: { askId: 'ask-12345678', decision: 'once' } });
});

test('what is wrong is said with the path of it, and every problem at once', () => {
  const result = parse(answer, { askId: 'x', decision: 'maybe', extra: 1 });
  assert.equal(result.ok, false);
  assert.deepEqual(result.errors.map((error) => error.path).sort(), ['askId', 'decision', 'extra']);
  assert.deepEqual(parse(answer, {}).errors.map((error) => error.message), ['is needed', 'is needed']);
});

test('only an object is an object: null, a list, a text and a number are not', () => {
  for (const value of [null, undefined, [], 'text', 7, true]) assert.equal(parse(answer, value).ok, false, String(value));
});

test('a name every object has is not a field that was given', () => {
  const schema = object({ name: string() });
  assert.equal(parse(schema, Object.create({ name: 'inherited' })).ok, false);
  const withProto = JSON.parse('{"name":"a","__proto__":{"admin":true}}');
  assert.equal(parse(schema, withProto).ok, false, '__proto__ given as a key is an unknown field');
  assert.deepEqual(parse(object({ name: string() }, { unknown: 'strip' }), withProto), { ok: true, value: { name: 'a' } });
  assert.equal(parse(literal('a', 'b'), 'constructor').ok, false);
});

test('optional fields may be left out, numbers and lists have their limits', () => {
  const schema = object({ n: optional(integer({ min: 1, max: 5 })), flag: optional(boolean()), tags: optional(array(string({ min: 1, max: 3 }), { max: 2 })) });
  assert.deepEqual(parse(schema, {}), { ok: true, value: {} });
  assert.equal(parse(schema, { n: 0 }).ok, false);
  assert.equal(parse(schema, { n: 1.5 }).ok, false);
  assert.equal(parse(schema, { n: NaN }).ok, false);
  assert.equal(parse(schema, { tags: ['a', 'b', 'c'] }).ok, false);
  assert.equal(parse(schema, { tags: ['', 'b'] }).errors[0].path, 'tags[0]');
  assert.equal(parse(schema, { flag: 'yes' }).ok, false);
});

test('a text can be trimmed before it is measured', () => {
  assert.deepEqual(parse(string({ min: 1, trim: true }), '  a '), { ok: true, value: 'a' });
  assert.equal(parse(string({ min: 1, trim: true }), '   ').ok, false);
});
