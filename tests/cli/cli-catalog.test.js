import assert from 'node:assert/strict';
import test from 'node:test';

import { existsSync, readFileSync } from 'node:fs';

import { CLI_CATEGORIES, CLI_DOWNLOAD_HOSTS, OFFICIAL_CLI_CATALOG, getCliTool, isCliReady, normalizeCliIds, normalizeCliVersions, validateCliManifest } from '../../src/data/cli-catalog.js';
import { CLI_USAGE, cliUsage } from '../../src/data/cli-usage.js';
import { cliDescription, loadCliWords } from '../../src/app/ui/cli/cli-words.js';
import { CLI_TEXTS, cliText } from '../../src/app/runtime/cli/cli-texts.js';

test('the store has the official tools, each a well formed manifest, and the ones still waiting for something are not usable yet', () => {
  const ids = OFFICIAL_CLI_CATALOG.map((tool) => tool.id);
  assert.deepEqual(ids.slice(0, 8), ['officecli', 'ffmpeg', 'yt-dlp', 'twitter-cli', 'rdt-cli', 'csvkit', 'pandoc', 'sox']);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
  assert.equal(ids.length, 46);
  for (const tool of OFFICIAL_CLI_CATALOG) assert.ok(CLI_CATEGORIES.includes(tool.category), `${tool.id} has a group`);
  for (const tool of OFFICIAL_CLI_CATALOG) assert.deepEqual(validateCliManifest(tool), [], tool.id);
  assert.equal(OFFICIAL_CLI_CATALOG.filter(isCliReady).length, ids.length, 'everything in the store works now');
  for (const tool of OFFICIAL_CLI_CATALOG.filter((entry) => !isCliReady(entry))) assert.ok(tool.needs.length > 0, `${tool.id} says what it waits for`);
  assert.equal(getCliTool('twitter-cli').kind, 'pip');
  assert.equal(getCliTool('nothing'), null);
});

