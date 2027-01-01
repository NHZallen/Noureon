// The works of the browser agent that are going on, as this page follows them: the composer shows its stop button for the one of the chat that is shown (a work goes on beside the talk,
// so no reply is under way that the button would stop).

const running = new Map(); // runId -> { element, stop, told }

const changed = () => {
  // (Later: a card is often put into its message right after its work begins to be followed.)
  queueMicrotask(() => {
    const page = globalThis.document;
    const Event = page?.defaultView?.Event;
    if (Event) page.dispatchEvent(new Event('noureon:browser-running'));
  });
};

export function browserWorkBegan(runId, { element, stop }) {
  running.set(runId, { element, stop, told: '' });
  changed();
}

/** The browser is done and the result is being told in `conversationId`: the card may be gone by then (its message is drawn as the tag), so the work is known by its conversation. */
export function browserWorkTelling(runId, conversationId) {
  const work = running.get(runId);
  if (!work || !conversationId) return;
  work.told = conversationId;
  changed();
}

export function browserWorkEnded(runId) {
  if (running.delete(runId)) changed();
}

/** The work of what the page shows now (`conversationId` is the chat that is open), or null: { runId, stop }. */
export function browserWorkShown(conversationId = '') {
  for (const [runId, work] of running) {
    if (work.told ? work.told === conversationId : work.element?.isConnected) return { runId, stop: work.stop };
  }
  return null;
}

export function stopBrowserWork(runId) {
  running.get(runId)?.stop();
}
