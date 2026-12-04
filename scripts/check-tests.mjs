// Tests that read the TEXT of a source file and check it with a pattern (`assert.match(source, /titleHTML: highlightText\(/)`) say how a thing is written, not what it does: a change that keeps
// the behaviour and writes the code another way fails them, and a change that keeps the words and breaks the behaviour passes. They were useful as guards while the code was being taken apart,
// and 143 of them are left. This counts them for each test file (a line that reads a .js or .mjs file of src/ or server/ as text, through readSource, readFileSync, projectFile and the like),
// writes the counts in scripts/tests-source-reads-baseline.json, and lets them only go DOWN: a test written as a check of behaviour is the way to add a test; a new read of source text fails.
// (`node scripts/check-tests.mjs --update` writes the lower numbers after a test is turned into one of behaviour.)

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(root, 'scripts', 'tests-source-reads-baseline.json');
export const SOURCE_READ = /(?:readSource|readFileSync|projectFile|readText|readProject)\([^)]*['"`][^'"`]*(?:src|server)\/[^'"`]*\.m?js['"`]/;

const filesUnder = (directory) => readdirSync(directory).flatMap((name) => {
  const path = join(directory, name);
  return statSync(path).isDirectory() ? filesUnder(path) : /\.js$/.test(name) ? [path] : [];
});

/** How many lines of `source` read the text of a source file. */
export const countSourceReads = (source) => String(source).split('\n').filter((line) => SOURCE_READ.test(line)).length;

export function countAll() {
  const counts = {};
  for (const path of filesUnder(join(root, 'tests'))) {
    const count = countSourceReads(readFileSync(path, 'utf8'));
    if (count) counts[relative(root, path).split('\\').join('/')] = count;
  }
  return counts;
}

export function compare(counts, baseline) {
  const problems = [];
  const better = [];
  for (const [file, count] of Object.entries(counts)) if (count > (baseline[file] || 0)) problems.push(`${file}: reads the text of a source file ${count} times, at most ${baseline[file] || 0} are allowed (write the test as a check of what the code does)`);
  for (const [file, allowed] of Object.entries(baseline)) if ((counts[file] || 0) < allowed) better.push(`${file}: ${counts[file] || 0} (was ${allowed})`);
  return { problems, better };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const counts = countAll();
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (process.argv.includes('--update')) {
    writeFileSync(BASELINE, `${JSON.stringify(Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);
    console.log(`Wrote ${Object.keys(counts).length} files, ${total} reads.`);
    process.exit(0);
  }
  const { problems, better } = compare(counts, existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {});
  if (better.length) console.log(`Better than the baseline (run with --update to keep it):\n${better.map((line) => `  - ${line}`).join('\n')}`);
  if (problems.length) {
    console.error(`Test check failed:\n${problems.map((line) => `  - ${line}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`Test check passed (${total} reads of source text in ${Object.keys(counts).length} test files, none more than the baseline).`);
}