test('every program is pinned to a version and a hash, and fetched from an allowed host', () => {
  for (const tool of OFFICIAL_CLI_CATALOG.filter((entry) => entry.kind === 'binary' && isCliReady(entry))) {
    const artifact = tool.artifacts['linux-x64'];
    assert.match(artifact.sha256, /^[0-9a-f]{64}$/);
    assert.ok(CLI_DOWNLOAD_HOSTS.includes(new URL(artifact.url).hostname));
    assert.doesNotMatch(artifact.url, /\/latest\//, 'a rolling release would change under its hash');
  }
  for (const tool of OFFICIAL_CLI_CATALOG.filter((entry) => entry.kind === 'pip')) assert.match(tool.pip.version, /^\d+(\.\d+)+$/, 'a package is pinned to a version');
});

test('a tool that is only listed needs no program yet, but a tool that is ready does', () => {
  const listed = { ...getCliTool('officecli'), status: 'soon', needs: ['something'], version: undefined, artifacts: undefined };
  assert.deepEqual(validateCliManifest(listed), []);
  assert.ok(validateCliManifest({ ...listed, status: 'ready' }).some((problem) => /artifact|version/.test(problem)), 'ready without a program is refused');
  assert.ok(validateCliManifest({ ...listed, status: 'ready', version: '3.1' }).some((problem) => /artifact/.test(problem)));
});

test('Pandoc is taken out of an archive: the archive is pinned as a whole and the one file in it is named; SoX is the image\'s own program', () => {
  const pandoc = getCliTool('pandoc');
  const artifact = pandoc.artifacts['linux-x64'];
  assert.equal(artifact.file, 'pandoc');
  assert.match(artifact.url, /\/3\.12\/pandoc-3\.12-linux-amd64\.tar\.gz$/);
  assert.deepEqual({ ...artifact.archive }, { format: 'tar.gz', member: 'pandoc-3.12/bin/pandoc', size: 165299760 });
  const problems = (archive) => validateCliManifest({ ...pandoc, artifacts: { 'linux-x64': { ...artifact, archive } } });
  assert.deepEqual(problems(artifact.archive), []);
  assert.ok(problems({ ...artifact.archive, format: 'zip' }).includes('artifact archive format'));
  assert.ok(problems({ ...artifact.archive, member: '../bin/pandoc' }).includes('artifact archive member'));
  assert.ok(problems({ ...artifact.archive, member: '/bin/pandoc' }).includes('artifact archive member'));
  assert.ok(problems({ ...artifact.archive, size: 500 * 1024 * 1024 }).includes('artifact archive size'));
  assert.ok(problems(undefined).length === 0, 'a plain file has no archive');
  assert.ok(problems(null).includes('artifact archive format'));

  assert.match(cliUsage('pandoc'), /--pdf-engine=xelatex -V CJKmainfont="Noto Sans TC"/, 'the model is told how to make a PDF with Chinese text (LaTeX is in the image)');

  const sox = getCliTool('sox');
  assert.equal(sox.kind, 'image');
  assert.equal(sox.image.command, 'sox');
  assert.equal(sox.artifacts, undefined, 'nothing is fetched');
  assert.deepEqual(validateCliManifest(sox), []);
  assert.ok(validateCliManifest({ ...sox, image: undefined }).includes('image command'));
  assert.ok(validateCliManifest({ ...sox, image: { command: 'a b' } }).includes('image command'));
});

test('a manifest is refused for what is wrong with it', () => {
  const base = OFFICIAL_CLI_CATALOG[0];
  const problems = (change) => validateCliManifest({ ...base, ...change });
  assert.ok(problems({ id: 'Bad Id' }).includes('id'));
  assert.ok(problems({ kind: 'script' }).includes('kind'));
  assert.ok(problems({ status: 'maybe' }).includes('status'));
  assert.ok(problems({ env: { lower: 'x' } }).some((problem) => /env/.test(problem)));
  assert.ok(validateCliManifest({ ...OFFICIAL_CLI_CATALOG[3], pip: { package: '', version: '1', command: 'x' } }).some((problem) => /pip/.test(problem)));
  assert.deepEqual(validateCliManifest(null), ['not an object']);
});

test('the settings keep ids and versions that look like them, once each', () => {
  assert.deepEqual(normalizeCliIds(['officecli', 'officecli', 'Bad Id', 7, 'ffmpeg']), ['officecli', 'ffmpeg']);
  assert.deepEqual(normalizeCliIds('officecli'), []);
  assert.deepEqual(normalizeCliVersions({ officecli: '1.0.153', 'Bad Id': '1', ffmpeg: 3, x: '' }), { officecli: '1.0.153' });
  assert.deepEqual(normalizeCliVersions([1]), {});
});

test('the words of the CLI tools are in all five languages with the same keys; the page is called 擴充 (Extensions); Chinese calls the tools 命令工具 and the others CLI', () => {
  const languages = Object.keys(CLI_TEXTS);
  assert.deepEqual(languages, ['zh-TW', 'en', 'fr', 'ru', 'es']);
  const keys = Object.keys(CLI_TEXTS.en).sort();
  for (const language of languages) {
    assert.deepEqual(Object.keys(CLI_TEXTS[language]).sort(), keys, language);
    for (const key of keys) assert.ok(String(CLI_TEXTS[language][key]).trim(), `${language} ${key}`);
  }
  assert.equal(cliText('zh-TW', 'entry'), '擴充');
  assert.equal(cliText('zh-TW', 'kindCli'), '命令工具');
  for (const language of ['en', 'fr', 'ru', 'es']) assert.equal(cliText(language, 'kindCli'), 'CLI');
  assert.deepEqual(['en', 'fr', 'ru', 'es'].map((language) => cliText(language, 'entry')), ['Extensions', 'Extensions', 'Расширения', 'Extensiones']);
  assert.equal(cliText('en', 'added_notice', { name: 'FFmpeg' }), 'Added “FFmpeg”. Type @ to use it');
  assert.equal(cliText('xx', 'back'), 'Back', 'English for a language it does not have');
});

test('every tool has its words in the five languages and its instructions for the model; a tool that has a picture of its own has the file', async () => {
  const ids = OFFICIAL_CLI_CATALOG.map((tool) => tool.id).sort();
  for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) {
    const words = await loadCliWords(language);
    assert.deepEqual(Object.keys(words).sort(), ids, language);
    for (const tool of OFFICIAL_CLI_CATALOG) assert.ok(cliDescription(words, tool).length > 5, `${language} ${tool.id}`);
  }
  assert.deepEqual(Object.keys(CLI_USAGE).sort(), ids);
  for (const id of ids) assert.ok(cliUsage(id).trim().length > 20 && cliUsage(id).length <= 8000, id);
  assert.equal(cliUsage('nothing'), '');
  for (const tool of OFFICIAL_CLI_CATALOG.filter((entry) => entry.icon?.startsWith('/'))) assert.ok(existsSync(new URL(`../../public${tool.icon}`, import.meta.url)), tool.icon);
});

