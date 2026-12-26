// The connectors chosen with "@" for one message (runtime/cli/cli-mentions.js). The server gives a reply the tools of every connector the person is logged in to; what was chosen is said to the model in
// words, with that reply only, so that it goes there first and does not have to guess. Nothing is said when nothing was chosen (and the catalog is not loaded).

import { connectorIdsOfParts } from '../cli/cli-state.js';

/** The instruction for the connectors the message names, '' when it names none. */
export async function chosenConnectorsInstruction(parts) {
  const ids = connectorIdsOfParts(parts);
  if (!ids.length) return '';
  const { getConnector } = await import('../../../data/connector-catalog.js');
  const names = ids.map(getConnector).filter(Boolean).map(({ id, name }) => `${name} (connector id: ${id})`);
  if (!names.length) return '';
  return `The user chose, with "@" in this message, the connected service${names.length > 1 ? 's' : ''} ${names.join(', ')}. The message is about what is kept there: use ${names.length > 1 ? 'them' : 'it'} for this reply, before a web search or an answer from memory. Look at the tools with connector_tools, then call them with connector_call. If the service is not among the connected services you are told about, say in one short sentence that it could not be used and answer as well as you can without it.`;
}

/** Why the connectors chosen cannot be used for a reply (a kind of notice, server-reply-runtime.js), or ''. */
export function connectorProblem(parts, { canCallTools, ownSearchReply, onServer }) {
  if (!connectorIdsOfParts(parts).length) return '';
  if (!canCallTools) return 'connectorNeedToolModel';
  if (ownSearchReply) return 'connectorOwnSearch';
  return onServer ? '' : 'connectorNotOnServer';
}
