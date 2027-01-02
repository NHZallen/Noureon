// A stream of server-sent events as an answer: { write(text), end(), onEnd(heard) }. Nothing is written after the end, and the end is told once, whoever brought it about.
export function openStream(request, response, headers, { most = 16 * 1024 * 1024 } = {}) {
  response.writeHead(200, { ...headers, 'Cache-Control': 'no-store, no-transform', 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
  const heard = new Set();
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    for (const tell of heard) tell();
    if (!response.writableEnded) response.end();
  };
  request.on('close', end);
  response.on('error', end);
  return {
    write(text) {
      if (over || response.destroyed || response.writableEnded) return;
      response.write(text);
      if (response.writableLength > most) end();
    },
    end,
    onEnd(tell) { if (over) tell(); else heard.add(tell); }
  };
}
