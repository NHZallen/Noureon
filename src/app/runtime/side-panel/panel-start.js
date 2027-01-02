// Starts the link between the page in the side panel and the extension (panel-link.js). Loaded only there.
import { USER_READY_EVENT } from '../features/user-ready.js';
import { DEFAULT_SERVER_API_URL } from '../server-reply/server-url.js';
import { createPanelLink } from './panel-link.js';

/** `request(method, path, { body })` is the page's own line to the server, with the login of the person. */
export function startPanelLink({ document, request }) {
  const link = createPanelLink({
    askTicket: async (device) => {
      const result = await request('POST', '/v1/computer/ticket', { body: JSON.stringify({ device }) });
      return result.ok && result.data?.ticket ? { server: DEFAULT_SERVER_API_URL, ticket: result.data.ticket } : null;
    }
  });
  document.addEventListener(USER_READY_EVENT, () => link.signedIn());
  return link;
}
