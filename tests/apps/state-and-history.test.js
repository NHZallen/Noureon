import assert from 'node:assert/strict';
import test from 'node:test';

import { withoutApps } from '../../src/shared/apps/app-blocks.js';
import { answerWords, appOutline, compactAppsForApi, panelNote } from '../../src/shared/apps/app-history.js';
import { codeMark, panelsChangedAt, panelState, withPanelState } from '../../src/shared/apps/app-state.js';
import { mergeConversationVersions } from '../../src/app/sync/cloud-sync-versioning.js';
import { summarizeFileBlocks } from '../../src/app/ui/files/file-history-compaction.js';
import { timelineSnippet } from '../../src/app/runtime/shell/history-sidebar-helpers.js';

const split = 'const [n, setN] = useState(4);\n<Card>\n  <Title>Dinner</Title>\n  <Stepper label="People" value={n} onChange={setN} />\n</Card>\n';
const trip = 'const [day, setDay] = useState(1);\n<Card><Title>Kyoto</Title><Choice label="Day" options={[1, 2]} value={day} onChange={setDay} /></Card>\n';
const answer = (code, before = 'Look:') => `${before}\n\n\`\`\`ui\n${code}\`\`\`\n\nThat is all.`;
const model = (text, uiState) => ({ role: 'model', parts: [{ text }], ...(uiState ? { metadata: { uiState } } : {}) });
const user = (text) => ({ role: 'user', parts: [{ text }] });

test('the mark of a program stays the same when only spaces or markdown\'s dashes differ', () => {
  assert.equal(codeMark(split), codeMark(` ${split.replace(/\n/g, '\r\n')}`));
  assert.equal(codeMark('const a = "3~5";'), codeMark('const a = "3–5";'));
  assert.notEqual(codeMark(split), codeMark(trip));
});

test('what is set is kept for each panel of a message; the panels it no longer has go', () => {
  let state = withPanelState(undefined, { code: split, kept: { cells: { '': { 0: 6 } } }, words: 'People: 6', codes: [split, trip] }, 100);
  state = withPanelState(state, { code: trip, kept: { cells: {} }, words: 'Day: 2', codes: [split, trip] }, 200);
  assert.equal(panelState(state, split).words, 'People: 6');
  assert.equal(panelState(state, `${split}\n`).kept.cells[''][0], 6);
  assert.equal(panelState(withPanelState(state, { code: trip, kept: {}, codes: [trip] }), split), null);
  const large = withPanelState(undefined, { code: split, kept: { cells: 'x'.repeat(70_000) }, words: 'People: 6' });
  assert.equal(panelState(large, split).kept, undefined);
  assert.equal(panelState(large, split).words, 'People: 6', 'too much to carry, but the words are');
  for (const bad of [null, 5, { v: 2, panels: [] }, { v: 1, panels: 'no' }]) assert.equal(panelState(bad, split), null);
});

test('of two copies that are alike in all else, the one set later is right', () => {
  const copy = (at) => ({ id: 'c', lastUpdatedAt: '2026-12-24T00:00:00.000Z', messages: [user('q'), model(answer(split), { v: 1, at, panels: [] })] });
  assert.equal(panelsChangedAt(copy(7)), 7);
  for (const [local, remote, right] of [[5, 9, 9], [9, 5, 9]]) assert.equal(mergeConversationVersions(copy(local), copy(remote)).messages[1].metadata.uiState.at, right);
});

test('the model gets the newest panel whole and of the older ones only what they said', () => {
  const history = [user('split'), model(answer(split), withPanelState(undefined, { code: split, kept: {}, words: 'Dinner\nPeople: 6' })), user('trip'), model(answer(trip)), user('thanks'), model('Welcome.')];
  const sent = compactAppsForApi(history);
  assert.equal(sent[1].parts[0].text, 'Look:\n\n[An interactive panel was here. What it showed: Dinner · People: 6]\n\nThat is all.');
  assert.equal(sent[3], history[3]);
  assert.match(history[1].parts[0].text, /useState/, 'what is stored stays');
  assert.deepEqual(compactAppsForApi(sent), sent, 'done twice (on the page and on the server) it is the same');
  const two = compactAppsForApi([model(`${answer(split)}\n\n${answer(trip, 'And:')}`)])[0].parts[0].text;
  assert.match(two, /\[An interactive panel was here\. What it showed: Dinner · People\][\s\S]*```ui\nconst \[day/);
  assert.equal((two.match(/useState/g) || []).length, 1);
  assert.equal(compactAppsForApi([user('a'), model('b')])[1].parts[0].text, 'b');
});

test('what the newest panel shows now goes after the message, only when the person has set something', () => {
  assert.equal(panelNote([user('split'), model(answer(split))]), '');
  const state = withPanelState(undefined, { code: split, kept: {}, words: 'Dinner\nPeople: 3' });
  assert.match(panelNote([model(answer(split), state), user('and'), model('Sure.')]), /shows now[\s\S]*did not write it[\s\S]*\nDinner\nPeople: 3$/);
  assert.equal(panelNote([model(answer(split), state), model(answer(trip))]), '', 'the newest one was not touched');
});

test('the search, the titles, the memory and the timeline read the words of a panel, never its program', () => {
  const state = withPanelState(undefined, { code: split, kept: {}, words: 'Dinner\nPeople: 6' });
  assert.equal(answerWords(answer(split), state), 'Look:\n\nDinner\nPeople: 6\n\nThat is all.');
  assert.equal(answerWords(answer(split)), 'Look:\n\nDinner · People\n\nThat is all.');
  assert.equal(answerWords('Plain words about ui design.'), 'Plain words about ui design.');
  assert.equal(answerWords(undefined), undefined);
  assert.doesNotMatch(summarizeFileBlocks(answer(split)), /useState|<Card/);
  assert.equal(timelineSnippet(model(answer(split, ''), state), 'none').replace(/\s+/g, ' '), 'Dinner People: 6 That is all.');
  assert.equal(appOutline('const a = 1;'), '');
  assert.equal(withoutApps(answer(split)), 'Look:\n\nThat is all.');
});
