// The tabs of one task, kept together in a tab group of Chrome that carries the name of the task. Only these are there for the model (own-browser.js).
//
// The model works in its own tabs whether the person looks at them or not: a tab is brought to the front only when the person is looking at a tab of the task anyway. So they can read something else meanwhile.

const KEY = 'task';
const COLOR = 'grey';

export function createTabScope({ chrome, now = Date.now }) {
  let task = null; // { tabs: [id], own: [id], front, groupId, windowId, name }
  let clickedAt = 0;
  const save = () => (task ? chrome.storage.session.set({ [KEY]: task }) : chrome.storage.session.remove(KEY)).catch?.(() => {});

  const looking = async () => {
    const [active] = await chrome.tabs.query({ active: true, windowId: task.windowId });
    return !active || task.tabs.includes(active.id);
  };
  async function group(tabId) {
    try {
      const groupId = await chrome.tabs.group({ tabIds: [tabId], ...(task.groupId ? { groupId: task.groupId } : { createProperties: { windowId: task.windowId } }) });
      if (groupId !== task.groupId) { task.groupId = groupId; await chrome.tabGroups.update(groupId, { title: task.name, color: COLOR }); }
    } catch { /* a window without groups (an app window): the tabs are known all the same */ }
  }
  async function take(tab, { own = false } = {}) {
    if (!task.tabs.includes(tab.id)) task.tabs.push(tab.id);
    if (own && !task.own.includes(tab.id)) task.own.push(tab.id);
    await group(tab.id);
    await save();
  }

  chrome.tabs.onRemoved.addListener((tabId) => {
    if (!task?.tabs.includes(tabId)) return;
    task.tabs = task.tabs.filter((id) => id !== tabId);
    task.own = task.own.filter((id) => id !== tabId);
    if (task.front === tabId) task.front = task.tabs.at(-1) ?? null;
    save();
  });
  // A page of the task opened another tab (a link, a sign-in window) right after the model clicked: it belongs to the task, and the model goes on in it, as in any browser. Chrome names the tab it came from for
  // every new tab, also for one the person opens with the keyboard meanwhile, so the page itself must have said that it opens one (`pageOpens`). The two come in either order.
  let opening = null; // { from, at }: a page said that it opens a tab
  let fresh = null; // { tab, at }: a tab that just came, from a tab of the task
  const SOON_MS = 1500;
  const match = () => {
    if (!task || !opening || !fresh || fresh.tab.openerTabId !== opening.from || Math.abs(fresh.at - opening.at) > SOON_MS) return;
    const { tab } = fresh;
    opening = null; fresh = null;
    task.front = tab.id;
    void take(tab, { own: true });
  };
  chrome.tabs.onCreated.addListener((tab) => {
    if (task?.tabs.includes(tab.openerTabId)) { fresh = { tab, at: now() }; match(); }
  });

  return {
    get running() { return Boolean(task); },
    get front() { return task?.front ?? null; },
    get windowId() { return task?.windowId ?? null; },
    has: (tabId) => Boolean(task?.tabs.includes(tabId)),
    isOwn: (tabId) => Boolean(task?.own.includes(tabId)),
    clicked() { clickedAt = now(); },
    pageOpens(tabId) { if (now() - clickedAt < 5000) { opening = { from: tabId, at: now() }; match(); } },
    /** Chrome ended the background page in the middle of a task: it goes on with what was kept. */
    async restore() { task = (await chrome.storage.session.get(KEY))[KEY] || null; return Boolean(task); },
    async begin({ tab, name }) {
      task = { tabs: [], own: [], front: null, groupId: null, windowId: tab.windowId, name };
      if (tab.id && !tab.incognito) { task.front = tab.id; await take(tab); }
      await save();
    },
    async tabs() { return task ? (await Promise.all(task.tabs.map((id) => chrome.tabs.get(id).catch(() => null)))).filter(Boolean) : []; },
    async create({ url, background = false }) {
      const active = !background && await looking();
      const tab = await chrome.tabs.create({ url, active, windowId: task.windowId, ...(task.front ? { openerTabId: task.front } : {}) });
      if (!background) task.front = tab.id;
      await take(tab, { own: true });
      return tab;
    },
    async enter(tabId) {
      const seen = await looking();
      task.front = tabId;
      if (seen) await chrome.tabs.update(tabId, { active: true });
      await save();
    },
    /** The tabs stay open; only the group goes, and the model has none of them any more. */
    async end() {
      const ids = task?.tabs || [];
      task = null;
      await save();
      if (ids.length) await chrome.tabs.ungroup(ids).catch(() => {});
    }
  };
}
