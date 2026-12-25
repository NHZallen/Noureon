import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = process.cwd();
const ignoredSourceDirectories = new Set(['node_modules', 'dist']);

const KiB = 1024;

// Budgets are calibrated against LF line endings (what CI checks out). On Windows,
// core.autocrlf inflates every working-tree text file by one byte per line, so a commit
// could pass in CI and fail locally. Measure text files as if their line endings were LF.
const textExtensions = new Set(['.js', '.mjs', '.css', '.md', '.html', '.json', '.svg', '.txt']);

function measuredSize(filePath) {
  if (!textExtensions.has(extname(filePath))) return statSync(filePath).size;
  const raw = readFileSync(filePath);
  let crlfPairs = 0;
  for (let i = raw.indexOf(13); i !== -1; i = raw.indexOf(13, i + 1)) {
    if (raw[i + 1] === 10) crlfPairs += 1;
  }
  return raw.byteLength - crlfPairs;
}

function bytes(kib) {
  return Math.round(kib * KiB);
}

function formatBytes(value) {
  return `${(value / KiB).toFixed(1)} KB`;
}

function formatOptionalBytes(value) {
  return value == null ? '-' : formatBytes(value);
}

function normalizePath(filePath) {
  return relative(root, filePath).replace(/\\/g, '/');
}

function collectFiles(directory, predicate = () => true) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      if (ignoredSourceDirectories.has(entry.name)) return [];
      return collectFiles(join(directory, entry.name), predicate);
    }
    if (!entry.isFile()) return [];
    const filePath = join(directory, entry.name);
    if (!predicate(filePath)) return [];
    return [{
      filePath,
      path: normalizePath(filePath),
      size: measuredSize(filePath)
    }];
  });
}

function findFile(files, path) {
  return files.find((file) => file.path === path);
}

function topFiles(files, count) {
  return [...files].sort((a, b) => b.size - a.size).slice(0, count);
}

function buildBudgetItem({ label, file, transitionalLimit, v5Target, gzipSize, gzipTransitionalLimit, gzipV5Target }) {
  const overTransitional = file.size > transitionalLimit;
  const overTarget = v5Target != null && file.size > v5Target;
  const overGzipTransitional = gzipSize != null && gzipTransitionalLimit != null && gzipSize > gzipTransitionalLimit;
  const overGzipTarget = gzipSize != null && gzipV5Target != null && gzipSize > gzipV5Target;
  const status = overTransitional || overGzipTransitional
    ? 'FAIL'
    : (overTarget || overGzipTarget ? 'DEBT' : 'PASS');

  return {
    status,
    label,
    path: file.path,
    current: file.size,
    transitionalLimit,
    v5Target,
    gzipSize,
    gzipTransitionalLimit,
    gzipV5Target
  };
}

function printGroup(title, items) {
  const failed = items.filter((item) => item.status === 'FAIL');
  const debt = items.filter((item) => item.status === 'DEBT');
  const groupStatus = failed.length > 0 ? 'FAIL' : 'PASS';

  console.log(`\n## ${title}: ${groupStatus}`);
  for (const item of items) {
    const debtText = item.status === 'DEBT' ? ' (above target)' : '';
    const gzipText = item.gzipSize == null
      ? ''
      : ` | gzip ${formatBytes(item.gzipSize)} / transitional ${formatOptionalBytes(item.gzipTransitionalLimit)} / target ${formatOptionalBytes(item.gzipV5Target)}`;
    console.log(
      `${item.status.padEnd(4)} ${item.label}: ${formatBytes(item.current)} / transitional ${formatBytes(item.transitionalLimit)} / target ${formatOptionalBytes(item.v5Target)}${gzipText} | ${item.path}${debtText}`
    );
  }
  if (debt.length > 0) {
    console.log(`Debt owners: ${debt.map((item) => item.path).join(', ')}`);
  }
  return failed;
}

const sourceFiles = collectFiles(join(root, 'src'));
const cssFiles = sourceFiles.filter((file) => file.path.endsWith('.css'));
const testFiles = collectFiles(join(root, 'tests'), (filePath) => filePath.endsWith('.test.js'));
const distFiles = collectFiles(join(root, 'dist')).map((file) => ({
  ...file,
  gzipSize: gzipSync(readFileSync(file.filePath)).byteLength
}));

