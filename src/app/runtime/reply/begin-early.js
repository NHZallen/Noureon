// What a reply needs and can be begun before it is asked for, so that nothing stands in line behind the judgements of the Decisions model (from the press of Send to the server it took a
// phone 6.5 s in the middle, 2026-12-25: each step waited for the one before it). `warmReply` when the box is first typed in: the pieces of code and the list of skills. `beginReply` at the
// press: the message on its way to the cloud, the look into the past conversations. Nothing here may fail a message: whatever does not work is done later, as before.

import { getAvailableSkills } from '../skill/skill-bridge.js';
import { memoryScopeOf, projectIdOf } from '../projects/project-instructions.js';
import { getNotesMemory } from '../memory-store/memory-ref.js';

let warmed = null;
/** Loads what the first message of a page would wait for. */
export function warmReply() {
  warmed ||= Promise.allSettled([
    import('../decisions/decision-ask.js'),
    import('../images/svg-chat-route.js'),
    import('../memory-store/page-memory-loader.js'),
    import('../../../data/skill-tool.js'),
    import('../../../shared/apps/app-guidance.js'),
    getAvailableSkills()
  ]);
  return warmed;
}

const textOf = (parts = []) => parts.filter((part) => part?.text).map((part) => part.text).join('\n');

export function beginReply({ serverReply, conversation, userParts }) {
  void warmReply();
  try {
    serverReply?.presend?.(conversation);
    if (conversation?.retentionMode === 'ephemeral' && conversation?.memoryAccessEnabled === false) return;
    getNotesMemory()?.beginContext?.({ question: textOf(userParts), excludeConversationId: conversation?.id || '', scopeId: memoryScopeOf(conversation), projectId: projectIdOf(conversation) });
  } catch (error) {
    console.warn('A step of the reply could not be begun early.', error);
  }
}
