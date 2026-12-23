// The pictures and files of a backup, taken out of its data and put into the zip as files of their own (features/import-export-lifecycle.js; the way back is backup-restore.js). A file that cannot be had
// (it is only in the cloud and could not be brought here, or its picture is gone) is left out and counted: the backup is made without it.

import { IMAGE_EXTENSIONS } from '../../ui/files/file-name-policy.js';

const AVATAR = /^data:(image\/[a-zA-Z+]+);base64,(.+)$/s;
// A picture is packed already: packing it again only takes time.
const PACKED = { compression: 'STORE' };
const extensionOf = (mimeType) => {
  if (mimeType.includes('pdf')) return 'pdf';
  if (mimeType.includes('text') || mimeType.includes('plain')) return 'txt';
  if (mimeType.includes('csv')) return 'csv';
  return mimeType.includes('json') ? 'json' : 'bin';
};

/**
 * Changes `data` (the copy that is written to the backup) in place. `compress`: the pictures are made smaller (the person's choice); otherwise they go in as they are. Resolves how many files were left out.
 */
export async function packBackupFiles({ data, zip, compress = false, compressImage, getGeneratedImageBlob, randomUUID, logger = console }) {
  const images = zip.folder('images');
  const files = zip.folder('files');
  let missing = 0;
  const picture = async (base64, mimeType, side, quality) => {
    const small = compress ? await compressImage(base64, mimeType, side, quality) : null;
    return small?.data ? small : { data: base64, mimeType, ext: IMAGE_EXTENSIONS[mimeType] || 'png' };
  };
  const attempt = async (work) => {
    try {
      if (await work() !== false) return;
    } catch (error) {
      logger.warn?.('A file could not be put into the backup.', error);
    }
    missing += 1;
  };
  const pack = async (part) => {
    const inline = part?.inlineData;
    if (inline?.data) {
      await attempt(async () => {
        // The place of a file in the cloud instead of the file: it could not be brought here. The place stays in the backup (the same account can still find it).
        if (typeof inline.data !== 'string') return false;
        const mimeType = String(inline.mimeType || 'application/octet-stream');
        if (mimeType.startsWith('image/')) {
          const made = await picture(inline.data, mimeType, 1920, 0.6);
          const name = `img_${randomUUID().slice(0, 8)}.${made.ext}`;
          images.file(name, made.data, { base64: true, ...PACKED });
          inline._zipRef = `images/${name}`;
          inline.mimeType = made.mimeType;
        } else {
          const name = `file_${randomUUID().slice(0, 8)}.${extensionOf(mimeType)}`;
          files.file(name, inline.data, { base64: true });
          inline._zipRef = `files/${name}`;
        }
        delete inline.data;
        return true;
      });
    } else if (part?.generatedImage) {
      await attempt(async () => {
        const blob = await getGeneratedImageBlob(part.generatedImage);
        if (!blob) return false;
        const name = `generated_${part.generatedImage.id}.${IMAGE_EXTENSIONS[part.generatedImage.mediaType] || 'png'}`;
        images.file(name, blob, PACKED);
        part.generatedImage._zipRef = `images/${name}`;
        return true;
      });
    }
  };
  for (const conversation of data.conversations || []) {
    for (const message of conversation.messages || []) {
      for (const part of message?.parts || []) await pack(part);
    }
  }
  for (const noura of data.astras || []) {
    const [, mimeType, base64] = AVATAR.exec(String(noura.avatarUrl || '')) || [];
    if (!base64) continue;
    // (A picture of a Noura that cannot be packed on its own stays inside the data.)
    try {
      const made = await picture(base64, mimeType, 256, 0.7);
      const name = `avatar_${randomUUID().slice(0, 8)}.${made.ext}`;
      images.file(name, made.data, { base64: true, ...PACKED });
      noura._avatarZipRef = `images/${name}`;
      delete noura.avatarUrl;
    } catch (error) {
      logger.warn?.('The picture of a Noura stays in the data of the backup.', error);
    }
  }
  return missing;
}
