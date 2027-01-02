// "@" and "/" in the side panel: the lists of the message box (ui/composer/mention-list.js) as a page over the chat, in groups, with the tabs that are open first.
import { listExtras } from '../composer/mention-list.js';
import { icon } from './panel-icons.js';
import { hostOf } from './panel-parts.js';

const escapeText = (text) => String(text).replace(/[&<>"]/g, (one) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[one]));

export function addListSources(ctx) {
  const { document, win, link, text } = ctx;
  const html = document.documentElement;
  let tabs = [];
  let readAt = -Infinity;
  const read = async () => {
    readAt = win.performance.now();
    const found = await link.tabs();
    const same = found.map((tab) => `${tab.tabId} ${tab.title}`).join() === tabs.map((tab) => `${tab.tabId} ${tab.title}`).join();
    tabs = found;
    if (!same) document.dispatchEvent(new win.Event('noureon:list-changed'));
  };
  listExtras.title = (mark) => text(mark === '@' ? 'join' : 'skills');
  listExtras.closing = () => ({ icon: icon('x'), label: text('close') });
  listExtras.rows = (mark, query) => {
    if (mark !== '@') return [];
    if (win.performance.now() - readAt > 2000) void read();
    const words = query.trim().toLowerCase();
    return tabs.filter((tab) => `${tab.title} ${tab.url}`.toLowerCase().includes(words)).map((tab) => ({
      key: `tab:${tab.tabId}`, icon: tab.icon ? `<img src="${escapeText(tab.icon)}" alt="">` : icon('globe'), name: tab.title || hostOf(tab.url), note: hostOf(tab.url), kind: text('tab'),
      choose: () => ctx.toggleTab(tab, true)
    }));
  };
  // (Known before "@" is typed, so that the list is whole from the first moment.)
  document.getElementById('message-input').addEventListener('focus', () => { void read(); });
  link.watch(() => { void read(); });
  // How high the box is: the list ends where it begins.
  const bar = document.getElementById('input-bar-container');
  new win.ResizeObserver(() => html.style.setProperty('--pn-box', `${bar.offsetHeight}px`)).observe(bar);
}
