// The line to the server: a stream that says what to do next, and the answers posted back. It is open only while a panel is open or a task is running; Chrome would put the background page to sleep otherwise,
// and that is as it should be.

const MOST_WAIT_MS = 15_000;
// The stream says something every fifteen seconds; silence for longer than this is a line that is dead.
const SILENT_MS = 40_000;

/** `onAction(action)` resolves the result; `onTicketOver()` when the server does not know the ticket; `stayAwake()` is called at every sign of life. */
export function createChannel({ fetchImpl = (...args) => fetch(...args), onAction, onTicketOver, stayAwake = () => {} }) {
  let access = null; // { server, ticket }
  let wanted = false;
  let running = null;
  let hangUp = null;

  const post = (path, body) => fetchImpl(`${access.server}/v1/computer/${path}`, { method: 'POST', headers: { Authorization: `Computer ${access.ticket}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  async function answer(id, result) {
    for (let tries = 0; tries < 4; tries += 1) {
      try { if ((await post('answer', { id, result })).status < 500) return; } catch { /* once more */ }
      await new Promise((resolve) => setTimeout(resolve, 400 * (tries + 1)));
    }
  }
  const take = (text) => {
    for (const line of text.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      const message = JSON.parse(line.slice(6));
      if (message.id && message.action) void onAction(message.action).then((result) => answer(message.id, result));
    }
  };
  async function listen() {
    const control = new AbortController();
    hangUp = () => control.abort();
    let silent = null;
    const alive = () => { clearTimeout(silent); silent = setTimeout(() => control.abort(), SILENT_MS); stayAwake(); };
    try {
      alive();
      const response = await fetchImpl(`${access.server}/v1/computer/actions`, { headers: { Authorization: `Computer ${access.ticket}` }, signal: control.signal, cache: 'no-store' });
      if (response.status === 401) { access = null; onTicketOver(); return false; }
      if (!response.ok) return false;
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return true;
        alive();
        rest += value;
        const at = rest.lastIndexOf('\n\n');
        if (at >= 0) { take(rest.slice(0, at)); rest = rest.slice(at + 2); }
      }
    } catch { return false; } finally { clearTimeout(silent); hangUp = null; }
  }
  async function run() {
    for (let failed = 0; wanted && access;) {
      failed = await listen() ? 0 : failed + 1;
      if (wanted && access) await new Promise((resolve) => setTimeout(resolve, Math.min(MOST_WAIT_MS, 300 * 2 ** failed)));
    }
  }
  const start = () => { if (wanted && access && !running) running = run().finally(() => { running = null; start(); }); };

  return {
    get access() { return access; },
    use(given) { const same = access?.ticket === given.ticket; access = given; if (!same) hangUp?.(); start(); },
    drop() { access = null; hangUp?.(); },
    want(on) { wanted = on; if (on) start(); else hangUp?.(); },
    /** The person ended the work themselves. */
    ended: () => (access ? post('end', {}).catch(() => {}) : undefined)
  };
}
