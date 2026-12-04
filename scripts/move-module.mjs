// Moves a module and fixes everything that points at it: the relative imports of the files that import it, the imports the moved file itself makes, and the paths written out from the project root
// (`src/app/...`) in tests, scripts and lists. `node scripts/move-module.mjs <from> <to> [<from> <to> ...]` (several pairs are moved together, so imports between them stay right); `--dry` only says what it would do.
//
// It reads imports as text (static `from '…'`, side-effect `import '…'`, dynamic `import('…')`), the same way scripts/check-server-boundaries.mjs does. Look at `git diff` and run the tests after.

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'dist', '.git', 'coverage']);
const TEXT = /\.(?:js|mjs|json|md|html|css|yml|yaml)$/;
// (`import.meta.glob('../x/*.ttf')` and `new URL('./x', import.meta.url)` are paths from the file too.)
const IMPORT = /((?:from|import)\s*\(?\s*|glob\(\s*|new URL\(\s*)(['"])(\.{1,2}\/[^'"]+|\/src\/[^'"]+)\2/g;

const toPosix = (path) => path.split('\\').join('/');
const rel = (path) => toPosix(relative(root, path));

function filesUnder(directory) {
  return readdirSync(directory).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(directory, name);
    return statSync(path).isDirectory() ? filesUnder(path) : TEXT.test(name) ? [path] : [];
  });
}

/** The specifier that reaches `target` from the file `from`: `./x.js` or `../a/x.js`. */
export function specifierFor(from, target) {
  const path = posix.relative(posix.dirname(toPosix(from)), toPosix(target));
  return path.startsWith('.') ? path : `./${path}`;
}

/**
 * `moves`: Map of old path -> new path (from the project root, with `/`). Returns the changes: [{ file, text }] for every file whose text changes (a moved file is named by its NEW path).
 */
export function planMoves(moves, read = (path) => readFileSync(join(root, path), 'utf8'), list = () => filesUnder(root).map(rel)) {
  const changes = [];
  const newPath = (path) => moves.get(path) || path;
  for (const file of list()) {
    const where = newPath(file);
    let text = read(file);
    const original = text;
    if (/\.(?:js|mjs)$/.test(file)) {
      text = text.replace(IMPORT, (whole, lead, quote, specifier) => {
        const target = specifier.startsWith('/') ? specifier.slice(1) : posix.normalize(posix.join(posix.dirname(file), specifier));
        const moved = newPath(target);
        if (moved === target && where === file) return whole;
        return `${lead}${quote}${specifier.startsWith('/') ? `/${moved}` : specifierFor(where, moved)}${quote}`;
      });
    }
    // A path written out from the project root (a test that reads the file, a list of modules).
    // (Not in the notes in Markdown: a design document says where a thing was when it was written.)
    if (!file.endsWith('.md')) for (const [from, to] of moves) if (text.includes(from)) text = text.split(from).join(to);
    if (text !== original || where !== file) changes.push({ file: where, from: file, text });
  }
  return changes;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2).filter((arg) => arg !== '--dry');
  if (args.length < 2 || args.length % 2) {
    console.error('Usage: node scripts/move-module.mjs [--dry] <from> <to> [<from> <to> ...]');
    process.exit(1);
  }
  const moves = new Map();
  for (let index = 0; index < args.length; index += 2) {
    if (!existsSync(join(root, args[index]))) { console.error(`${args[index]} is not there`); process.exit(1); }
    if (existsSync(join(root, args[index + 1]))) { console.error(`${args[index + 1]} is already there`); process.exit(1); }
    moves.set(toPosix(args[index]), toPosix(args[index + 1]));
  }
  const changes = planMoves(moves);
  console.log(`${changes.length} files change, ${moves.size} move.`);
  if (process.argv.includes('--dry')) process.exit(0);
  for (const { file, from, text } of changes) {
    if (file !== from) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      renameSync(join(root, from), join(root, file));
    }
    writeFileSync(join(root, file), text);
  }
}
