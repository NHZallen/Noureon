// The tabs of one task, kept together in a tab group of Chrome that carries the name of the conversation. Only these are there for the model (own-browser.js).
//
// The model works in its own tabs whether the person looks at them or not: a tab is brought to the front only when the person is looking at a tab of the task anyway. So they can read something else meanwhile.
//
// The group is there as soon as the panel is opened (`open`), with the tab beside it; a group nothing was done in goes again when the panel is closed. It stays when the work is done, and the next message of the
// same conversation goes on in it. Its name says how it went: ✅ it is done, ❌ the person is needed (something went wrong, or it waits for them). The marks are taken back when the person sends the next message.
// Every conversation has a group of its own; a group the person made themselves is left alone.

const KEY = 'task';
const COLOR = 'grey';
const MARKS = { need: '❌ ', done: '✅ ' };
const SOON_MS = 1500;
const NAME = 'Noureon';
const MARKED = /^(?:❌|✅) /;

/** `onLeft(tabId)`: the person closed what was being worked, the last tab of it or its whole group. */
export function createTabScope({ chrome, now = Date.now, onLeft = () => {} }) {
  let task = null; // { running, conversation, tabs: [id], own: [id], front, groupId, windowId, name, mark }
  // The groups made here: id -> { windowId, name, mark, used }. Chrome keeps the groups themselves (also over a restart); one that has a mark of ours, or our name, is known again.
  let groups = {};
  // What changes the groups is done one after the other (the panel opens while a message goes off).
  let turn = Promise.resolve();
  const inTurn = (work) => { const done = turn.then(work); turn = done.catch(() => {}); return done; };
  let clickedAt = 0;
  let blocked = []; // the sites the person does not want worked on
  const save = () => chrome.storage.session.set({ [KEY]: task, groups });
  const title = (id) => chrome.tabGroups.update(Number(id), { title: `${MARKS[groups[id].mark] || ''}${groups[id].name}` }).catch(() => {});
  const write = async () => {
    const own = groups[task?.groupId];
    if (!own) return;
    Object.assign(own, { name: task.name, mark: task.mark, used: true });
    await title(task.groupId);
  };
  /** Whether a group is one of ours. */
  async function isOurs(groupId) {
    if (groups[groupId]) return true;
    const found = await chrome.tabGroups.get(groupId).catch(() => null);
    if (!found || !(MARKED.test(found.title || '') || found.title === NAME)) return false;
    groups[groupId] = { windowId: found.windowId, name: found.title.replace(MARKED, ''), mark: '', used: true };
    return true;
  }
  const make = async (tab) => {
    const groupId = await chrome.tabs.group({ tabIds: [tab.id], createProperties: { windowId: tab.windowId } });
    groups[groupId] = { windowId: tab.windowId, name: NAME, mark: '', used: false };
    await chrome.tabGroups.update(groupId, { color: COLOR }).catch(() => {});
    return groupId;
  };

  const looking = async () => {
    const [active] = await chrome.tabs.query({ active: true, windowId: task.windowId });
    return !active || task.tabs.includes(active.id);
  };
  async function group(tab) {
    // (A tab the person keeps in a group of their own, or pinned, stays there: it is known all the same.)
    if (tab.pinned || (tab.groupId > 0 && tab.groupId !== task.groupId && !(await isOurs(tab.groupId)))) return;
    try {
      if (!task.groupId) task.groupId = await make(tab);
      else if (tab.groupId !== task.groupId) await chrome.tabs.group({ tabIds: [tab.id], groupId: task.groupId });
      if (!(task.inGroup ||= []).includes(tab.id)) task.inGroup.push(tab.id);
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
    if (!task.running) return;
    const grouped = (task.inGroup || []).includes(tabId);
    task.inGroup = (task.inGroup || []).filter((id) => id !== tabId);
    if (!task.tabs.length || (grouped && !task.inGroup.length)) onLeft(tabId);
  });
  // The person took the group apart, or closed it: the next work makes a new one.
  chrome.tabGroups.onRemoved.addListener((gone) => { delete groups[gone.id]; if (task?.groupId === gone.id) task.groupId = null; void save(); });

  /** The conversation that is at work, or will be: with the tab beside the panel in front, and the tabs the person added. The same one goes on in its group; another one takes the group that waits for it, or a new one. */
  async function enter({ tab, name, conversation, more = [] }) {
    const goesOn = Boolean(task && conversation && task.conversation === conversation && task.windowId === tab.windowId);
    if (!goesOn) {
      const waiting = Object.keys(groups).map(Number).find((id) => groups[id].windowId === tab.windowId && !groups[id].used) ?? null;
      task = { running: false, tabs: [], own: [], front: null, groupId: waiting, windowId: tab.windowId, name: name || NAME, conversation, mark: '' };
    } else if (name) task.name = name;
    task.front = tab.id;
    for (const one of [tab, ...more]) if (one?.id && !one.incognito) await take(one);
    // (The group waited with another tab than the one the message is about.)
    if (!goesOn && task.groupId) {
      const others = (await chrome.tabs.query({ groupId: task.groupId }).catch(() => [])).filter((one) => !task.tabs.includes(one.id)).map((one) => one.id);
      if (others.length) await chrome.tabs.ungroup(others).catch(() => {});
    }
  }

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
    get waits() { return task?.mark === 'need'; },
    has: (tabId) => Boolean(task?.tabs.includes(tabId)),
    block(sites) { blocked = (Array.isArray(sites) ? sites : []).filter((site) => typeof site === 'string').slice(0, 200); void chrome.storage.session.set({ blocked }); },
    /** Whether the page of an address is on one of those sites. */
    isBlocked(url) { try { const site = new URL(url).hostname.replace(/^www\./, ''); return blocked.some((one) => site === one || site.endsWith(`.${one}`)); } catch { return false; } },
    isOwn: (tabId) => Boolean(task?.own.includes(tabId)),
    clicked() { clickedAt = now(); },
    pageOpens(tabId) { if (now() - clickedAt < 5000) { opening = { from: tabId, at: now() }; match(); } },
    /** Chrome ended the background page in the middle of a task: it goes on with what was kept. */
    async restore() { const kept = await chrome.storage.session.get([KEY, 'blocked', 'groups']); task = kept[KEY] || null; groups = kept.groups || {}; blocked = kept.blocked || []; return Boolean(task?.running); },
    /** The panel was opened beside this tab: its group is there from now on. A tab that is in a group already stays in it. */
    open: (tab) => inTurn(async () => {
      if (!tab?.id || tab.incognito || tab.pinned || tab.groupId > 0) return;
      if (Object.values(groups).some((one) => one.windowId === tab.windowId && !one.used)) return;
      try { const id = await make(tab); await title(id); await save(); } catch { /* a window without groups */ }
    }),
    /** The panel of a window was closed: a group nothing was done in goes. */
    close: (windowId) => inTurn(async () => {
      for (const id of Object.keys(groups).map(Number)) {
        if (groups[id].windowId !== windowId || groups[id].used) continue;
        const tabs = await chrome.tabs.query({ groupId: id }).catch(() => []);
        delete groups[id];
        if (tabs.length) await chrome.tabs.ungroup(tabs.map((one) => one.id)).catch(() => {});
      }
      await save();
    }),
    /** The person sends a message: every mark is taken back, and the group of the conversation is there. (While work goes on, the message is for that work.) */
    prepare: ({ tab, name, conversation = '', more = [] }) => inTurn(async () => {
      if (task?.running) return;
      for (const id of Object.keys(groups)) if (groups[id].mark) { groups[id].mark = ''; await title(id); }
      if (task) task.mark = '';
      if (tab) await enter({ tab, name, conversation, more });
      await write();
      await save();
    }),
    /** The work of a message begins. */
    begin: ({ tab, name, conversation = '', more = [] }) => inTurn(async () => {
      // (The name the page gave the conversation is the one that counts.)
      await enter({ tab, name: task?.conversation === conversation && conversation ? '' : name, conversation, more });
      Object.assign(task, { running: true, mark: '' });
      await write();
      await save();
    }),
    /** ✅, ❌ or nothing before the name of the group. */
    async mark(mark) { if (task) { task.mark = MARKS[mark] ? mark : ''; await write(); await save(); } },
    /** A reply of the conversation is over, also one that needed no page. What the work itself said of how it went stands. */
    async over(conversation, mark) { if (task && !task.running && !task.mark && task.conversation === conversation) await this.mark(mark); },
    async rename(conversation, name) { if (task && name && task.conversation === conversation && task.name !== name) { task.name = name; await write(); await save(); } },
    async tabs() { return task ? (await Promise.all(task.tabs.map((id) => chrome.tabs.get(id).catch(() => null)))).filter(Boolean) : []; },
    async create({ url, background = false }) {
      const active = !background && await looking();
      const tab = await chrome.tabs.create({ url, active, windowId: task.windowId, ...(task.front ? { openerTabId: task.front } : {}) });
      if (!background) task.front = tab.id;
      await take(tab, { own: true });
      return tab;
    },
    async goTo(tabId) {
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
