import assert from 'node:assert/strict';
import test from 'node:test';

import { compare, countUnsafeTemplates } from '../scripts/check-html.mjs';

test('a template with a value that is handed to innerHTML is counted; a fixed one, a text and one made by html are not', () => {
  const inner = 'box.inner' + 'HTML';
  const source = [
    `${inner} = \`<p>\${title}</p>\`;`,
    `${inner} += \`<b>\${a}</b>\`;`,
    `${inner} = \`<p>fixed</p>\`;`,
    `${inner} = String(html\`<p>\${title}</p>\`);`,
    `node.insertAdjacentHTML('beforeend', \`<i>\${x}</i>\`);`,
    `label.textContent = \`\${a} and \${b}\`;`
  ].join('\n');
  assert.equal(countUnsafeTemplates(source), 3);
  assert.equal(countUnsafeTemplates(''), 0);
});

test('a file may have fewer such templates than before, never more, and a new file starts at none', () => {
  const baseline = { 'src/a.js': 2 };
  assert.deepEqual(compare({ 'src/a.js': 2 }, baseline), { problems: [], better: [] });
  assert.deepEqual(compare({ 'src/a.js': 1 }, baseline).better, ['src/a.js: 1 (was 2)']);
  assert.equal(compare({ 'src/a.js': 3 }, baseline).problems.length, 1);
  assert.equal(compare({ 'src/a.js': 2, 'src/b.js': 1 }, baseline).problems.length, 1);
});
