// What the two ways of importing a backup share (from the settings and from the sign-in page): the file is read and checked, its pictures and
// files are put back into it, and only then is anything of the app replaced. A failure on the way leaves the app as it was.

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const LISTS = ['conversations', 'folders', 'astras', 'personalMemories'];

/** The file is not a backup, or it is damaged (the caller says it in the reader's language). */
export class BadBackupError extends Error {
  constructor(detail = '') {
    super(detail || 'This file is not a readable backup.');
    this.name = 'BadBackupError';
  }
}

/** Is this what a backup looks like? Throws when a part of it cannot be used; fills in what may be missing (a chat without messages). */
export function checkBackup(data) {
  if (!isObject(data)) throw new BadBackupError();
  for (const name of LISTS) {
    if (data[name] == null) {
      delete data[name];
      continue;
    }
    if (!Array.isArray(data[name]) || (name !== 'personalMemories' && !data[name].every((item) => isObject(item) && item.id != null))) {
      throw new BadBackupError(`The list "${name}" is damaged.`);
    }
  }
  if (data.settings != null && !isObject(data.settings)) throw new BadBackupError('The settings are damaged.');
  for (const conversation of data.conversations || []) {
    if (conversation.messages != null && !Array.isArray(conversation.messages)) throw new BadBackupError('The messages of a chat are damaged.');
    conversation.messages = (conversation.messages || []).filter(isObject);
  }
  return data;
}

/** The backup in a `.json` or a `.zip`. onStep('unzip' | 'structure' | 'json'). Resolves { data, zip }. */
export async function readBackupFile(file, { requireArchive, onStep = () => {} }) {
  let zip = null;
  let words;
  if (file.name.endsWith('.zip') || String(file.type || '').includes('zip')) {
    onStep('unzip');
    const JSZip = await requireArchive();
    try {
      zip = await JSZip.loadAsync(file);
    } catch (error) {
      throw new BadBackupError(error?.message);
    }
    const name = Object.keys(zip.files || {}).find((entry) => entry.endsWith('.json'));
    const entry = zip.file('data.json') || (name ? zip.file(name) : null);
    if (!entry) throw new BadBackupError('No JSON data was found in the ZIP file.');
    onStep('structure');
    try {
      words = await entry.async('string');
    } catch (error) {
      throw new BadBackupError(error?.message);
    }
  } else {
    onStep('json');
    words = await file.text();
  }
  let data;
  try {
    data = JSON.parse(words);
  } catch (error) {
    throw new BadBackupError(error?.message);
  }
  return { data: checkBackup(data), zip };
}

/**
 * Puts the pictures and files of the zip back into the Nouras and the chats, in place. Nothing of the app is touched, except that a generated
 * picture is saved under its own key. Resolves how many files of the backup were not there or could not be read (the rest is imported).
 */
export async function restoreBackupFiles({ astras = [], conversations = [], zip, processInChunks, saveGeneratedImageBlob = async () => {}, onAstras = () => {}, onConversations = () => {}, logger = console }) {
  let missing = 0;
  const entryOf = async (reference, use) => {
    try {
      const entry = zip?.file(reference);
      if (!entry) throw new Error('not in the backup');
      await use(entry);
    } catch (error) {
      missing += 1;
      logger.warn('A file of the backup could not be restored.', error);
    }
  };
  await processInChunks(astras, async (astra) => {
    const reference = astra._avatarZipRef;
    if (!reference) return;
    delete astra._avatarZipRef;
    await entryOf(reference, async (entry) => {
      astra.avatarUrl = `data:${/\.jpe?g$/.test(reference) ? 'image/jpeg' : 'image/png'};base64,${await entry.async('base64')}`;
    });
  }, 10, onAstras);
  await processInChunks(conversations, async (conversation) => {
    for (const message of conversation.messages) {
      for (const part of Array.isArray(message.parts) ? message.parts : []) {
        if (part?.inlineData?._zipRef) {
          const reference = part.inlineData._zipRef;
          delete part.inlineData._zipRef;
          await entryOf(reference, async (entry) => { part.inlineData.data = await entry.async('base64'); });
        }
        if (part?.generatedImage?._zipRef) {
          const reference = part.generatedImage._zipRef;
          delete part.generatedImage._zipRef;
          await entryOf(reference, async (entry) => { await saveGeneratedImageBlob(part.generatedImage, await entry.async('blob')); });
        }
      }
    }
  }, 5, onConversations);
  return missing;
}

/** Runs the steps that replace things; when one fails, `undo` puts everything back before the error goes on. */
export async function replaceOrUndo(replace, undo, logger = console) {
  try {
    return await replace();
  } catch (error) {
    try {
      await undo();
    } catch (failure) {
      logger.error('What was there before the import could not be written back.', failure);
    }
    throw error;
  }
}

/** The settings as they are now, and how to put them back: `{ undo }`. */
export function keepSettings(getConfig, mutateConfig) {
  const before = { ...getConfig() };
  return {
    undo: () => mutateConfig((config) => {
      for (const key of Object.keys(config)) if (!(key in before)) delete config[key];
      return Object.assign(config, before);
    })
  };
}