const runtimeBudgetDefinitions = [
  { label: 'shell', path: 'src/app/runtime/shell/shell.js', transitionalLimit: bytes(52), v5Target: bytes(55) },
  { label: 'page features', path: 'src/app/runtime/shell/page-features.js', transitionalLimit: bytes(12), v5Target: bytes(16) },
  { label: 'settings auth provider lifecycle', path: 'src/app/runtime/settings/settings-auth-provider-lifecycle.js', transitionalLimit: bytes(14), v5Target: bytes(16) },
  { label: 'submit input council lifecycle', path: 'src/app/runtime/shell/submit-input-council-lifecycle.js', transitionalLimit: bytes(29), v5Target: bytes(30) },
  { label: 'app bootstrap lifecycle', path: 'src/app/runtime/features/app-bootstrap-lifecycle.js', transitionalLimit: bytes(25), v5Target: bytes(35) },
  { label: 'settings sync vault controls', path: 'src/app/runtime/settings/settings-sync-vault-controls.js', transitionalLimit: bytes(20), v5Target: bytes(20) },
  { label: 'council controls lifecycle', path: 'src/app/runtime/council/council-controls-lifecycle.js', transitionalLimit: bytes(18), v5Target: bytes(20) },
  { label: 'workspace features', path: 'src/app/runtime/shell/workspace-features.js', transitionalLimit: bytes(16), v5Target: bytes(20) }
];

const cssBudgetDefinitions = [
  { label: 'largest CSS file', file: topFiles(cssFiles, 1)[0], transitionalLimit: bytes(26), v5Target: bytes(24) },
  { label: 'chat CSS', path: 'src/styles/chat.css', transitionalLimit: bytes(19), v5Target: bytes(24) },
  { label: 'personalization CSS', path: 'src/styles/personalization.css', transitionalLimit: bytes(40), v5Target: bytes(24) },
  { label: 'settings base CSS', path: 'src/styles/settings.css', transitionalLimit: bytes(32), v5Target: bytes(24) },
  { label: 'settings mobile CSS', path: 'src/styles/settings-mobile.css', transitionalLimit: bytes(18), v5Target: bytes(12) },
  { label: 'settings provider CSS', path: 'src/styles/settings-provider-management.css', transitionalLimit: bytes(10), v5Target: bytes(8) },
  { label: 'settings desktop CSS', path: 'src/styles/settings-desktop.css', transitionalLimit: bytes(10), v5Target: bytes(8) }
];

const testBudgetDefinitions = [
  { label: 'largest test file', file: topFiles(testFiles, 1)[0], transitionalLimit: bytes(140), v5Target: bytes(120) },
  { label: 'settings lifecycle tests', path: 'tests/runtime-settings-auth-provider-lifecycle.test.js', transitionalLimit: bytes(35), v5Target: bytes(35) },
  { label: 'settings UI regressions', path: 'tests/ui/settings-regressions.test.js', transitionalLimit: bytes(30), v5Target: bytes(30) },
  { label: 'app data replacement tests', path: 'tests/runtime-app-data-replacements.test.js', transitionalLimit: bytes(25), v5Target: bytes(25) }
];

