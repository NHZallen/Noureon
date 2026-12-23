// The pictures and files of a backup, packed (features/backup-files.js) and put back (features/backup-restore.js), with the real zip.
import assert from 'node:assert/strict';
import test from 'node:test';

import JSZip from 'jszip';

import { packBackupFiles } from '../src/app/runtime/features/backup-files.js';
import { readBackupFile, restoreBackupFiles } from '../src/app/runtime/features/backup-restore.js';

const PNG = 'iVBORw0KGgo=';
let counter = 0;
const randomUUID = () => String(counter += 1).padStart(8, '0');
const quiet = { warn() {} };
const data = () => ({
  conversations: [{
    id: 'c', messages: [{
      role: 'user', parts: [
        { text: 'hi' },
        { inlineData: { mimeType: 'image/png', name: 'a.png', data: PNG } },
        { inlineData: { mimeType: 'application/pdf', name: 'a.pdf', data: 'JVBERi0=' } },
        { inlineData: { mimeType: 'image/png', name: 'cloud.png', data: { __astraCloudAsset: { path: 'u/h' } } } },
        { generatedImage: { id: 'g1', mediaType: 'image/webp' } },
        { generatedImage: { id: 'gone', mediaType: 'image/png' } }
      ]
    }, { role: 'model' }]
  }],
  // Two Nouras whose ids begin the same: each keeps its own picture.
  astras: [{ id: 'astra_1700_a', avatarUrl: `data:image/png;base64,${PNG}` }, { id: 'astra_1700_b', avatarUrl: 'data:image/jpeg;base64,/9j/' }]
});
const pack = async (source, options = {}) => {
  const zip = new JSZip();
  const missing = await packBackupFiles({
    data: source, zip, randomUUID, logger: quiet, compressImage: async () => ({ data: 'c21hbGw=', mimeType: 'image/jpeg', ext: 'jpg' }),
    getGeneratedImageBlob: async (descriptor) => (descriptor.id === 'g1' ? new Uint8Array([7, 7]) : null), ...options
  });
  zip.file('data.json', JSON.stringify(source));
  return { missing, bytes: await zip.generateAsync({ type: 'uint8array' }) };
};

test('a backup keeps the original pictures, leaves out what cannot be had and says how many; it comes back whole', async () => {
  const { missing, bytes } = await pack(data());
  assert.equal(missing, 2, 'the file that is only in the cloud, and the drawn picture that is gone');
  const { data: read, zip } = await readBackupFile({ name: 'b.zip', type: 'application/zip', arrayBuffer: async () => bytes }, { requireArchive: async () => ({ loadAsync: () => JSZip.loadAsync(bytes) }) });
  const saved = [];
  const lost = await restoreBackupFiles({ ...read, zip, processInChunks: async (items, work) => { for (const item of items) await work(item); }, saveGeneratedImageBlob: async (descriptor) => { saved.push(descriptor.id); }, logger: quiet });
  assert.equal(lost, 0);
  const { parts } = read.conversations[0].messages[0];
  assert.deepEqual(parts[1].inlineData, { mimeType: 'image/png', name: 'a.png', data: PNG });
  assert.equal(parts[2].inlineData.data, 'JVBERi0=');
  assert.deepEqual(parts[3].inlineData.data, { __astraCloudAsset: { path: 'u/h' } }, 'its place in the cloud stays');
  assert.deepEqual(saved, ['g1']);
  assert.deepEqual(read.astras.map((noura) => noura.avatarUrl), [`data:image/png;base64,${PNG}`, 'data:image/jpeg;base64,/9j/']);
});

test('the pictures are made smaller when the person ticks it; one that cannot be made smaller goes in as it is', async () => {
  const small = data();
  await pack(small, { compress: true });
  assert.equal(small.conversations[0].messages[0].parts[1].inlineData.mimeType, 'image/jpeg');
  const kept = data();
  await pack(kept, { compress: true, compressImage: async () => null });
  assert.equal(kept.conversations[0].messages[0].parts[1].inlineData.mimeType, 'image/png');
});
