// Starts the link between the page in the side panel and the extension (panel-link.js). Loaded only there.
import { USER_READY_EVENT } from '../features/user-ready.js';
import { DEFAULT_SERVER_API_URL } from '../server-reply/server-url.js';
import { computerName } from './computer-name.js';
import { createPanelLink } from './panel-link.js';

let give = null;
const given = new Promise((resolve) => { give = resolve; });
/** The link, for the interface of the panel (ui/side-panel/). */
export const getPanelLink = () => given;

/** `request(method, path, { body })` is the page's own line to the server, with the login of the person. */
export function startPanelLink({ document, request }) {
  const link = createPanelLink({
    askTicket: async (device, { connect = false } = {}) => {
      const result = await request('POST', '/v1/computer/ticket', { body: JSON.stringify({ device, name: computerName(document.defaultView), ...(connect ? { connect } : {}) }) });
      if (!result.ok) return null;
      return result.data?.ticket ? { server: DEFAULT_SERVER_API_URL, ticket: result.data.ticket } : { connect: true };
    },
    cutOff: (device) => request('POST', '/v1/computer/disconnect', { body: JSON.stringify({ device }) })
  });
  document.addEventListener(USER_READY_EVENT, () => link.signedIn());
  give(link);
  return link;
}
