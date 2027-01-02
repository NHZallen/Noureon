// Starts the link between the page in the side panel and the extension (panel-link.js). Loaded only there.
import { USER_READY_EVENT } from '../features/user-ready.js';
import { PANEL_LOGIN_CHANNEL, takeOwnSignIn } from '../../auth/panel-login-route.js';
import { DEFAULT_SERVER_API_URL } from '../server-reply/server-url.js';
import { computerName } from './computer-name.js';
import { createPanelLink } from './panel-link.js';

let give = null;
const given = new Promise((resolve) => { give = resolve; });
/** The link, for the interface of the panel (ui/side-panel/). */
export const getPanelLink = () => given;

/** `request(method, path, { body })` is the page's own line to the server, with the login of the person. */
export function startPanelLink({ document, request }) {
  const win = document.defaultView;
  const post = (what, body) => request('POST', `/v1/computer/${what}`, { body: JSON.stringify(body) });
  const link = createPanelLink({
    askTicket: async (device) => {
      const about = { device, name: computerName(win) };
      let result = await post('ticket', about);
      // (The person just signed in to the website because the panel asked for it: that is the sign-in of the extension too, and nobody signs in twice.)
      if (result.ok && !result.data?.ticket && takeOwnSignIn(win) && (await post('connect', about)).ok) result = await post('ticket', about);
      if (!result.ok) return null;
      return result.data?.ticket ? { server: DEFAULT_SERVER_API_URL, ticket: result.data.ticket } : { connect: true };
    },
    cutOff: (device) => post('disconnect', { device })
  });
  document.addEventListener(USER_READY_EVENT, () => link.signedIn());
  const signedIn = new win.BroadcastChannel(PANEL_LOGIN_CHANNEL);
  signedIn.addEventListener('message', ({ data }) => { if (data?.device === link.device) void link.again(); });
  give(link);
  return link;
}
