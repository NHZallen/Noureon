// Which videos of a message the model looks at with a tool (messages/chat-video.js, loaded only when there is one). Any provider: the rule is by what the model takes, not by who serves it.

import { modelSupportsUploadedFile } from '../shell/model-registry.js';

export const isVideo = (part) => Boolean(part?.inlineData && /^video\//i.test(String(part.inlineData.mimeType || '')) && typeof part.inlineData.data === 'string' && part.inlineData.data);

/** The videos of a message that the model is to look at with the tool: it sees pictures and calls tools (`canLook`), and cannot take this video itself. */
export const lookableVideoParts = (parts, modelInfo, canLook) => (canLook && Array.isArray(parts) ? parts.filter((part) => isVideo(part) && !modelSupportsUploadedFile(modelInfo, { inlineData: part.inlineData })) : []);
