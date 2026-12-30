import assert from 'node:assert/strict';
import test from 'node:test';

import { getSandboxFilePart, registerSandboxFileParts, releaseSandboxFiles } from '../src/shared/sandbox/sandbox-files.js';

test('the files of messages let go of are let go of, and only those', () => {
  const part = (id) => ({ sandboxFile: { id, name: 'a.txt', size: 2, data: 'aGk=' } });
  const gone = part('gone');
  const stays = part('stays');
  registerSandboxFileParts([gone, stays]);
  releaseSandboxFiles([{ parts: [gone, { text: 'words' }] }]);
  assert.equal(getSandboxFilePart('gone'), null);
  assert.equal(getSandboxFilePart('stays'), stays.sandboxFile);
  // (A newer part of the same file, registered since, is not taken away with the old message.)
  const newer = part('stays');
  registerSandboxFileParts([newer]);
  releaseSandboxFiles([{ parts: [stays] }]);
  assert.equal(getSandboxFilePart('stays'), newer.sandboxFile);
});
