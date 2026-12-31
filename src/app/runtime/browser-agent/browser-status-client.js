// Where the person's own browser stands (server/browser-account-routes.js, GET /v1/browser/status), for the countdown on the tag of a finished reply (ui/browser-agent/browser-idle-watch.js).
import { serverRequest } from '../cli/cli-server-bridge.js';

/** { open, conversationId?, state?, idleMsLeft?, taskMsLeft?, lent?, sessionId?, closedReason? } or null when the server did not answer. */
export async function getBrowserStatus() {
  const result = await serverRequest('GET', '/v1/browser/status').catch(() => null);
  return result?.ok && result.data && typeof result.data === 'object' ? result.data : null;
}

/** The signed-in request of the page for the routes of the live screen, with no reply behind it: { ok, status, data }. */
export const signedApi = (method, path, body) => serverRequest(method, path, { ...(body === undefined ? {} : { body: JSON.stringify(body) }), timeoutMs: 20_000 });
