// Type check of the server and every module it shares with the page (tsconfig.json: JavaScript checked as TypeScript, nothing is built). The code was written without types, so
// there are errors that are only the type checker not knowing a thing (a function made with `log = () => {}` that is called with two arguments); they are counted per file in
// scripts/types-baseline.json and may only go DOWN: a file with more errors than its line, or a file that has errors and is not in it, fails. Fix a file, then run
// `node scripts/check-types.mjs --update` to write the lower numbers. A new file starts at zero.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(root, 'scripts', 'types-baseline.json');

/** { file: number of errors } from the text `tsc` prints (`path(line,col): error TS1234: message`). */
export function countErrors(output) {
  const counts = {};
  for (const line of String(output).split('\n')) {
    const match = /^([^\s(][^(]*)\(\d+,\d+\): error TS\d+:/.exec(line);
    if (match) counts[match[1].replace(/\\/g, '/')] = (counts[match[1].replace(/\\/g, '/')] || 0) + 1;
  }
  return counts;
}

/** The problems: files with more errors than the baseline allows. And the files that got better (told, not failed). */
export function compareToBaseline(counts, baseline) {
  const problems = [];
  const better = [];
  for (const [file, count] of Object.entries(counts)) {
    const allowed = baseline[file] || 0;
    if (count > allowed) problems.push(`${file}: ${count} type errors, at most ${allowed} are allowed`);
  }
  for (const [file, allowed] of Object.entries(baseline)) {
    const count = counts[file] || 0;
    if (count < allowed) better.push(`${file}: ${count} (was ${allowed})`);
  }
  return { problems, better };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const run = spawnSync(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(root, 'tsconfig.json'), '--pretty', 'false'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error) {
    console.error(`The type checker could not run: ${run.error.message}`);
    process.exit(1);
  }
  const counts = countErrors(`${run.stdout}\n${run.stderr}`);
  if (process.argv.includes('--update')) {
    const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(BASELINE, `${JSON.stringify(sorted, null, 2)}\n`);
    console.log(`Wrote ${Object.keys(sorted).length} files, ${Object.values(sorted).reduce((sum, count) => sum + count, 0)} errors.`);
    process.exit(0);
  }
  const baseline = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {};
  const { problems, better } = compareToBaseline(counts, baseline);
  if (better.length) console.log(`Better than the baseline (run with --update to keep it):\n${better.map((line) => `  - ${line}`).join('\n')}`);
  if (problems.length) {
    console.error(`Type check failed:\n${problems.map((line) => `  - ${line}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`Type check passed (${Object.values(counts).reduce((sum, count) => sum + count, 0)} errors, none more than the baseline).`);
}
