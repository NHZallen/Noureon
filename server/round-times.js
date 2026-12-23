// How long each turn of a reply took, kept with the run (server_runs.usage.times), so that a slow reply can be told apart: a slow model, or slow tools (NOU-246). Only times, nothing of what was said or done.
//
//   { gap: ms since the end of the turn before (the tools of that turn; 0 for the first), first: ms until the model gave anything, ms: ms of the whole answer of the model }

export const MAX_ROUND_TIMES = 80;

/** Wraps `streamApiCall(requestParts, onChunk, signal, retry, options)`: `onTime` is told of each call when it ends, also of one that failed. */
export function timedStream(streamApiCall, { onTime, now = Date.now }) {
  let lastEnd = null;
  return async (requestParts, onChunk, signal, retry, options, ...rest) => {
    const start = now();
    let first = null;
    const noted = (callback) => (typeof callback !== 'function' ? callback : (...args) => { first ??= now() - start; return callback(...args); });
    // Only the callbacks that are there are wrapped (that one is there at all can change what is asked of the model).
    const watched = options ? { ...options } : options;
    for (const name of ['onReasoning', 'onToolArguments']) if (typeof watched?.[name] === 'function') watched[name] = noted(watched[name]);
    try {
      return await streamApiCall(requestParts, noted(onChunk), signal, retry, watched, ...rest);
    } finally {
      const end = now();
      onTime({ gap: lastEnd === null ? 0 : Math.round(start - lastEnd), ...(first === null ? {} : { first: Math.round(first) }), ms: Math.round(end - start) });
      lastEnd = end;
    }
  };
}
