// A message with files (or a quote) made ready to be put into a reply that is being made (NOU-258; docs/superpowers/specs/2026-10-26-reply-steering-design.md, §13): what the model is given of it is made as for
// any message (the words said in a recording, a video it cannot watch as a note with the tool to look at it, a document it cannot read as its words), its files are kept in the person's cloud, and the request to
// the server names them. Loaded when there is such a message. Page only.

import { hasLookable } from '../messages/lookable-videos.js';
import { stampAttachmentLabels } from '../messages/attachment-labels.js';
import { modelSupportsUploadedFile } from '../shell/model-registry.js';
import { officeKindOf } from '../../ui/files/office-text/office-text.js';

const isOwnBytes = (part) => typeof part?.inlineData?.data === 'string' && part.inlineData.data;

/**
 * { text, parts, given?, media? } as the server takes it (server/steer-message.js). `canLook`: the model sees pictures and calls tools. `keepFile({ mimeType, data })` keeps a file in the person's cloud and resolves
 * its place there ('' when it could not); `buildRequestParts` is the page's own way of making a message ready for the model; `transcription` the speech to text of the page, or null. Throws when it cannot be made.
 */
export async function steerMessageFor({ text, parts }, { modelInfo, conversation, canLook, keepFile, buildRequestParts, transcription = null, signal, prepareMedia = async (request) => (await import('../messages/chat-video.js')).prepareChatMedia(request) }) {
  if (transcription?.isEnabled?.() && parts.some((part) => transcription.needs(part))) await transcription.ensureParts(parts, { signal });
  let given = parts;
  let media = [];
  if (hasLookable(null, parts, modelInfo, canLook)) {
    // The names of what was sent before in this conversation are taken: the tool is given a file by its name.
    const names = (conversation?.messages || []).flatMap((message) => message.parts || []).map((part) => part?.inlineData?.name).filter(Boolean);
    const prepared = await prepareMedia({ conversation: null, userParts: parts, modelInfo, names });
    media = prepared.entries.map(({ id, name, kind, size, fileHash, mimeType, duration, attached }) => ({ id, name, kind, size, fileHash, mimeType, ...(duration ? { duration } : {}), attached: attached === true }));
    given = prepared.withNotes(parts);
  }
  if (parts.some((part) => part?.inlineData)) {
    given = stampAttachmentLabels(given);
    // An Office file the model does not read itself is read by the server, from the file (it can make a PDF of it, which some models read better).
    const forServer = given.filter((part) => part?.inlineData && officeKindOf(part.inlineData) && !modelSupportsUploadedFile(modelInfo, { inlineData: part.inlineData }));
    const rest = given.filter((part) => !forServer.includes(part));
    given = [...(rest.length ? await buildRequestParts(rest, modelInfo, signal, () => {}, { conversation, webSearchEnabled: false, readLinkedPages: false }) : []), ...forServer];
  }
  const places = new Map();
  const placeOf = ({ mimeType, data }) => {
    if (!places.has(data)) places.set(data, Promise.resolve(keepFile({ mimeType, data })));
    return places.get(data);
  };
  const named = (list) => Promise.all(list.map(async (part) => {
    if (!isOwnBytes(part)) return part;
    const path = await placeOf(part.inlineData);
    if (!path) throw new Error('A file of the message could not be kept in the cloud.');
    return { ...part, inlineData: { ...part.inlineData, data: { __astraCloudAsset: { path, mimeType: part.inlineData.mimeType, encoding: 'base64' } } } };
  }));
  const [kept, forModel] = await Promise.all([named(parts), named(given)]);
  return { text, parts: kept, ...(JSON.stringify(forModel) === JSON.stringify(kept) ? {} : { given: forModel }), ...(media.length ? { media } : {}) };
}