const buildJsFiles = distFiles.filter((file) => extname(file.filePath) === '.js');
const buildCssFiles = distFiles.filter((file) => extname(file.filePath) === '.css');
const shellChunk = buildJsFiles.find((file) => /^shell-[\w-]{6,}\.js$/.test(basename(file.filePath)));
// File generator and preview libraries load only when someone makes or
// previews that kind of file (and the service worker never precaches them),
// so they have a budget of their own instead of counting as startup code.
// (transformers.web: the library of Whisper as the worker of speech to text takes it.)
const ON_DEMAND_CHUNK = /^(?:vendor-(?:docx|xlsx|pptx|pdf|whisper)(?:-preview)?-|transformers\.web-)/;
// MathJax with its glyph outlines, loaded only for PDFs with display formulas.
const MATH_CHUNK = /^vendor-pdf-math-/;
const mathChunk = buildJsFiles.find((file) => MATH_CHUNK.test(basename(file.filePath)));
const onDemandJsFiles = buildJsFiles.filter((file) => ON_DEMAND_CHUNK.test(basename(file.filePath)) && file !== mathChunk);
// The update notes of one language (src/data/update-logs/translations.js), loaded only when the new-version window shows them and never
// precached; they grow with every release, so they have a budget of their own.
const updateNotesFiles = buildJsFiles.filter((file) => /^update-notes-/.test(basename(file.filePath)));
// The dictionary that writes Simplified Chinese in Traditional characters, loaded only when a dictation needs it (ui/voice/voice-text.js).
const chineseDictionaryChunk = buildJsFiles.find((file) => /^vendor-opencc-/.test(basename(file.filePath)));
const startupJsFiles = buildJsFiles.filter((file) => !onDemandJsFiles.includes(file) && file !== mathChunk && file !== chineseDictionaryChunk && !updateNotesFiles.includes(file));
// The interface texts (src/data/i18n/parts, every language side by side) are one startup chunk of their own; NOU-17 splits them by language.
const i18nChunk = topFiles(buildJsFiles.filter((file) => /^i18n-/.test(basename(file.filePath))), 1)[0];
const pdfWorker = distFiles.find((file) => /^pdf\.worker\.min-[^/]+\.mjs$/.test(basename(file.filePath)));
const buildBudgetDefinitions = existsSync(join(root, 'dist'))
  ? [
      { label: 'largest JS chunk', file: topFiles(startupJsFiles, 1)[0], transitionalLimit: bytes(315), v5Target: bytes(300), gzipTransitionalLimit: bytes(110), gzipV5Target: bytes(110) },
      { label: 'startup interface texts (i18n chunk)', file: i18nChunk, transitionalLimit: bytes(300), v5Target: bytes(80), gzipTransitionalLimit: bytes(90), gzipV5Target: bytes(25) },
      { label: 'largest update notes translation', file: topFiles(updateNotesFiles, 1)[0], transitionalLimit: bytes(460), v5Target: bytes(460), gzipTransitionalLimit: bytes(96), gzipV5Target: bytes(96) },
      { label: 'largest on-demand file library chunk', file: topFiles(onDemandJsFiles, 1)[0], transitionalLimit: bytes(1100), v5Target: bytes(1000), gzipTransitionalLimit: bytes(380), gzipV5Target: bytes(360) },
      { label: 'Chinese character dictionary', file: chineseDictionaryChunk, transitionalLimit: bytes(1100), v5Target: bytes(1100), gzipTransitionalLimit: bytes(480), gzipV5Target: bytes(480) },
      { label: 'PDF formula typesetter', file: mathChunk, transitionalLimit: bytes(1700), v5Target: bytes(1650), gzipTransitionalLimit: bytes(580), gzipV5Target: bytes(560) },
      { label: 'PDF preview worker', file: pdfWorker, transitionalLimit: bytes(1400), v5Target: bytes(1300), gzipTransitionalLimit: bytes(420), gzipV5Target: bytes(400) },
      { label: 'shell chunk', file: shellChunk, transitionalLimit: bytes(255), v5Target: bytes(260), gzipTransitionalLimit: bytes(75), gzipV5Target: bytes(75) },
      { label: 'largest CSS asset', file: topFiles(buildCssFiles, 1)[0], transitionalLimit: bytes(157), v5Target: bytes(160), gzipTransitionalLimit: bytes(29), gzipV5Target: bytes(28) }
    ]
  : [];

function resolveBudgetItems(definitions, files) {
  return definitions.flatMap((definition) => {
    const file = definition.file || findFile(files, definition.path);
    if (!file) return [];
    return buildBudgetItem({
      ...definition,
      file,
      gzipSize: definition.file?.gzipSize ?? file.gzipSize
    });
  });
}

const runtimeItems = resolveBudgetItems(runtimeBudgetDefinitions, sourceFiles);
const cssItems = resolveBudgetItems(cssBudgetDefinitions, cssFiles);
const testItems = resolveBudgetItems(testBudgetDefinitions, testFiles);
const buildItems = resolveBudgetItems(buildBudgetDefinitions, distFiles);

console.log('# Grouped size budget report');
console.log('Hard failures use transitional limits. Long-term targets are shown as debt and do not fail this gate yet.');
console.log('dist/ is ignored as review source and reported only as generated build output when present.');

const failures = [
  ...printGroup('Runtime source budgets', runtimeItems),
  ...printGroup('CSS budgets', cssItems),
  ...printGroup('Test file budgets', testItems),
  ...(buildItems.length > 0 ? printGroup('Build output budgets', buildItems) : [])
];

console.log('\n## Largest source files');
for (const file of topFiles(sourceFiles, 12)) {
  console.log(`${formatBytes(file.size).padStart(9)} | ${file.path}`);
}

if (failures.length > 0) {
  console.error(`\nFound ${failures.length} file(s) over transitional size limits.`);
  process.exit(1);
}

console.log('\nOK: all grouped size budgets are within transitional limits.');
