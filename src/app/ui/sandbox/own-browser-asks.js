// The questions about the work in the person's own browser (the extension, server/computers/reply-browser.js): the panels of the browser agent without its card, as there is no picture of a screen to show.
// A login, a code and a card go from the panel to the extension and into the page, on this computer (extension/src/filler.js); the answer to the server says only what was filled. A login the person ticks to be saved
// goes to their password vault.
import { serverRequest } from '../../runtime/cli/cli-server-bridge.js';
import { sandboxText } from '../../runtime/sandbox/sandbox-texts.js';
import { isSidePanel } from '../../runtime/side-panel/panel-place.js';
import { createAskPanel } from './browser-panels.js';

const FILL_MS = 45_000;
const fromPanel = async (typed) => (await (await import('../../runtime/side-panel/panel-start.js')).getPanelLink()).ask('fill', typed, FILL_MS);
const toVault = async ({ domain, origin, username, password }) => (await serverRequest('POST', '/v1/browser/logins', { body: JSON.stringify({ name: domain || origin, origins: [origin], username, password }) })).ok;

/** `handle(event)` takes the `ask` and `answer` events; what the person decides goes to `onAnswer(id, payload)`. `fill(typed)` puts what was typed into the page (only in the side panel). */
export function createOwnBrowserAsks({ document, host, language, onAnswer, fill = isSidePanel(document.defaultView || globalThis) ? fromPanel : null, save = toVault }) {
  let open = null; // { id, panel }
  const close = () => { open?.panel.destroy(); open = null; };
  const show = (event, note = '') => {
    close();
    // (The panel of the card sends it itself and says by itself when it did not get there.)
    const sendCard = async (_address, { body }) => {
      const result = await fill({ kind: 'card', origin: event.origin, card: JSON.parse(body) }) || {};
      return { ok: result.ok === true, json: async () => result };
    };
    const panel = createAskPanel({ document, language, ask: { ...event, own: true }, onAnswer: (id, payload) => send(event, id, payload), helpers: fill ? { fill, fetch: sendCard } : null });
    if (!panel) return;
    open = { id: event.id, panel };
    host.append(panel.element);
    // (The focus stays where it is: the person may be writing beside it.)
    if (!note) return;
    const line = document.createElement('div');
    line.className = 'bpanel-error';
    line.setAttribute('role', 'alert');
    line.textContent = note;
    panel.element.append(line);
  };
  /** What was typed goes into the page; what is left of it is the answer for the server, or null when it could not be filled. */
  async function typed(event, payload) {
    const { username, password, code } = payload;
    if (event.kind === 'login' && password) {
      const result = await fill({ kind: 'login', origin: event.origin, username, password });
      if (!result?.ok) return null;
      const saved = payload.save === true && await Promise.resolve(save({ domain: event.domain, origin: event.origin, username, password })).catch(() => false);
      return { method: 'password', filled: result.filled, save: payload.save === true, saved };
    }
    if (event.kind === 'code' && code) return (await fill({ kind: 'code', origin: event.origin, code }))?.ok ? { filled: true } : null;
    return payload;
  }
  // An answer that does not get there: the panel is made again and says so, instead of staying locked.
  const send = async (event, id, payload) => {
    const said = await typed(event, payload).catch(() => null);
    if (!said) { if (open?.id === event.id) show(event, sandboxText(language, 'browserOwnNotFilled')); return; }
    const result = await Promise.resolve(onAnswer?.(id, said)).catch(() => ({ ok: false }));
    if (open?.id !== event.id) return;
    if (result?.data?.answered === false || result?.status === 404) show(event, sandboxText(language, 'browserAnswerGone'));
    else if (result?.ok === false) show(event, sandboxText(language, 'browserAnswerFailed'));
  };
  return { handle(event) { if (event.event === 'ask') show(event); else if (event.event === 'answer' && open?.id === event.id) close(); }, close };
}
