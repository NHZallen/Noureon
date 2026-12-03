import assert from 'node:assert/strict';
import test from 'node:test';

import { localDate } from '../../src/app/runtime/reply/model-request-formatting.js';
import { buildRewritePrompt } from '../../src/app/runtime/reply/search-query-rewriter.js';
import { researchGuidance } from '../../src/app/runtime/features/web-research-reply.js';

const withZone = (zone, run) => {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try { run(); } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
};

test('the day the model is told is the day of the person, not the UTC day', () => {
  const instant = new Date('2026-12-03T20:30:00Z');
  withZone('Asia/Taipei', () => assert.equal(localDate(instant), '2026-12-04'));
  withZone('America/Los_Angeles', () => assert.equal(localDate(new Date('2026-12-04T03:00:00Z')), '2026-12-03'));
  withZone('UTC', () => assert.equal(localDate(instant), '2026-12-03'));
  withZone('Asia/Taipei', () => {
    assert.match(buildRewritePrompt({ text: 'latest news', messages: [], now: instant }), /Today is 2026-12-04\./);
    assert.match(researchGuidance(), /Today is \d{4}-\d{2}-\d{2}\./);
  });
});

test('the day is padded at the turn of a month and of a year', () => {
  withZone('UTC', () => {
    assert.equal(localDate(new Date('2027-01-01T00:00:00Z')), '2027-01-01');
    assert.equal(localDate(new Date('2026-12-31T23:59:59Z')), '2026-12-31');
    assert.equal(localDate(new Date('2028-02-29T12:00:00Z')), '2028-02-29');
  });
});
