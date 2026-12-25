// The person pressed Stop: whatever a reply was waiting for is not waited for any longer. The work itself goes on where it cannot be taken back (a request on its way), and whoever began it
// sees the signal and ends it (server-reply.js stops a run that the server took after the press).

export function untilStopped(work, signal) {
  const waiting = Promise.resolve(work);
  if (!signal) return waiting;
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('Aborted', 'AbortError'));
    waiting.then(resolve, reject).finally(() => signal.removeEventListener?.('abort', stop));
    if (signal.aborted) stop();
    else signal.addEventListener?.('abort', stop, { once: true });
  });
}
