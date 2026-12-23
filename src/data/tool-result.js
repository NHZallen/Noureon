// What a tool gives back to the model: words, or words with pictures (the picture a text model has just drawn, shown to it so it can say how it
// came out). The loaders of the loops (skills, connectors, pictures) return a string, or { content, images: [{ label, mimeType, data }] } with the
// pictures as base64 text. The loops keep the words as the call's answer and hand the pictures to the provider in the form it takes
// (src/app/runtime/features/tool-call-formats.js). The server reads this file too, so it may not use the browser (scripts/server-shared-modules.json).

/** Pictures one answer may carry, and the size of each (base64 characters): the model sees small pictures, not the originals. */
export const MAX_RESULT_IMAGES = 12;
export const MAX_RESULT_IMAGE_CHARS = 400_000;

const validImage = (image) => image
  && typeof image === 'object'
  && typeof image.data === 'string'
  && image.data.length > 0
  && image.data.length <= MAX_RESULT_IMAGE_CHARS
  && /^image\/(png|jpeg|webp|gif)$/.test(image.mimeType || '');

/** { content, images } for what a loader returned (a plain string has no pictures). */
export function toolResult(value) {
  if (value && typeof value === 'object' && !Array.isArray(value) && typeof value.content === 'string') {
    const images = Array.isArray(value.images) ? value.images.filter(validImage).slice(0, MAX_RESULT_IMAGES).map((image) => ({ label: String(image.label || '').slice(0, 300), mimeType: image.mimeType, data: image.data })) : [];
    return { content: value.content, images };
  }
  return { content: typeof value === 'string' ? value : JSON.stringify(value ?? ''), images: [] };
}

/** A result of a round as the loops keep it: the answer's words, and its pictures when it has any. */
export function keepToolResult(call, value) {
  const { content, images } = toolResult(value);
  return { id: call.id, geminiId: call.geminiId, name: call.name, content, ...(images.length ? { images } : {}) };
}

/** The pictures of all the answers of a round, in order: [{ label, mimeType, data }]. */
export const roundImages = (results = []) => results.flatMap((result) => (Array.isArray(result?.images) ? result.images : []));

/** A round for a snapshot kept to resume from: without the pictures (they are large, and only the round after the call needs them). */
export const withoutImages = (turns = []) => turns.map((turn) => ({ ...turn, results: (turn.results || []).map(({ images: _images, ...rest }) => rest) }));

/**
 * The pictures of the browser that are sent again with every round: each look at a page brings one, and what the page showed twenty looks ago only makes every request larger and slower. The last few stay (the
 * model may compare); the words of every look stay. They are let go a few at a time, not one each round: a request whose beginning is as it was is answered faster by services that keep it.
 */
export const BROWSER_PICTURES = Object.freeze({ most: 6, kept: 3 });
export function letGoOfOldPictures(turns = [], { most, kept } = BROWSER_PICTURES) {
  const looks = turns.flatMap((turn) => turn.results || []).filter((result) => result.images?.length && String(result.name || '').startsWith('browser_'));
  if (looks.length <= most) return;
  for (const look of looks.slice(0, -kept)) {
    delete look.images;
    look.content += '\n(The picture of this earlier look is not shown any more.)';
  }
}

// Rounds in a row that may ask only for tools that do not exist; then no tools are offered any more and the model writes its answer.
export const MAX_UNKNOWN_ROUNDS = 3;

/**
 * The calls of a reply's rounds, with the ones to tools that do not exist (a name with a letter missing, a tool of another app): every call of a round must be answered, or the service refuses the next request
 * and the reply is lost, and a round with only such calls ended the reply with nothing written. `take(calls, { knows, wrote })` gives the calls of the round to answer: none when it is over (no calls, or words
 * were written and nothing real was asked for). `answer(call, tools)` is what the model is told for an unknown one.
 */
export function createRoundCalls() {
  let unknownRounds = 0;
  return {
    get givenUp() { return unknownRounds >= MAX_UNKNOWN_ROUNDS; },
    take(calls, { knows, wrote = false }) {
      const asked = Array.isArray(calls) ? calls : [];
      const real = asked.some((call) => knows(call.name));
      if (!real && (wrote || !asked.length)) return [];
      unknownRounds = real ? 0 : unknownRounds + 1;
      return asked;
    },
    answer: (call, tools) => keepToolResult(call, `There is no tool named "${String(call.name || '').slice(0, 80)}". ${tools.length ? `The tools are: ${tools.map((tool) => tool.name).join(', ')}.` : 'There are no tools now.'} Call one of them, or answer without a tool.`)
  };
}
