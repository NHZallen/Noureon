import assert from 'node:assert/strict';
import test from 'node:test';

import { findTrailingStreamingApp } from '../../src/app/runtime/reply/streaming-structured-blocks.js';
import { findApps, withAppMarks, withoutApps } from '../../src/shared/apps/app-blocks.js';
import { getVisualReplyGuidance } from '../../src/shared/apps/app-guidance.js';
import { conversationHasApp, mayWantApp } from '../../src/shared/apps/app-intent.js';
import { appWords } from '../../src/shared/apps/app-words.js';
import { getPageWords } from '../../src/app/ui/apps/app-words-of-page.js';
import { compileApp } from '../../src/app/ui/apps/room/app-compiler.js';
import { openApp } from './helpers.js';

const app = '```ui\n<Card><Text>hi</Text></Card>\n```';

test('the apps of an answer are found, and only they', () => {
  const text = `Before\n\n${app}\n\nbetween\n\n\`\`\`jsx\n<Card/>\n\`\`\`\n\n\`\`\`\`markdown\n${app}\n\`\`\`\`\n\n${app}\n\nafter`;
  const found = findApps(text);
  assert.equal(found.length, 2, 'not the code of a lesson, not one inside another block');
  assert.equal(found[0].code, '<Card><Text>hi</Text></Card>\n');
  assert.equal(text.slice(found[0].start, found[0].end), `${app}\n`);
  assert.equal(findApps('x\n```ui\n<Card>').at(-1).whole, false);
});

test('an app without its marks gets them', () => {
  const bare = 'Look:\n\nconst [n, setN] = useState(1);\n<Card>\n  <Stepper label="People" value={n} onChange={setN} />\n</Card>\n\nThat is all.';
  const [found] = findApps(withAppMarks(bare));
  assert.match(found.code, /^const \[n, setN\][\s\S]*<\/Card>\n$/);
  assert.ok(withAppMarks(bare).endsWith('That is all.'));
  for (const same of ['Plain words with a < b.', 'Use `<Card>` in React.', '```jsx\n<Card>\n</Card>\n```', app]) assert.equal(withAppMarks(same), same);
});

test('an answer is copied with what its apps say, never with their programs', () => {
  assert.equal(withoutApps(`One\n\n${app}\n\nTwo`), 'One\n\nTwo');
  assert.equal(withoutApps(`One\n\n${app}\n\nTwo`, () => 'People: 4'), 'One\n\nPeople: 4\n\nTwo');
  assert.equal(withoutApps('Only words'), 'Only words');
});

test('while an answer is written its program is never shown', () => {
  const text = `Look:\n\n${app}\nafter`;
  const waiting = [...text].map((_letter, i) => findTrailingStreamingApp(text.slice(0, i + 1))).map((found) => (found ? found.prefix : null));
  const from = text.indexOf('```ui') + 4; // from the "u" on
  const to = text.indexOf('\nafter');
  waiting.forEach((prefix, i) => assert.equal(prefix, i >= from - 1 + 0 && i < to ? 'Look:\n\n' : null, `after ${JSON.stringify(text.slice(0, i + 1).slice(-8))}`));
});

test('the words of an app: what it says now, with what was set', async () => {
  const room = await openApp('<Card><Title>Dinner</Title><Stepper label="People" value={4} /><Slider label="Tip" value={10} format={(v) => `${v}%`} /><Big label="Each" value="920" note="rounded" /><Check label="Paid" checked /><Table head={["Name", "Sum"]} rows={[["A", <Badge>390</Badge>]]} /><Timeline items={[{ time: "18:30", title: "Boat" }]} /><Button>Again</Button></Card>');
  assert.equal(appWords(room.draw()), 'Dinner\nPeople: 4\nTip: 10%\nEach: 920 rounded\n✓ Paid\nName | Sum\nA | 390\n18:30 Boat');
  room.end();
  assert.equal(appWords(null), '');
});

test('the guide: always there and always the same by default, short for a person who wants text', () => {
  const today = new Date(2026, 11, 24);
  const usual = getVisualReplyGuidance({ mode: 'default', today });
  assert.match(usual, /Thursday,? 24 December 2026/);
  assert.equal(usual, getVisualReplyGuidance({ mode: undefined, today, useful: true }));
  const short = getVisualReplyGuidance({ mode: 'concise', today });
  assert.ok(short.length < 300);
  const wanted = getVisualReplyGuidance({ mode: 'concise', today, useful: true });
  assert.ok(wanted.startsWith(short) && wanted.includes('one, small and to the point'));
  assert.doesNotMatch(usual, /<(?:Photo|Media|Gallery)/, 'no pictures for a person without a search key');
  assert.match(usual, /There are no pictures from the web/);
  const pictured = getVisualReplyGuidance({ mode: 'default', today, pictures: true });
  assert.match(pictured, /<Photo find=/);
  assert.doesNotMatch(pictured, /There are no pictures from the web/);
  const [example] = findApps(usual);
  assert.deepEqual(compileApp(example.code).unknown, [], 'the example in it is a good one');
});

test('a message that wants something to use, in five languages', () => {
  for (const text of ['幫我做一個倒數計時器', '出題考考我歐洲首都', 'make me a quiz about France', 'Un minuteur pour les pâtes', 'Сыграем в игру?', 'Quiero una calculadora de propinas']) assert.equal(mayWantApp(text), true, text);
  for (const text of ['莫札特哪一年出生', 'Translate this sentence', 'Quelle heure est-il à Tokyo ?', 'Кто написал «Войну и мир»?', '¿Quién pintó Las Meninas?']) assert.equal(mayWantApp(text), false, text);
  assert.equal(conversationHasApp([{ role: 'model', parts: [{ text: app }] }]), true);
  assert.equal(conversationHasApp([{ role: 'user', parts: [{ text: app }] }, { role: 'model', parts: [{ text: 'no' }] }]), false);
});

test('the words of the page itself are there in five languages', () => {
  const keys = Object.keys(getPageWords('zh-TW')).sort();
  for (const language of ['en', 'fr', 'ru', 'es']) {
    assert.deepEqual(Object.keys(getPageWords(language)).sort(), keys);
    assert.notEqual(getPageWords(language).failed, getPageWords('zh-TW').failed);
  }
});
