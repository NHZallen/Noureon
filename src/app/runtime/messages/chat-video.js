// A video attached to a message, for a model that sees pictures and calls tools but cannot take a video whole (docs/superpowers/specs/2026-11-02-chat-video-audio-design.md, §2): the video is
// not sent. The model is told in its place what the video is (its name and length, and the words said in it when speech to text made them) and looks at it by itself with view_project_file,
// which takes frames from it (the same tool as for the videos of a project: src/data/project-files-tool.js; the page cuts them with ffmpeg.wasm, the server with ffmpeg from the copy kept in
// the person's cloud). What the page learns about the file is kept with the part of the message (`part.mediaInfo`: { hash, duration }), so it is learned once. Page only.

import { isPicture, isVideo, lookableVideoParts, userPartsOf } from './lookable-videos.js';
import { hasTranscript } from '../transcription/transcript-parts.js';
import { formatTime } from '../../../data/project-media.js';

import { CHAT_VIDEO_PREFIX } from '../../../data/project-piece-id.js';
import { isGif } from '../../../shared/pictures/gif-look.js';

export { CHAT_VIDEO_PREFIX, lookableVideoParts };
const fromBase64 = (data) => Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

/** `part.mediaInfo` ({ hash (sha256 of the bytes: the name of the copy in the cloud), duration (seconds) }) made when it is not there yet; resolves false for a video that cannot be read. */
async function learn(part, { getToolbox, cryptoProvider }) {
  if (part.mediaInfo?.hash && part.mediaInfo.duration > 0) return true;
  try {
    const bytes = fromBase64(part.inlineData.data);
    const hash = hex(await cryptoProvider.subtle.digest('SHA-256', bytes));
    const media = await (await getToolbox()).open({ data: bytes, name: part.inlineData.name || '', mime: part.inlineData.mimeType });
    if (!media) return false;
    try {
      const found = await media.probe();
      if (!found.hasVideo || !(found.duration > 0)) return false;
      part.mediaInfo = { hash, duration: found.duration };
      return true;
    } finally {
      await media.close();
    }
  } catch {
    return false;
  }
}

/**
 * Learns the videos of `parts` to be looked at. Resolves the entries for the tool ([{ id, name, kind: 'video', size, fileHash, mimeType, duration, attached, bytes() }], `bytes()` gives the
 * file as { mimeType, data (base64) } for the page's own frames) and the parts they come from. With `{ all: true }` every video of the message is taken, whatever the model. A video that cannot be read is left out (it goes as it did before).
 */
export async function prepareChatVideos(parts, modelInfo, canLook, { all = false, getToolbox = async () => (await import('../projects/ffmpeg-wasm.js')).mediaToolbox, cryptoProvider = globalThis.crypto, used = new Set() } = {}) {
  const found = [];
  // `all`: every video of the message (a council: the members take the video or not by their own models; the tools are for all of them).
  for (const part of all ? (Array.isArray(parts) ? parts.filter(isVideo) : []) : lookableVideoParts(parts, modelInfo, canLook)) {
    if (!(await learn(part, { getToolbox, cryptoProvider }))) continue;
    found.push({ part, entry: { id: `${CHAT_VIDEO_PREFIX}${part.mediaInfo.hash.slice(0, 16)}`, name: nameFor(part, 'video', used), kind: 'video', kindText: `video ${formatTime(part.mediaInfo.duration)}`, size: sizeOf(part), fileHash: part.mediaInfo.hash, mimeType: part.inlineData.mimeType, duration: part.mediaInfo.duration, attached: false, bytes: bytesOf(part) } });
  }
  const prepared = { entries: found.map((item) => item.entry), parts: found.map((item) => item.part), byPart: new Map(found.map((item) => [item.part, item.entry])) };
  return { ...prepared, withNotes: (list) => withChatVideoNotes(list, prepared) };
}

/** A name that no other entry of the reply has. */
function nameFor(part, kind, used) {
  const base = String(part.inlineData.name || kind).replace(/\s+/g, ' ').trim().slice(0, 120) || kind;
  let name = base;
  for (let count = 2; used.has(name); count += 1) name = `${base.replace(/\.[a-z0-9]{1,5}$/i, '')} (${count})${/\.[a-z0-9]{1,5}$/i.exec(base)?.[0] || ''}`;
  used.add(name);
  return name;
}
const sizeOf = (part) => (typeof part.inlineData.data === 'string' ? Math.floor(part.inlineData.data.length * 0.75) : 0);
const bytesOf = (part) => async () => (typeof part.inlineData.data === 'string' ? { mimeType: part.inlineData.mimeType, data: part.inlineData.data } : null);

