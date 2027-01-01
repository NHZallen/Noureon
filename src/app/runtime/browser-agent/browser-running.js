// The works of the browser agent that are going on, as their cards on this page know them: the composer shows its stop button for the one whose card is in the chat that is shown (a work goes on beside the talk,
// so no reply is under way that the button would stop).

const running = new Map(); // runId -> { element, stop }

const changed = () => {
  // (Later: a card is often put into its message right after its work begins to be followed.)
  queueMicrotask(() => {
    const page = globalThis.document;
    const Event = page?.defaultView?.Event;
    if (Event) page.dispatchEvent(new Event('noureon:browser-running'));
  });
};

export function browserWorkBegan(runId, { element, stop }) {
  running.set(runId, { element, stop });
  changed();
}

export function browserWorkEnded(runId) {
  if (running.delete(runId)) changed();
}

/** The work whose card stands in what the page shows now, or null: { runId, stop }. */
export function browserWorkShown() {
  for (const [runId, work] of running) if (work.element?.isConnected) return { runId, stop: work.stop };
  return null;
}
