// A message that asks for a space gets one (Allen's recording of 2026-12-27: the model knew that a space was wanted and had read the guide, and then went through old chats, connectors, the web and GitHub for two
// minutes, 25 calls, for something no search can find, and made nothing). The same as with the browser (server/browser-first.js): the model is told to begin with it, and once it has looked up a few things every
// further look-up is answered with "make it now", until there is a space.

/** What the page itself must show and the model does not know may be looked up before; so many times. */
export const LOOKUPS_BEFORE = 3;
/** A model that will not hear is let go on after so many refused rounds. */
const MOST_TIMES = 5;

// What is not looking something up: the pictures of the chat (one may be what the space is made after) and those drawn for the space, a skill that is loaded.
const NOT_A_LOOKUP = new Set(['generate_image', 'view_images', 'list_images', 'choose_image', 'load_skill', 'read_skill_file']);

export const MAKE_IT_NOW = 'Not done: enough was looked up. Make the space now with space_create (or space_edit for one made in this chat). What the space needs to know it reads by itself with the calls of the guide; what none of them gives cannot be had, so make it with the nearest thing that works and say in your answer what is missing.';

export const MAKE_A_SPACE = `# This message asks for a space
Make it in this reply. The guide is below; you have it already.
- Decide in a few sentences what it is. When it is about something the user has, or about figures you have not seen, look at them once with space_try (a few lines with the calls of the guide, on the real things). Then your next call is space_create with the whole page, or, when the message is about a space made in this chat, space_read and space_edit. Write the page in the call, never in your thoughts.
- Take the likeliest meaning and go on. Do not ask first. A space reaches everything the user has in this app (Noureon) and what is public on the web; the guide says which call gives what.
- Nothing about this app or what the user has in it is found on the web, on GitHub or in old chats: only the calls of the guide have it.
- Use your other tools before only for facts the page must show and no call of the space can read: ${LOOKUPS_BEFORE} look-ups at most.
- What no call gives cannot be had: make the space with the nearest thing that works, and say in one plain sentence what is missing.
- Should the message on a second reading ask for no space, just answer it.`;

/**
 * `isNeeded`: a tool this message plainly needs first (the browser, when a website has to be worked for what the space shows).
 * @param {{ making?: boolean, isSpaceTool: (name: string) => boolean, isNeeded?: (name: string) => boolean }} options
 */
export function createSpaceFirst({ making = false, isSpaceTool, isNeeded = () => false }) {
  let waiting = Boolean(making);
  let lookups = 0;
  let times = 0;
  return {
    /** The model asked for the guide by itself: it is making one. */
    begin() { if (!waiting && times === 0) waiting = true; },
    /** There is a space (or one was changed): nothing is held back any more. */
    made() { waiting = false; times = MOST_TIMES; },
    /** Of the calls of a round, those that are not done now: call -> what the model is told. */
    heldBack(calls) {
      if (!waiting || times >= MOST_TIMES) return new Map();
      const held = new Map();
      for (const call of calls) {
        if (isSpaceTool(call?.name) || NOT_A_LOOKUP.has(call?.name) || isNeeded(call?.name)) continue;
        if (lookups < LOOKUPS_BEFORE) lookups += 1;
        else held.set(call, MAKE_IT_NOW);
      }
      if (held.size) times += 1;
      return held;
    }
  };
}