// The hash of a picture (the name of its copy in the cloud), found once for the page.
const pictureHashes = new WeakMap();
async function pictureHash(part, cryptoProvider) {
  const kept = part.inlineData.data?.__astraCloudAsset?.path;
  if (kept) return String(kept).split('/').at(-1);
  if (!pictureHashes.has(part.inlineData)) pictureHashes.set(part.inlineData, hex(await cryptoProvider.subtle.digest('SHA-256', fromBase64(part.inlineData.data))));
  return pictureHashes.get(part.inlineData);
}

/** How many pictures and videos of the conversation the tool is told of: the newest ones. */
export const CHAT_MEDIA_MAX = 12;

/**
 * Everything of a chat the model may look at with the tool (docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, §2.1): the videos of the message it cannot take itself (as prepareChatVideos gives
 * them, with their notes), its pictures (the model has them in front of it, and may ask for a part enlarged), and the pictures and videos sent earlier in the conversation, so that "look closer at 0:30" in
 * the next message works too. Resolves what prepareChatVideos resolves, with all the entries, and `pictures` (the parts of this message's pictures: their copies in the cloud are what the server reads).
 */
export async function prepareChatMedia({ conversation, userParts, modelInfo, canLook = true, all = false, names = [], ...options }) {
  const { cryptoProvider = globalThis.crypto } = options;
  // (`names`: names that are taken already.)
  const used = new Set(names);
  const now = await prepareChatVideos(userParts, modelInfo, canLook, { ...options, all, used });
  const entries = [...now.entries];
  const seen = new Set(entries.map((entry) => entry.fileHash));
  const current = new Set(userParts || []);
  const pictures = (Array.isArray(userParts) ? userParts : []).filter(isPicture);
  const earlier = userPartsOf(conversation).filter((part) => !current.has(part)).reverse();
  for (const part of [...pictures, ...earlier]) {
    if (entries.length >= CHAT_MEDIA_MAX) break;
    if (isPicture(part)) {
      const fileHash = await pictureHash(part, cryptoProvider).catch(() => '');
      if (!/^[0-9a-f]{64}$/.test(fileHash) || seen.has(fileHash)) continue;
      seen.add(fileHash);
      entries.push({ id: `${CHAT_VIDEO_PREFIX}${fileHash.slice(0, 16)}`, name: nameFor(part, 'picture', used), kind: 'image', kindText: isGif(part.inlineData.mimeType) ? 'moving picture, GIF' : 'picture', size: sizeOf(part), fileHash, mimeType: part.inlineData.mimeType, attached: true, bytes: bytesOf(part) });
    } else if (isVideo(part) && !seen.has(part.mediaInfo?.hash)) {
      const [entry] = (await prepareChatVideos([part], modelInfo, canLook, { ...options, all, used })).entries;
      if (!entry || seen.has(entry.fileHash)) continue;
      seen.add(entry.fileHash);
      entries.push(entry);
    }
  }
  return { ...now, entries, pictures };
}

/** The note that stands for a video in the request (with the transcript, when there is one). */
export function chatVideoNote(part, entry) {
  const label = part.inlineData.attachmentLabel ? `[${part.inlineData.attachmentLabel}]` : `[Video: ${entry.name}]`;
  const lines = [`${label} A video of ${formatTime(entry.duration)}. You cannot watch it whole: look at it with the tool view_project_file (file: "${entry.name}"). You decide which part and how many frames (the whole video first when you do not know where to look, then closer where it matters). To find where something is shown or said, search_project_files (file: "${entry.name}") names the moments that match. Look only at what the question needs, and do not say that you looked unless asked.`];
  if (hasTranscript(part)) lines.push(`Transcript of what is said in the video, written by a speech to text model (${part.transcript.model || 'unknown model'}), each line with the second it starts at. It may have mistakes.\n${part.transcript.text.trim()}`);
  else lines.push('No transcript of what is said in it is given.');
  return { text: lines.join('\n') };
}

/** `parts` with each prepared video replaced by its note (the same list when there is none). The message itself keeps the video. */
export function withChatVideoNotes(parts, prepared) {
  if (!prepared?.entries?.length) return parts;
  return parts.map((part) => (prepared.byPart.has(part) ? chatVideoNote(part, prepared.byPart.get(part)) : part));
}
