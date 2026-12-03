#!/usr/bin/env node
// Measures the app (docs/superpowers/specs/2026-12-03-performance-plan.md): micro benchmarks of the hot spots in Node (scripts/perf/benchmarks.mjs) and, with --static, the size of what the page loads at start (a growth of more than 0.5% is a regression).
//
//   node scripts/perf-bench.mjs                              run every benchmark, print the table
//   node scripts/perf-bench.mjs --only history-index-build   one benchmark
//   node scripts/perf-bench.mjs --out docs/perf/baseline.json   keep the numbers
//   node scripts/perf-bench.mjs --compare docs/perf/baseline.json [--tolerance 1.25]   print the change of each number against a file; exit 1 when a benchmark is slower than the tolerance
//                                                            (the smallest rounds are compared as a ratio; the medians are shown) or its output is not the same as before (the work must give the same answer)
//   node scripts/perf-bench.mjs --static dist                the bytes of the page's own scripts and styles at start (needs `npm run build`), kept in the file too; here the tolerance is 0.5%: the bytes are exact, but a few bytes of a new line are no regression
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { BENCHMARKS } from './perf/benchmarks.mjs';
import { runBench } from './perf/runner.mjs';

const args = process.argv.slice(2);
const option = (name, fallback = '') => { const at = args.indexOf(name); return at >= 0 && args[at + 1] !== undefined ? args[at + 1] : fallback; };
const only = option('--only');
const tolerance = Number(option('--tolerance', '1.25'));
const staticDir = option('--static');

function staticSizes(dir) {
  const html = readFileSync(`${dir}/index.html`, 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g)].map((match) => match[1]);
  const files = refs.map((ref) => { const bytes = readFileSync(`${dir}${ref}`); return { ref, bytes: bytes.length, gzip: gzipSync(bytes, { level: 6 }).length }; });
  return { files: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0), gzip: files.reduce((sum, file) => sum + file.gzip, 0), js: files.filter((file) => file.ref.endsWith('.js')).reduce((sum, file) => sum + file.gzip, 0) };
}

const results = BENCHMARKS.filter((bench) => !only || bench.name === only).map((bench) => runBench(bench));
const report = { node: process.version, at: new Date().toISOString(), benchmarks: Object.fromEntries(results.map((result) => [result.name, result])) };
if (staticDir) report.static = staticSizes(staticDir);

const compareFile = option('--compare');
const base = compareFile && existsSync(compareFile) ? JSON.parse(readFileSync(compareFile, 'utf8')) : null;
let failed = false;
console.log('benchmark'.padEnd(30), 'median ms'.padStart(11), 'min'.padStart(9), 'max'.padStart(9), base ? '   before → change' : '');
for (const result of results) {
  let note = '';
  const before = base?.benchmarks?.[result.name];
  if (before) {
    const ratio = result.median / before.median;
    // A machine can only add time to a round, never take it away: the smallest round is the steadiest number, so the verdict is made on the smallest rounds (the medians are shown).
    const floorRatio = result.min / before.min;
    note = `   ${before.median} ms → ${ratio <= 1 ? `${(1 / ratio).toFixed(2)}x faster` : `${ratio.toFixed(2)}x slower`}`;
    if (floorRatio > tolerance) { note += '  REGRESSION'; failed = true; }
    if (before.output !== result.output) { note += '  OUTPUT CHANGED'; failed = true; }
  }
  console.log(result.name.padEnd(30), String(result.median).padStart(11), String(result.min).padStart(9), String(result.max).padStart(9), note);
}
if (report.static) {
  const before = base?.static;
  const line = `start bytes: ${report.static.bytes} (gzip ${report.static.gzip}, js gzip ${report.static.js}) in ${report.static.files} files`;
  if (before) {
    const worse = report.static.bytes > before.bytes * 1.005 || report.static.gzip > before.gzip * 1.005;
    console.log(line, `  before ${before.bytes} / ${before.gzip}${worse ? '  REGRESSION' : ''}`);
    if (worse) failed = true;
  } else console.log(line);
}
const out = option('--out');
if (out) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
if (failed) process.exit(1);
