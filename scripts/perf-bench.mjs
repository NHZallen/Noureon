#!/usr/bin/env node
// Measures the app (docs/superpowers/specs/2026-12-03-performance-plan.md): micro benchmarks of the hot spots in Node (scripts/perf/benchmarks.mjs) and, with --static, the size of what the page loads at start.
//
//   node scripts/perf-bench.mjs                              run every benchmark, print the table
//   node scripts/perf-bench.mjs --only history-index-build   one benchmark
//   node scripts/perf-bench.mjs --out docs/perf/baseline.json   keep the numbers
//   node scripts/perf-bench.mjs --compare docs/perf/baseline.json [--tolerance 1.25]   print the change of each number against a file; exit 1 when a benchmark is slower than the tolerance
//                                                            (times are compared as a ratio of the medians) or its output is not the same as before (the work must give the same answer)
//   node scripts/perf-bench.mjs --static dist                the bytes of the page's own scripts and styles at start (needs `npm run build`), kept in the file too; here the tolerance is 1.0: a byte more is a regression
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
    note = `   ${before.median} ms → ${ratio <= 1 ? `${(1 / ratio).toFixed(2)}x faster` : `${ratio.toFixed(2)}x slower`}`;
    if (ratio > tolerance) { note += '  REGRESSION'; failed = true; }
    if (before.output !== result.output) { note += '  OUTPUT CHANGED'; failed = true; }
  }
  console.log(result.name.padEnd(30), String(result.median).padStart(11), String(result.min).padStart(9), String(result.max).padStart(9), note);
}
if (report.static) {
  const before = base?.static;
  const line = `start bytes: ${report.static.bytes} (gzip ${report.static.gzip}, js gzip ${report.static.js}) in ${report.static.files} files`;
  if (before) {
    const worse = report.static.bytes > before.bytes || report.static.gzip > before.gzip;
    console.log(line, `  before ${before.bytes} / ${before.gzip}${worse ? '  REGRESSION' : ''}`);
    if (worse) failed = true;
  } else console.log(line);
}
const out = option('--out');
if (out) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
if (failed) process.exit(1);
