// The works of the browser agent that are going on, as this page follows them: the composer shows its stop button for the one of the chat that is shown (a work goes on beside the talk,
// so no reply is under way that the button would stop).

// A work is known by its conversation where that was told: the card is moved into the saved message when the reply ends and is not on the page for that moment. A card drawn again from a saved message is
// not told a conversation: it is known by whether it stands on the page (`browserWorkMoved` asks again when it is put there).
const running = new Map(); // runId -> { element, stop, conversationId }

const changed = () => {
  // (Later: a card is often put into its message right after its work begins to be followed.)
  queueMicrotask(() => {
    const page = globalThis.document;
    const Event = page?.defaultView?.Event;
    if (Event) page.dispatchEvent(new Event('noureon:browser-running'));
  });
};

export function browserWorkBegan(runId, { element, stop, conversationId = '' }) {
  running.set(runId, { element, stop, conversationId });
  changed();
}

/** The browser is done and the result is being told in `conversationId`: the card may be gone for good by then (its message is drawn as the tag). */
export function browserWorkTelling(runId, conversationId) {
  const work = running.get(runId);
  if (!work || !conversationId) return;
  work.conversationId = conversationId;
  changed();
}

/** A card was put somewhere on the page. */
export function browserWorkMoved() {
  if (running.size) changed();
}

export function browserWorkEnded(runId) {
  if (running.delete(runId)) changed();
}

/** The work of what the page shows now (`conversationId` is the chat that is open), or null: { runId, stop }. */
export function browserWorkShown(conversationId = '') {
  for (const [runId, work] of running) {
    if (work.conversationId ? work.conversationId === conversationId : work.element?.isConnected) return { runId, stop: work.stop };
  }
  return null;
}

export function stopBrowserWork(runId) {
  running.get(runId)?.stop();
}
