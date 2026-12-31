// Several tabs of the app on one device. They keep one store (workspace-store-v2.js); each save tells the others, and a tab that is seen takes up what they stored and it does not show yet: a new chat, new
// messages, a new name, a folder. It comes into the page the way a change from the cloud does (features/cloud-workspace-live-lifecycle.js), so an answer that is being written is left alone until it is over.

const CHANNEL_NAME = 'noureon-workspace-saved';
const SOON_MS = 120;
const AGAIN_MS = 3000;
const AGAIN_MAX_MS = 30_000;

const openChannel = (window) => {
  try { return typeof window?.BroadcastChannel === 'function' ? new window.BroadcastChannel(CHANNEL_NAME) : null; } catch { return null; }
};

/** `store()` gives the store of this page, or null; `exclusive(operation)` is the lock between the tabs. Returns { saved({ wrote, behind }), stop }. */
export function createWorkspaceTabs({ window = globalThis.window, username, store, exclusive, channel = openChannel(window), logger = console } = {}) {
  const document = window?.document;
  let timer = 0;
  let again = AGAIN_MS;
  let looking = false;
  let stopped = false;

  const later = (ms) => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void look(); }, ms);
    timer?.unref?.();
  };

  async function look() {
    // (A tab that is not seen waits until it is: it does not touch the storage for a page nobody looks at.)
    if (looking || document?.hidden) return;
    looking = true;
    try {
      const found = await exclusive(async () => store()?.changedElsewhere?.() ?? null);
      if (!found) { again = AGAIN_MS; return; }
      window.dispatchEvent(new window.CustomEvent('astra:cloud-workspace-committed', {
        detail: { workspace: found.workspace, tombstones: found.gone, taking: () => (held, given) => store()?.pageTook?.(found.versions, held, given), baseOf: (conversation) => store()?.pageBaseOf?.(conversation?.id) || null }
      }));
      // Not taken up when an answer is being written: looked at again until nothing is left.
      later(again);
      again = Math.min(again * 2, AGAIN_MAX_MS);
    } catch (error) {
      logger.warn?.('What another tab stored could not be read.', error);
    } finally {
      looking = false;
    }
  }

  const heard = ({ data }) => { if (data?.username === username) later(SOON_MS); };
  const seen = () => { if (!document.hidden) later(SOON_MS); };
  channel?.unref?.();
  channel?.addEventListener('message', heard);
  document?.addEventListener?.('visibilitychange', seen);
  return {
    saved({ wrote, behind }) {
      if (wrote) channel?.postMessage({ username });
      if (behind) later(SOON_MS);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      channel?.close?.();
      document?.removeEventListener?.('visibilitychange', seen);
    }
  };
}
