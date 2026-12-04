// Markup made by putting values into a template literal (`<p>${title}</p>`) and handed to innerHTML is safe only when its author remembered to escape each value. The `html` template of
// src/app/ui/dom/safe-html.js escapes every value by itself, so a new screen is written with it. This counts the places of the old kind (an assignment to innerHTML or outerHTML, or a call of
// insertAdjacentHTML, with a template literal that holds a `${}` and is not made by `html`) for each file, writes them in scripts/html-baseline.json, and lets them only go DOWN: a file that gets one more fails;
// a screen that is moved to `html` lowers its line (`node scripts/check-html.mjs --update` writes the new numbers).

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = join(root, 'scripts', 'html-baseline.json');
const TEMPLATE = '`((?:[^`\\\\]|\\\\.)*)`';
const ASSIGNMENT = new RegExp(`(?:innerHTML|outerHTML)\\s*\\+?=\\s*${TEMPLATE}`, 'g');
const ADJACENT = new RegExp(`insertAdjacentHTML\\(\\s*['"][A-Za-z]+['"]\\s*,\\s*${TEMPLATE}`, 'g');

/** How many templates with a `${}` are handed to innerHTML, outerHTML or insertAdjacentHTML in `source` (a template made by `html` is `String(html\`…\`)`, not a bare template, so it is not counted). */
export function countUnsafeTemplates(source) {
  let count = 0;
  for (const pattern of [ASSIGNMENT, ADJACENT]) for (const match of String(source).matchAll(pattern)) if (match[1].includes('${')) count += 1;
  return count;
}

const filesUnder = (directory) => readdirSync(directory).flatMap((name) => {
  const path = join(directory, name);
  return statSync(path).isDirectory() ? filesUnder(path) : /\.js$/.test(name) ? [path] : [];
});

export function countAll() {
  const counts = {};
  for (const path of filesUnder(join(root, 'src'))) {
    const count = countUnsafeTemplates(readFileSync(path, 'utf8'));
    if (count) counts[relative(root, path).split('\\').join('/')] = count;
  }
  return counts;
}

export function compare(counts, baseline) {
  const problems = [];
  const better = [];
  for (const [file, count] of Object.entries(counts)) if (count > (baseline[file] || 0)) problems.push(`${file}: ${count} templates go to innerHTML with values in them, at most ${baseline[file] || 0} are allowed (write the markup with html\`…\` from src/app/ui/dom/safe-html.js)`);
  for (const [file, allowed] of Object.entries(baseline)) if ((counts[file] || 0) < allowed) better.push(`${file}: ${counts[file] || 0} (was ${allowed})`);
  return { problems, better };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const counts = countAll();
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (process.argv.includes('--update')) {
    writeFileSync(BASELINE, `${JSON.stringify(Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);
    console.log(`Wrote ${Object.keys(counts).length} files, ${total} templates.`);
    process.exit(0);
  }
  const { problems, better } = compare(counts, existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, 'utf8')) : {});
  if (better.length) console.log(`Better than the baseline (run with --update to keep it):\n${better.map((line) => `  - ${line}`).join('\n')}`);
  if (problems.length) {
    console.error(`HTML check failed:\n${problems.map((line) => `  - ${line}`).join('\n')}`);
    process.exit(1);
  }
  console.log(`HTML check passed (${total} templates with values in ${Object.keys(counts).length} files, none more than the baseline).`);
}
