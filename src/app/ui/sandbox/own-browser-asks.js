// The questions about the work in the person's own browser (the extension, server/computers/reply-browser.js): the panels of the browser agent without its card, as there is no picture of a screen to show.
import { sandboxText } from '../../runtime/sandbox/sandbox-texts.js';
import { createAskPanel } from './browser-panels.js';

/** `handle(event)` takes the `ask` and `answer` events; what the person decides goes to `onAnswer(id, payload)`. */
export function createOwnBrowserAsks({ document, host, language, onAnswer }) {
  let open = null; // { id, panel }
  const close = () => { open?.panel.destroy(); open = null; };
  const show = (event, note = '') => {
    close();
    const panel = createAskPanel({ document, language, ask: { ...event, own: true }, onAnswer: (id, payload) => send(event, id, payload) });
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
  // An answer that does not get there: the panel is made again and says so, instead of staying locked.
  const send = async (event, id, payload) => {
    const result = await Promise.resolve(onAnswer?.(id, payload)).catch(() => ({ ok: false }));
    if (open?.id !== event.id) return;
    if (result?.data?.answered === false || result?.status === 404) show(event, sandboxText(language, 'browserAnswerGone'));
    else if (result?.ok === false) show(event, sandboxText(language, 'browserAnswerFailed'));
  };
  return { handle(event) { if (event.event === 'ask') show(event); else if (event.event === 'answer' && open?.id === event.id) close(); }, close };
}
