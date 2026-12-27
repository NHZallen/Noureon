import { createDecisionService } from './decision-client.js';
import { canModelUseCli, enabledCliTools } from '../cli/cli-state.js';
import { isBrowserOn } from '../server-reply/browser-switch.js';

const hasFilePart = (message) => (message?.parts || []).some((part) => part?.inlineData || part?.sandboxFile);

/**
 * The questions put to the Decisions model for one message (decision-request.js loads this the first time it is needed). Only the command tools the
 * model may use by itself are put to the question (the ones chosen with "@" are always given).
 */
export function createAsk({ getApiKeyForProvider, getConfig, logger } = {}) {
  const decisionService = createDecisionService({ fetchImpl: (...args) => globalThis.fetch(...args), getApiKey: (provider) => getApiKeyForProvider(provider), getModel: () => getConfig?.()?.decisionModel, logger });
  const ask = ({ conversation, userMessage, uploadedFiles = [], signal } = {}) => {
    const config = getConfig();
    const messages = conversation?.messages || [];
    return decisionService.decide({
      message: userMessage,
      history: messages,
      tools: enabledCliTools(config).filter((tool) => canModelUseCli(config, tool.id)).map((tool) => ({ name: tool.name, description: tool.description?.en || '' })),
      hasAttachment: uploadedFiles.length > 0,
      conversationHasFile: messages.some(hasFilePart),
      historyRecall: config.historyRecallEnabled === true,
      // Asked only when the person has chosen text first: with the other choice the model always knows how to make an app, and decides itself.
      appCandidate: config.visualReplies === 'concise',
      // Asked only where a space can be made: not in a temporary chat. (The names of the ones made here say what "make it dark" is about.)
      spaceCandidate: Boolean(conversation?.id) && conversation.retentionMode !== 'ephemeral',
      spaces: messages.flatMap((message) => message?.metadata?.spaceUpdates || []).filter((one) => one?.name && one.action !== 'delete').map((one) => one.name),
      // Asked only where the browser agent could still be switched on for this chat (it is not on, and the chat is not a temporary one).
      browserCandidate: Boolean(conversation?.id) && conversation.retentionMode !== 'ephemeral' && !isBrowserOn(conversation.id)
    }, { signal });
  };
  // The questions about a picture request (image-decisions.js): { message, limits, attached } in, the answers or null out.
  ask.image = (input, options) => decisionService.decideImage(input, options);
  return ask;
}
