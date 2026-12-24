// A message with files that a person adds while their reply is being made (NOU-258; docs/superpowers/specs/2026-10-26-reply-steering-design.md, §13): { text, parts, given?, media? }. `parts` is the message as the
// conversation keeps it, `given` what the model is given of it when that is not the same (the page made it ready as it does for any message), `media` the pictures and videos the model may look at more closely.
// The files are never in the request: they are named by where they are in the person's own cloud space, and read from there here.

import { LIMITS } from './protocol.js';
import { normalizeProjectMedia } from './run-spec.js';

const MARKER = '__astraCloudAsset';
const MAX_PARTS = 400;
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** `reason`: 'bad_message' (not a message, or a file that is not the person's own), 'too_large' or 'no_file' (a file that could not be read). */
export class SteerMessageError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'SteerMessageError';
    this.reason = reason;
  }
}

/** The parts as they may be kept: words, and files named by their place in the cloud space of this person. */
function checkParts(parts, userId) {
  if (!Array.isArray(parts) || !parts.length || parts.length > MAX_PARTS) throw new SteerMessageError('bad_message');
  const own = new RegExp(`^${userId.replace(/[^0-9a-z-]/gi, '')}/[0-9a-f]{64}$`);
  for (const part of parts) {
    if (!isObject(part)) throw new SteerMessageError('bad_message');
    const { inlineData, ...rest } = part;
    if (JSON.stringify(rest).includes(MARKER)) throw new SteerMessageError('bad_message');
    if (inlineData === undefined) {
      if (typeof part.text !== 'string') throw new SteerMessageError('bad_message');
      continue;
    }
    if (!isObject(inlineData) || typeof inlineData.mimeType !== 'string' || !own.test(String(inlineData.data?.[MARKER]?.path || ''))) throw new SteerMessageError('bad_message');
  }
  return parts;
}

/** `message` made ready to be put into a reply: { parts, given (with the bytes of the files, as base64), media }. Throws a SteerMessageError. */
export async function readSteerMessage({ message, userId, files, maxBytes = LIMITS.maxRequestBytes }) {
  if (!isObject(message) || !files?.load) throw new SteerMessageError('bad_message');
  const parts = checkParts(message.parts, userId);
  const given = message.given === undefined ? parts : checkParts(message.given, userId);
  const media = message.media === undefined ? [] : normalizeProjectMedia(message.media);
  if (!media) throw new SteerMessageError('bad_message');
  const loaded = new Map();
  let size = 0;
  const read = (marker) => {
    const { path } = marker[MARKER];
    if (!loaded.has(path)) {
      loaded.set(path, (async () => {
        const bytes = await files.load({ userId, marker }).catch(() => null);
        if (!bytes) throw new SteerMessageError('no_file');
        // (As base64 in the request to the model.)
        size += Math.ceil(bytes.byteLength / 3) * 4;
        if (size > maxBytes) throw new SteerMessageError('too_large');
        return Buffer.from(bytes).toString('base64');
      })());
    }
    return loaded.get(path);
  };
  return {
    parts,
    given: await Promise.all(given.map(async (part) => (part.inlineData ? { ...part, inlineData: { ...part.inlineData, data: await read(part.inlineData.data) } } : part))),
    media
  };
}
