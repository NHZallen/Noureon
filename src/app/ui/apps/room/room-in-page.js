// The closed rooms in the page itself, behind the same three names a worker has. For a phone that has stopped the worker: the rooms are as closed as before (they are closed by the
// engine, not by the worker), only a program that thinks for long holds up the page, and the engine stops it after two seconds.

export function createPageWorker({ load = () => import('./room-start.js') } = {}) {
  let ended = false;
  let service = null;
  const page = { onmessage: null, onerror: null, postMessage: (message) => { void started.then(() => { if (!ended) void service?.take(message); }); }, terminate: () => { ended = true; service?.end(); } };
  const tell = (data) => queueMicrotask(() => { if (!ended) page.onmessage?.({ data }); });
  const started = load().then(({ startRooms }) => { service = startRooms(tell); }, (error) => { if (!ended) page.onerror?.({ message: String(error?.message || error) }); });
  return page;
}
