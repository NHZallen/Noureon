// A video is attached only when somebody can see it (docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, §2.1): a model that watches videos is given the video, one that sees pictures looks at frames
// of it with a tool, and one that sees neither cannot be given one: the person is told why. In a council one model that can is enough (the others read what it says).

import { getRuntimeText } from '../i18n/runtime-texts.js';
import { MODELS, getCanonicalModelId, isCouncilEnabled, modelSupportsToolCalling, modelSupportsUploadedFile, modelSupportsVision } from '../shell/model-registry.js';

const isVideoFile = (file) => /^video\//i.test(String(file?.type || file?.originalType || ''));
export const modelCanUseVideo = (model) => Boolean(!model || modelSupportsUploadedFile(model, { type: 'video/mp4' }) || (modelSupportsVision(model) && modelSupportsToolCalling(model)));

/** Why these files cannot go to the model (or the council) of the conversation, in the language of the interface; '' when they can. */
export function videoRefusal(conversation, files, language) {
  if (!(Array.isArray(files) ? files : Array.from(files || [])).some(isVideoFile)) return '';
  const find = (id) => MODELS.find((model) => model.id === getCanonicalModelId(id));
  if (isCouncilEnabled(conversation)) {
    const { participantModelIds = [], synthesizerModelId } = conversation.council;
    const models = [...participantModelIds, synthesizerModelId].filter(Boolean).map(find).filter(Boolean);
    return !models.length || models.some(modelCanUseVideo) ? '' : getRuntimeText(language, 'videoNotSeenCouncil');
  }
  const model = find(conversation?.model);
  // (A model that makes pictures has its own rules for what it takes.)
  if (model?.outputModality === 'image') return '';
  return modelCanUseVideo(model) ? '' : getRuntimeText(language, 'videoNotSeen').replace('{model}', model.name);
}

/** What the model of a conversation (or, in a council, one of its members) can be shown. */
export function whatIsTaken(conversation) {
  const ids = isCouncilEnabled(conversation) ? conversation.council.participantModelIds || [] : [conversation?.model];
  const models = ids.map((id) => MODELS.find((model) => model.id === getCanonicalModelId(id))).filter(Boolean);
  return { pictures: models.some(modelSupportsVision), videos: models.some((model) => model.outputModality !== 'image' && modelCanUseVideo(model)) };
}
