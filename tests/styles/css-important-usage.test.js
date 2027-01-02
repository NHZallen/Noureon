import assert from 'node:assert/strict';
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';

import { projectFile, readSource } from '../helpers/source-guards.js';

const allowedCategories = new Set([
  'required: accessibility',
  'required: third-party override',
  'required: mobile override',
  'required: regression override / legacy compatibility',
  'unknown: needs manual visual review'
]);

const documentedImportantUsage = {
  // (Every field sets its own ground and padding: the arrow of a select stays over them.)
  'src/styles/select-arrow.css': {
    max: 5,
    category: 'required: regression override / legacy compatibility'
  },
  // (The rules of a page for every input give it a height, a ground and a border of a field.)
  'src/styles/checkbox.css': {
    max: 11,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/base.css': {
    max: 2,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/chat.css': {
    max: 17,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/chat-streaming.css': {
    max: 2,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/chat-prose.css': {
    max: 2,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/chat-generated-image.css': {
    max: 2,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/conversation-search.css': {
    max: 21,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/desktop-composer-layout.css': {
    max: 38,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/layout.css': {
    max: 5,
    category: 'required: accessibility'
  },
  'src/styles/input-polish.css': {
    max: 34,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/mobile.css': {
    max: 41,
    category: 'required: mobile override'
  },
  'src/styles/password-recovery.css': {
    max: 4,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/browser-panel-composer.css': {
    max: 4,
    category: 'required: mobile override'
  },
  'src/styles/mobile-composer-layout.css': {
    max: 7,
    category: 'required: mobile override'
  },
  'src/styles/side-panel.css': {
    max: 21,
    category: 'required: mobile override'
  },
  'src/styles/modals.css': {
    max: 11,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/model-council.css': {
    max: 15,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/memory-notes.css': {
    max: 12,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/shortcuts.css': {
    max: 8,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/browser-agent-settings.css': {
    max: 24,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/rail.css': {
    max: 52,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/settings-cards.css': {
    max: 30,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/personalization.css': {
    max: 88,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/regression-overrides.css': {
    max: 249,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/settings.css': {
    max: 230,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/settings-danger.css': {
    max: 26,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/settings-desktop.css': {
    max: 71,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/settings-mobile.css': {
    max: 137,
    category: 'required: mobile override'
  },
  'src/styles/settings-motion.css': {
    max: 9,
    category: 'required: mobile override'
  },
  'src/styles/settings-output-translator.css': {
    max: 61,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/settings-theme-bubble.css': {
    max: 57,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/sidebar.css': {
    max: 5,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/user-settings.css': {
    max: 46,
    category: 'required: regression override / legacy compatibility'
  },
  'src/styles/typography.css': {
    max: 63,
    category: 'required: regression override / legacy compatibility'
  }
};

const importantAuditPattern =
  /important-audit:\s*(required: accessibility|required: third-party override|required: mobile override|required: regression override \/ legacy compatibility|unknown: needs manual visual review)\s+-\s+\S/i;

function listCssFiles(dir = projectFile('src', 'styles')) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listCssFiles(path);
    if (!path.endsWith('.css')) return [];
    return relative(projectFile(), path).replace(/\\/g, '/');
  });
}

function countImportant(source) {
  return (source.match(/!important/g) || []).length;
}

function fileImportantCounts() {
  return listCssFiles()
    .map((file) => ({ file, count: countImportant(readSource(file)) }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count || a.file.localeCompare(b.file));
}

test('CSS important usage is categorized, capped, and reported by file', () => {
  const counts = fileImportantCounts();
  const total = counts.reduce((sum, { count }) => sum + count, 0);

  console.log(
    [
      `CSS !important total: ${total}`,
      ...counts.map(({ file, count }) => `CSS !important ${count}: ${file}`)
    ].join('\n')
  );

  const undocumentedFiles = counts
    .map(({ file }) => file)
    .filter((file) => !documentedImportantUsage[file]);
  assert.deepEqual(
    undocumentedFiles,
    [],
    'CSS files with !important must be added to the documented exception map'
  );

  const staleDocumentedFiles = Object.keys(documentedImportantUsage).filter((file) => {
    const source = readSource(file);
    return countImportant(source) === 0 && documentedImportantUsage[file].max !== 0;
  });
  assert.deepEqual(
    staleDocumentedFiles,
    [],
    'Remove stale !important exceptions after a CSS file no longer needs them'
  );

  counts.forEach(({ file, count }) => {
    const entry = documentedImportantUsage[file];
    assert.ok(allowedCategories.has(entry.category), `${file} has an unknown !important category`);
    assert.ok(
      count <= entry.max,
      `${file} has ${count} !important rules, above documented cap ${entry.max}`
    );
  });
});

test('CSS files with remaining important rules include an explanatory audit comment', () => {
  fileImportantCounts().forEach(({ file }) => {
    const source = readSource(file);
    assert.match(
      source,
      importantAuditPattern,
      `${file} must explain why its remaining !important rules are still required`
    );
  });
});
