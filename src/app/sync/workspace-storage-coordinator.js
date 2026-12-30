// The one who writes the workspace on this device: one operation at a time, in this tab and between the tabs (a Web Lock).
// A tab that iOS has frozen keeps the lock it had for as long as it is frozen, and every save in the other tabs waited for it (Allen, 2026-12-26). So whoever waits for a while asks, over a channel between
// the tabs, whether the one who holds it is still there; when nobody answers the lock is taken over. (What the frozen tab had begun goes on when it wakes up, and its caller is given its result as before.)

export const WORKSPACE_STORAGE_LOCK_NAME = 'noureon-workspace-storage-v1';

const PATIENCE_MS = 2500;
const ANSWER_MS = 2000;

const openChannel = (name) => {
  try { return typeof globalThis.document === 'object' && typeof globalThis.BroadcastChannel === 'function' ? new globalThis.BroadcastChannel(name) : null; } catch { return null; }
};

/** `promise`, or false after `ms`. */
const within = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => resolve(false), ms);
  promise.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
});

export function createWorkspaceStorageCoordinator({
  lockManager = globalThis.navigator?.locks,
  lockName = WORKSPACE_STORAGE_LOCK_NAME,
  makeChannel = () => openChannel(`${lockName}-holder`),
  patienceMs = PATIENCE_MS,
  answerMs = ANSWER_MS
} = {}) {
  let workspaceStorageQueue = Promise.resolve();
  let channel;
  let holding = false;
  let questions = 0;
  const answers = new Map();
  const me = Math.random().toString(36).slice(2);

  function listen() {
    if (channel !== undefined) return;
    channel = makeChannel() || null;
    channel?.unref?.();
    channel?.addEventListener('message', ({ data }) => {
      if (data?.asks && holding) channel.postMessage({ here: data.asks });
      else if (data?.here) answers.get(data.here)?.(true);
    });
  }

  /** Whether the tab that holds the lock says that it is there. (Where the tabs cannot talk it is taken to be.) */
  async function holderAnswers() {
    if (!channel) return true;
    const question = `${me}-${questions += 1}`;
    const answer = new Promise((resolve) => { answers.set(question, resolve); });
    channel.postMessage({ asks: question });
    try { return await within(answer, answerMs); } finally { answers.delete(question); }
  }

  async function holdLock(operation) {
    let begun = null;
    let tellBegun;
    const beginning = new Promise((resolve) => { tellBegun = resolve; });
    // (The place in the queue is kept when the lock is taken over: its turn comes later and finds the work begun.)
    const begin = () => {
      if (!begun) {
        holding = true;
        begun = (async () => operation())().finally(() => { holding = false; });
        tellBegun(true);
      }
      return begun;
    };
    const queued = lockManager.request(lockName, { mode: 'exclusive' }, begin);
    // (Refused before the work began: there is nothing to wait for. Refused after: another tab took over, and the work goes on.)
    const refused = new Promise((_resolve, reject) => { queued.catch((error) => { if (!begun) reject(error); }); });
    refused.catch(() => {});
    while (!await within(Promise.race([beginning, refused]), patienceMs)) {
      if (await holderAnswers() || begun) continue;
      lockManager.request(lockName, { mode: 'exclusive', steal: true }, begin).catch(() => {});
      await Promise.race([beginning, refused]);
    }
    return begun;
  }

  function withWorkspaceStorageExclusive(operation) {
    if (typeof operation !== 'function') {
      return Promise.reject(new TypeError('Workspace storage operation must be a function.'));
    }

    const run = () => {
      if (typeof lockManager?.request !== 'function') return operation();
      listen();
      return holdLock(operation);
    };
    const result = workspaceStorageQueue
      .catch(() => {})
      .then(run);
    // (What the queue keeps is only the end of the operation, not what it gave: often the whole workspace, with every attachment, which stayed in memory until the next operation.)
    workspaceStorageQueue = result.then(() => {}, () => {});
    return result;
  }

  return { withWorkspaceStorageExclusive };
}

const defaultCoordinator = createWorkspaceStorageCoordinator();

export const withWorkspaceStorageExclusive = operation => (
  defaultCoordinator.withWorkspaceStorageExclusive(operation)
);