test('a program of the image is in the image the Dockerfile builds, and a Python tool is pinned', () => {
  const dockerfile = readFileSync(new URL('../../sandbox-host/Dockerfile', import.meta.url), 'utf8');
  // The command of each image tool, by the line of the Dockerfile that brings it.
  const brought = { tesseract: 'tesseract-ocr', pdftotext: 'poppler-utils', gs: 'ghostscript', 'ebook-convert': 'calibre', qpdf: 'qpdf', convert: 'imagemagick', exiftool: 'libimage-exiftool-perl', 'heif-convert': 'libheif-examples', rembg: 'rembg_cli.py', aria2c: 'aria2', jq: 'jq', duckdb: '/usr/local/bin/duckdb', yq: '/usr/local/bin/yq', dot: 'graphviz', gnuplot: 'gnuplot-nox', d2: '/usr/local/bin/d2', rg: 'ripgrep', shellcheck: 'shellcheck', trivy: '/usr/local/bin/trivy', hugo: '/usr/local/bin/hugo', glab: '/usr/local/bin/glab', supabase: 'supabase@', prettier: 'prettier@', sox: 'sox' };
  for (const tool of OFFICIAL_CLI_CATALOG.filter((entry) => entry.kind === 'image')) {
    assert.ok(brought[tool.image.command], `${tool.id}: say which line brings ${tool.image.command}`);
    assert.ok(dockerfile.includes(brought[tool.image.command]), `${tool.id}: ${brought[tool.image.command]} is not in the Dockerfile`);
  }
});

test('a tool may carry its project logo: from an allowed host over https, or none (the terminal glyph is used)', () => {
  const base = getCliTool('ffmpeg');
  assert.ok(base.icon.startsWith('https://github.com/'));
  assert.equal(getCliTool('pandoc').icon, undefined, 'a project owned by a person has no picture of its own');
  assert.deepEqual(validateCliManifest({ ...base, icon: undefined }), []);
  for (const bad of ['http://github.com/a.png', 'https://example.com/a.png', 'javascript:alert(1)', 'not a url', '']) {
    assert.ok(validateCliManifest({ ...base, icon: bad }).some((problem) => /icon/.test(problem)), bad);
  }
});

test('OfficeCLI is told that a slide\'s title is made with the slide, not written in a text box (else the outline says "(untitled)")', () => {
  const usage = cliUsage('officecli');
  assert.match(usage, /officecli add slides\.pptx \/ --type slide --prop title=/);
  assert.match(usage, /A title written in a text box or shape is not a title/);
  assert.match(usage, /officecli view slides\.pptx outline/);
  assert.ok(usage.length < 8000, 'within the limit of a manifest');
});
