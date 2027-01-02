// The tabs of one task, kept together in a tab group of Chrome that carries the name of the conversation. Only these are there for the model (own-browser.js).
//
// The model works in its own tabs whether the person looks at them or not: a tab is brought to the front only when the person is looking at a tab of the task anyway. So they can read something else meanwhile.
//
// The group stays when the work is done, and the next message of the same conversation goes on in it. Its name says how it went: ✅ it is done, ❌ the person is needed (something went wrong, or it waits for them).
// The mark is taken back when the person sends the next message.

const KEY = 'task';
const COLOR = 'grey';
const MARKS = { need: '❌ ', done: '✅ ' };
const SOON_MS = 1500;

export function createTabScope({ chrome, now = Date.now }) {
  let task = null; // { running, conversation, tabs: [id], own: [id], front, groupId, windowId, name, mark }
  let clickedAt = 0;
  let blocked = []; // the sites the person does not want worked on
  const save = () => chrome.storage.session.set({ [KEY]: task });
  const write = async () => { if (task?.groupId) await chrome.tabGroups.update(task.groupId, { title: `${MARKS[task.mark] || ''}${task.name}` }).catch(() => {}); };

  const looking = async () => {
    const [active] = await chrome.tabs.query({ active: true, windowId: task.windowId });
    return !active || task.tabs.includes(active.id);
  };
  async function group(tab) {
    // (A tab the person keeps in a group of their own stays there: it is known all the same.)
    if (tab.groupId > 0 && tab.groupId !== task.groupId) return;
    try {
      const groupId = await chrome.tabs.group({ tabIds: [tab.id], ...(task.groupId ? { groupId: task.groupId } : { createProperties: { windowId: task.windowId } }) });
      if (groupId !== task.groupId) { task.groupId = groupId; await chrome.tabGroups.update(groupId, { color: COLOR }); await write(); }
    } catch { /* a window without groups (an app window) */ }
  }
  async function take(tab, { own = false } = {}) {
    if (!task.tabs.includes(tab.id)) task.tabs.push(tab.id);
    if (own && !task.own.includes(tab.id)) task.own.push(tab.id);
    await group(tab);
    await save();
  }

  chrome.tabs.onRemoved.addListener((tabId) => {
    if (!task?.tabs.includes(tabId)) return;
    task.tabs = task.tabs.filter((id) => id !== tabId);
    task.own = task.own.filter((id) => id !== tabId);
    if (task.front === tabId) task.front = task.tabs.at(-1) ?? null;
    void save();
  });
  // The person took the group apart, or closed it: the next work makes a new one.
  chrome.tabGroups.onRemoved.addListener((group) => { if (task?.groupId === group.id) { task.groupId = null; void save(); } });

  // A page of the task opened another tab (a link, a sign-in window) right after the model clicked: it belongs to the task, and the model goes on in it, as in any browser. Chrome names the tab it came from for
  // every new tab, also for one the person opens with the keyboard meanwhile, so the page itself must have said that it opens one (`pageOpens`). The two come in either order.
  let opening = null; // { from, at }: a page said that it opens a tab
  let fresh = null; // { tab, at }: a tab that just came, from a tab of the task
  const match = () => {
    if (!task?.running || !opening || !fresh || fresh.tab.openerTabId !== opening.from || Math.abs(fresh.at - opening.at) > SOON_MS) return;
    const { tab } = fresh;
    opening = null; fresh = null;
    task.front = tab.id;
    void take(tab, { own: true });
  };
  chrome.tabs.onCreated.addListener((tab) => {
    if (task?.running && task.tabs.includes(tab.openerTabId)) { fresh = { tab, at: now() }; match(); }
  });

  return {
    get running() { return Boolean(task?.running); },
    get front() { return task?.front ?? null; },
    get windowId() { return task?.windowId ?? null; },
    get conversation() { return task?.conversation ?? ''; },
    has: (tabId) => Boolean(task?.tabs.includes(tabId)),
    block(sites) { blocked = (Array.isArray(sites) ? sites : []).filter((site) => typeof site === 'string').slice(0, 200); void chrome.storage.session.set({ blocked }); },
    /** Whether the page of an address is on one of those sites. */
    isBlocked(url) { try { const site = new URL(url).hostname.replace(/^www\./, ''); return blocked.some((one) => site === one || site.endsWith(`.${one}`)); } catch { return false; } },
    isOwn: (tabId) => Boolean(task?.own.includes(tabId)),
    clicked() { clickedAt = now(); },
    pageOpens(tabId) { if (now() - clickedAt < 5000) { opening = { from: tabId, at: now() }; match(); } },
    /** Chrome ended the background page in the middle of a task: it goes on with what was kept. */
    async restore() { const kept = await chrome.storage.session.get([KEY, 'blocked']); task = kept[KEY] || null; blocked = kept.blocked || []; return Boolean(task?.running); },
    /** The work of a message begins: with the tab beside the panel in front, and the other tabs the person added. The same conversation goes on in its group. */
    async begin({ tab, name, conversation = '', more = [] }) {
      const goesOn = Boolean(task && conversation && task.conversation === conversation && task.windowId === tab.windowId);
      if (!goesOn) task = { tabs: [], own: [], front: null, groupId: null, windowId: tab.windowId, name, conversation, mark: '' };
      Object.assign(task, { running: true, mark: '' });
      task.front = tab.id;
      for (const one of [tab, ...more]) if (one?.id && !one.incognito) await take(one);
      await write();
      await save();
    },
    /** ✅, ❌ or nothing before the name of the group. */
    async mark(mark) { if (task) { task.mark = MARKS[mark] ? mark : ''; await write(); await save(); } },
    async rename(conversation, name) { if (task && name && task.conversation === conversation && task.name !== name) { task.name = name; await write(); await save(); } },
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
    /** The work is over: the tabs and their group stay as they are. */
    async end(mark) {
      if (!task) return;
      task.running = false;
      await this.mark(mark);
    }
  };
}
