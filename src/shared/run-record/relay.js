// The relay for the services that do not answer a browser (server/relay.js), and how a page uses it. The shared code asks for `/api/nvidia-chat` or `/api/opencode-chat?format=…`; on a page that goes to
// our own server first, and to the web host's function of the same name when the server cannot be reached or refuses. (On the server the same paths go straight to the services: server/upstream-fetch.js.)
// Shared by the page and the server: no window, no document, no browser storage.

/** On an answer that is the service's own. Without it the relay itself refused (or an older server does not know the address). */
export const RELAY_HEADER = 'X-Noureon-Relay';

const RELAYED = Object.freeze({ '/api/nvidia-chat': '/v1/relay/nvidia', '/api/opencode-chat': '/v1/relay/opencode' });

/** A fetch for the page: the two paths go through `serverUrl`, anything else to `fetchImpl` as it is. */
export function createRelayFetch({ serverUrl, fetchImpl }) {
  return async function relayFetch(input, init) {
    const [path, query] = typeof input === 'string' ? input.split('?') : [''];
    const relayed = Object.hasOwn(RELAYED, path) && serverUrl ? `${serverUrl}${RELAYED[path]}${query ? `?${query}` : ''}` : '';
    if (!relayed) return fetchImpl(input, init);
    try {
      const response = await fetchImpl(relayed, init);
      if (response.headers.get(RELAY_HEADER)) return response;
      void response.body?.cancel?.().catch?.(() => {});
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      // The server cannot be reached: the web host's function is asked.
    }
    return fetchImpl(input, init);
  };
}
