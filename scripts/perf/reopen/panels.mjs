// What opening the panels of an old chat costs in the worker: each sample app opened as for the first time (tried first: room/app-check.js) and as one that passed before.
// `node scripts/perf/reopen/panels.mjs` (a desktop processor; a phone is several times slower)
import { readFileSync, readdirSync } from 'node:fs';
import { createRoomService } from '../../../src/app/ui/apps/room/room-service.js';
import { loadEngine } from '../../../tests/apps/helpers.js';

const samples = new URL('../../../tests/apps/samples/', import.meta.url);
const openRoom = await loadEngine();
const posted = [];
const service = createRoomService({ loadEngine: async () => openRoom, post: (message) => posted.push(message), setTimer: () => 0, clearTimer: () => {} });
const time = async (message) => { const started = performance.now(); posted.length = 0; await service.take({ type: 'open', ...message }); return { ms: performance.now() - started, answer: posted.find((one) => one.type === 'opened') }; };
const rows = [];
for (const file of readdirSync(samples)) {
  const text = readFileSync(new URL(file, samples), 'utf8');
  const first = await time({ key: `${file}-a`, text, language: 'zh-TW' });
  const again = await time({ key: `${file}-b`, text, language: 'zh-TW', checked: { finds: first.answer?.finds || [] } });
  if (!first.answer || !again.answer) continue;
  rows.push({ file, first: first.ms, again: again.ms });
}
const average = (key) => rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
const most = (key) => Math.max(...rows.map((row) => row[key]));
console.log(`${rows.length} panels: first opening ${average('first').toFixed(0)}ms on average (${most('first').toFixed(0)}ms at most), opened again ${average('again').toFixed(1)}ms (${most('again').toFixed(0)}ms at most)`);
