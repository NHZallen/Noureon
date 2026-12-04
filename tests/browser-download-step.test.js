// A file the browser agent downloaded is a step of the reply with its file and nothing else: the row says "Downloaded", has no code card, and lists the file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createSandboxRunElement } from '../src/app/ui/sandbox/sandbox-run-view.js';
import { normalizeSandboxRun } from '../src/shared/run-record/sandbox-run-block.js';
import { sandboxText } from '../src/app/runtime/sandbox/sandbox-texts.js';

const run = normalizeSandboxRun({ status: 'done', elapsedMs: 4000, steps: [
  { title: 'report.pdf', code: '', stdout: '', stderr: '', files: [{ name: 'report.pdf', size: 2048, id: 'file-1' }], elapsedMs: 0 },
  { title: 'Sum', code: 'print(1)', stdout: '1', stderr: '', files: [], elapsedMs: 12 }
] });

test('a download step is worded as a download and a code step keeps its words', () => {
  const window = new Window();
  const element = createSandboxRunElement(window.document, run, { language: 'en' });
  const labels = [...element.querySelectorAll('.ledger-label')].map((node) => node.textContent);
  assert.ok(labels.some((label) => label.includes('Downloaded: report.pdf')), labels.join(' | '));
  assert.ok(labels.some((label) => label.includes('Ran code: Sum')));
  assert.ok(!labels.some((label) => label.includes('Ran code: report.pdf')));
  assert.ok(element.textContent.includes('report.pdf'));
});

test('the five languages word it', () => {
  for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) assert.match(sandboxText(language, 'browserDownloaded', { title: 'x.pdf' }), /x\.pdf/, language);
});

test('the record of what the browser did survives the saved text, and a message with only that still draws its tag', async () => {
  const { formatSandboxRunBlock, liftSandboxRunBlock } = await import('../src/shared/run-record/sandbox-run-block.js');
  const saved = formatSandboxRunBlock({ status: 'done', elapsedMs: 3000, steps: [], browser: { end: 'done', steps: [{ action: 'open', domain: 'acme.com', label: 'Browsing: acme.com' }, { action: 'x', domain: '', label: '' }] } });
  const { run: lifted } = liftSandboxRunBlock(`${saved}Done.`);
  assert.deepEqual(lifted.browser, { end: 'done', steps: [{ action: 'open', domain: 'acme.com', label: 'Browsing: acme.com' }] }, 'a step without words is dropped');
  const window = new Window();
  const element = createSandboxRunElement(window.document, lifted, { language: 'en' });
  assert.ok(element.querySelector('.bcard-saved'), 'the tag has its place under the line of the process');
  window.happyDOM.abort();
});
