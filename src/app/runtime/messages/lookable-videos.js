// Which videos of a message the model looks at with a tool (messages/chat-video.js, loaded only when there is one). Any provider: the rule is by what the model takes, not by who serves it.

import { modelSupportsUploadedFile } from '../shell/model-registry.js';

export const isVideo = (part) => Boolean(part?.inlineData && /^video\//i.test(String(part.inlineData.mimeType || '')) && typeof part.inlineData.data === 'string' && part.inlineData.data);

/** The videos of a message that the model is to look at with the tool: it sees pictures and calls tools (`canLook`), and cannot take this video itself. */
export const lookableVideoParts = (parts, modelInfo, canLook) => (canLook && Array.isArray(parts) ? parts.filter((part) => isVideo(part) && !modelSupportsUploadedFile(modelInfo, { inlineData: part.inlineData })) : []);

/** A picture of a message that can be enlarged with the tool (a drawing in SVG has no small print to cut out). Its bytes may be here, or kept in the cloud under their hash. */
export const isPicture = (part) => {
  const inline = part?.inlineData;
  return Boolean(inline && /^image\/(?!svg)/i.test(String(inline.mimeType || '')) && ((typeof inline.data === 'string' && inline.data) || inline.data?.__astraCloudAsset?.path));
};
const userPartsOf = (conversation) => (Array.isArray(conversation?.messages) ? conversation.messages : []).filter((message) => message?.role === 'user').flatMap((message) => (Array.isArray(message.parts) ? message.parts : []));

/** Whether this reply has something the model may look at with the tool: a picture, or a video it cannot take itself, in the message or earlier in the conversation. (`all`: any video, for a council, whose members differ.) */
export const hasLookable = (conversation, parts, modelInfo, canLook, { all: whatever = false } = {}) => {
  if (!canLook) return false;
  const all = [...(Array.isArray(parts) ? parts : []), ...userPartsOf(conversation)];
  return all.some(isPicture) || (whatever ? all.some(isVideo) : lookableVideoParts(all, modelInfo, true).length > 0);
};
export { userPartsOf };
