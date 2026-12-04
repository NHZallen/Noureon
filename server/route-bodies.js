// What the bodies of the requests that answer a question of a running reply look like, said once (src/app/runtime/utils/schema.js) instead of a hand-written test in each route. A field the schema does not
// name is dropped, as the routes always ignored it; a body that is not an object, a field of the wrong kind or a text outside its limits is a bad request.

import { literal, object, string } from '../src/app/runtime/utils/schema.js';

const ASK_ID = string({ pattern: /^[A-Za-z0-9-]{8,64}$/ });
/** @type {{ unknown: 'strip' }} */
const loose = { unknown: 'strip' };

export const BODIES = Object.freeze({
  /** A tool's command wants to reach a site; and a tool of a connector wants to run. */
  permissionAnswer: object({ askId: ASK_ID, decision: literal('once', 'always', 'deny') }, loose),
  /** The window that asked for a login a tool needs. */
  credentialAnswer: object({ askId: ASK_ID, decision: literal('saved', 'cancel') }, loose),
  /** The question a text model's picture tool asks. */
  imageAnswer: object({ askId: ASK_ID, answer: string({ max: 320 }) }, loose),
  /** One model of a council leaves it. */
  councilMember: object({ modelId: string({ min: 1, max: 200 }) }, loose)
});
