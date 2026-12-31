import { replySteering } from '../features/reply-steering.js';
import { sendAnchor } from '../features/send-anchor.js';

export function runSubmitFinalCleanupLifecycle(
  stopSingleModelLifecycle,
  resetSubmitState,
  updateSubmitButtonState,
  updateInputState,
  renderCouncilControls,
  renderInputIndicators,
  getLastMessageElement
) {
  stopSingleModelLifecycle();
  resetSubmitState();
  updateSubmitButtonState(false);
  updateInputState();
  renderCouncilControls();
  renderInputIndicators();
  // (After the last words were drawn; before a message that waited goes to the top with room of its own.)
  sendAnchor.rest();
  // A message that waited for the reply to end goes now.
  replySteering.onReplyEnded();
  return getLastMessageElement();
}
