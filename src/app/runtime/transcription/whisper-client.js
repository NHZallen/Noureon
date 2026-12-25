// The page's side of Whisper in a worker (whisper-worker.js): the same call as whisper-browser.js, `run(audio, { language, signal }) -> text`, while the screen goes on.
// A stop ends the worker (there is no other way to stop the model), unless another recording is still waiting for it; the next call starts a new one.

const stopped = () => new DOMException('The transcription was stopped.', 'AbortError');

const makeModuleWorker = () => new Worker(new URL('./whisper-worker.js', import.meta.url), { type: 'module', name: 'whisper' });

export function createWorkerWhisper({ size, onProgress = () => {}, makeWorker = makeModuleWorker } = {}) {
  let worker = null;
  let last = 0;
  const waiting = new Map();
  const end = (error) => {
    worker?.terminate();
    worker = null;
    for (const call of waiting.values()) call.reject(error);
    waiting.clear();
  };
  const start = () => {
    if (worker) return worker;
    worker = makeWorker();
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        onProgress(data.event);
        return;
      }
      const call = waiting.get(data.id);
      if (!call) return;
      waiting.delete(data.id);
      if (data.type === 'result') call.resolve(data.text);
      else call.reject(new Error(data.message));
    };
    // (A worker that could not be started, or died for want of memory, answers nothing.)
    worker.onerror = (event) => end(new Error(event?.message || 'Whisper stopped. The device may not have enough memory for it.'));
    return worker;
  };

  const run = (audio, { language = '', signal } = {}) => new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(stopped());
      return;
    }
    last += 1;
    const id = last;
    waiting.set(id, { resolve, reject });
    signal?.addEventListener?.('abort', () => {
      if (!waiting.has(id)) return;
      if (waiting.size === 1) {
        end(stopped());
        return;
      }
      waiting.delete(id);
      reject(stopped());
    }, { once: true });
    start().postMessage({ id, size, audio, language });
  });
  // Ends the worker, and so frees the model, when no recording is waiting for it (one that is waiting is finished first; the worker then stays until the page is left).
  run.dispose = () => {
    if (waiting.size) return;
    worker?.terminate();
    worker = null;
  };
  return run;
}
