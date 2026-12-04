// Keeps V1's heavy renderer and font pipeline outside the chat startup chunk.
import { conversationImageSources } from '../../ui/files/conversation-images.js';
import { freeDecks } from '../../../shared/files/vision/free-decks.js';

export function createVisionCheckScheduler({ getConfig, getActiveConversation, normalizeConversationModel,
  isCouncilEnabled, getCouncilSelectedModels = () => ({}), modelSupportsVision, streamApiCall, document, window, notificationContainer,
  addMessageToUI, saveAppData, showNotification, crypto, logger = console, onChange = () => {},
  AbortController = globalThis.AbortController }) {
  const jobs = new Map();
  // A chat with a check under way is locked for sending until the check is done or stopped: the check is looking at
  // the message above it, and a new message would start another answer over it.
  const isRunning = conversationId => jobs.has(conversationId);
  const changed = () => { try { onChange([...jobs.keys()]); } catch (error) { logger.error?.(error); } };
  // Called off by the page (an edit cuts the conversation): no note is left of it.
  const cancel = conversationId => {
    jobs.get(conversationId)?.abort('cancelled');
  };
  // A council's reply is the synthesizer's (docs/superpowers/specs/2026-10-19-council-tools-design.md, §2.2): the check is made with it.
  const modelFor = conversation => (isCouncilEnabled(conversation) ? getCouncilSelectedModels(conversation)?.synthesizer : normalizeConversationModel(conversation));
  const schedule = ({ conversation, message, targetElement = null, fileIds = null }) => {
    const model = modelFor(conversation);
    if (getConfig().visionCheckEnabled === false || !model
      || !modelSupportsVision(model) || model?.outputModality === 'image'
      || !(/(?:`{3,}|~{3,})\s*file\s+[^\n]*\.pptx/i.test(message.parts?.[0]?.text || '') || freeDecks(message).length)) return false;
    const controller = new AbortController();
    const release = () => {
      if (jobs.get(conversation.id) !== controller) return;
      jobs.delete(conversation.id);
      changed();
    };
    const imageSources = conversationImageSources(document);
    jobs.set(conversation.id, controller);
    changed();
    // Stopping frees the chat at once, without waiting for the check to wind down.
    controller.signal.addEventListener('abort', () => release(), { once: true });
    void import('../../ui/files/vision/vision-check.js').then(({ runVisionCheck }) => runVisionCheck({
      conversation, message, model, config: getConfig(), controller, fileIds,
      modelSupportsVision, streamApiCall, document, window, notificationContainer,
      getActiveConversation, addMessageToUI, saveAppData, showNotification, crypto, imageSources,
      // The check's step list goes under the message it checks.
      host: targetElement?.closest?.('.message-stack') || null
    })).catch(error => logger.error?.('Visual check failed:', error)).finally(() => {
      release();
    });
    return true;
  };
  // A check asked for again from the note of one that failed or was stopped (vision-retry.js): those files of `message`, made here, with the
  // step list under the note (`targetElement`). Returns whether it began.
  const retry = ({ conversation, message, fileIds, targetElement = null }) => !isRunning(conversation.id) && schedule({ conversation, message, fileIds, targetElement });
  return { schedule, retry, cancel, isRunning, modelFor };
}
