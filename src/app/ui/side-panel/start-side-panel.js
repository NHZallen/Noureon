// The side panel of the extension (docs/superpowers/specs/2027-01-02-browser-extension-design.md): its header, what it says before the first message, the pages that go with a message, its message box, and the
// full pages its menus are. The chat itself is the one of the website; only what is around it is made here, for a narrow window that is worked with a mouse and a keyboard. Loaded only in the panel.
import '../../../styles/side-panel.css';
import { createPickerChoices } from '../../runtime/council/council-controls-choices.js';
import { getModelReasoningConfig, normalizeReasoningEffort } from '../../runtime/shell/model-registry.js';
import { modeOfChat, setModeOfChat } from '../../runtime/side-panel/chat-modes.js';
import { getPanelLink } from '../../runtime/side-panel/panel-start.js';
import { createAddPage } from './add-page.js';
import { createChatPages } from './chat-pages.js';
import { addListSources } from './list-pages.js';
import { glyph, hostOf, iconButton, make, pageIcon, picture, shortUrl } from './panel-parts.js';
import { createPages } from './panel-pages.js';
import { readBesidePageWith } from '../../runtime/side-panel/beside-page.js';
import { siteIconUrl } from '../../../shared/run-record/site-icon.js';
import { panelText } from './panel-texts.js';
import { MODE_ICONS, createSettingPages } from './setting-pages.js';
import { computerName } from '../../runtime/side-panel/computer-name.js';
import { createEntryPages } from './entry-pages.js';
import { createStepFollower } from './follow-steps.js';
import { createStepPictures } from './step-pages.js';

const PAGE_IDEAS = [['list', 'sumUp'], ['search', 'whatCanDo'], ['globe', 'translate']];

export async function startSidePanel(app) {
  const { document } = app;
  const win = document.defaultView;
  const html = document.documentElement;
  const link = await getPanelLink();
  html.dataset.sidePanel = '';
  const language = () => app.configAccess.getConfig().uiLanguage || 'zh-TW';
  const text = (key, values) => panelText(language(), key, values);
  const workspace = document.getElementById('chat-workspace');
  const list = document.getElementById('message-list');
  const input = document.getElementById('message-input');
  const box = input.closest('.input-wrapper');

  const { chooseModel } = createPickerChoices({ ...app, models: app.models, getConfig: app.configAccess.getConfig, getI18n: () => app.i18n, getModelReasoningConfig, normalizeReasoningEffort, afterPaint: (act) => win.setTimeout(act, 0) });
  const open = () => app.getActiveConversation();
  link.next.mode = (id) => modeOfChat(id, app.configAccess.getConfig());
  link.next.nameOf = (id) => { const chat = open(); return chat?.id === id && !isNew() ? chat.title || '' : ''; };
  link.next.blocked = () => app.configAccess.getConfig().browserBlock || [];
  const isNew = () => !list.querySelector('.message-item');
  const ctx = {
    document, win, text, link, language,
    app: { ...app, chooseModel },
    focus: () => input.focus({ preventScroll: true }),
    refreshMenu: () => app.updateFunctionButtonsState(),
    newChat: () => { link.next.more = []; void app.startNewChat(); ctx.focus(); },
    mode: () => modeOfChat(open()?.id, app.configAccess.getConfig()),
    setMode(mode) { setModeOfChat(open()?.id, mode); refresh(); },
    toggleTab(tab, on) {
      if (tab.tabId === link.beside.page?.tabId) link.next.without = !on;
      else link.next.more = on ? [...link.next.more, tab].slice(0, 8) : link.next.more.filter((one) => one.tabId !== tab.tabId);
      refresh();
    },
    async capture() {
      const taken = await link.ask('capture', { hint: text('captureHint') }, 120_000);
      if (taken?.cancelled) return;
      if (!taken?.picture) { app.showNotification(text('captureFailed'), 'warning'); return; }
      const blob = await (await win.fetch(taken.picture)).blob();
      const files = new win.DataTransfer();
      files.items.add(new win.File([blob], `${text('capture')}.png`, { type: 'image/png' }));
      const chooser = document.getElementById('image-video-input');
      chooser.files = files.files;
      chooser.dispatchEvent(new win.Event('change', { bubbles: true }));
      ctx.focus();
    },
    computerName: () => computerName(win),
    refresh: () => refresh()
  };

  // ---- The full pages
  const entry = createEntryPages(ctx);
  const pages = createPages({ document, root: document.getElementById('app-container') || document.body, text, builders: { ...createChatPages(ctx), add: createAddPage(ctx), ...createSettingPages(ctx), old: entry.old } });
  ctx.pages = pages;
  entry.watchSignIn();
  const follower = createStepFollower({ document, win });
  ctx.stepsChanged = () => follower.changed();
  createStepPictures(ctx);
  // (Each once: the person may put it away and only talk.)
  const told = new Set();
  const tellOnce = (name, now) => { if (now && !told.has(name)) { told.add(name); pages.show(name); } else if (!now) told.delete(name); };

  // ---- The header
  const head = make(document, 'header', 'pn-hd pn-top');
  const title = make(document, 'button', 'pn-t');
  title.type = 'button';
  const name = make(document, 'span', 'pn-el');
  title.append(name, glyph(document, 'down'));
  title.addEventListener('click', () => { if (!isNew()) pages.show('chat'); });
  const historyButton = iconButton(document, 'clock', text('history'), () => pages.show('history'));
  const newButton = iconButton(document, 'pen', text('newChat'), () => ctx.newChat());
  head.append(historyButton, title, newButton);
  workspace.prepend(head);

  // ---- Nothing said yet
  const hello = make(document, 'div', 'pn-hello');
  list.before(hello);
  const ask = (words) => { input.value = words; input.dispatchEvent(new win.Event('input', { bubbles: true })); app.submitChatForm(); };
  function drawHello() {
    const page = link.beside.page?.readable ? link.beside.page : null;
    const logo = picture(document, '/logo-mark.webp', 'pn-logo');
    const parts = [logo, make(document, 'div', 'pn-hi', text(page ? 'askPage' : 'askChat'))];
    if (page) {
      const about = make(document, 'div', 'pn-page');
      const words = make(document, 'span', 'pn-x');
      words.append(make(document, 'span', 'pn-el', page.title || hostOf(page.url)), make(document, 'small', 'pn-el', shortUrl(page.url)));
      about.append(page.picture ? picture(document, page.picture, 'pn-mini') : emptyMini(page), words);
      const ideas = make(document, 'div', 'pn-ideas');
      for (const [icon, key] of PAGE_IDEAS) {
        const button = make(document, 'button');
        button.type = 'button';
        button.append(glyph(document, icon), make(document, 'span', '', text(key)));
        button.addEventListener('click', () => { link.next.without = false; ask(text(key)); });
        ideas.append(button);
      }
      parts.push(about, ideas);
    }
    hello.replaceChildren(...parts);
  }
  const emptyMini = (page) => { const holder = make(document, 'span', 'pn-mini is-empty'); holder.append(pageIcon(document, page)); return holder; };

  // ---- The page a message was about, above it
  readBesidePageWith(() => (link.held || link.next.without || !link.beside.page?.readable ? null : link.beside.page));
  function drawBeside() {
    const messages = open()?.messages || [];
    for (const node of list.querySelectorAll('.message-item:not([data-beside])')) {
      node.dataset.beside = '';
      const page = messages[Number(node.dataset.messageIndex)]?.metadata?.besidePage;
      const stack = page && node.querySelector('.message-stack-user');
      if (!stack) continue;
      const line = make(document, 'div', 'pn-beside');
      line.append(pageIcon(document, { icon: page.icon || siteIconUrl(hostOf(page.url)) }), make(document, 'span', 'pn-el', page.title || hostOf(page.url)));
      stack.prepend(line);
    }
  }

  // ---- The message box: what goes with the message, and the row under the words
  const away = make(document, 'div', 'pn-away');
  box.before(away);
  const chips = make(document, 'div', 'pn-chips');
  box.prepend(chips);
  const tools = make(document, 'div', 'pn-tools');
  const addButton = iconButton(document, 'plus', text('attach'), () => pages.show('add'));
  const modeButton = make(document, 'button', 'pn-pill');
  modeButton.type = 'button';
  modeButton.addEventListener('click', () => pages.show('mode'));
  const modelButton = make(document, 'button', 'pn-pill pn-model');
  modelButton.type = 'button';
  modelButton.addEventListener('click', () => pages.show('model'));
  tools.append(addButton, modeButton, make(document, 'span', 'pn-space'), modelButton);
  box.append(tools);

  function chip(page, remove, words) {
    const node = make(document, 'span', 'pn-chip');
    node.append(pageIcon(document, page), make(document, 'span', 'pn-el', page.title || hostOf(page.url)), iconButton(document, 'x', words, remove));
    return node;
  }
  const running = () => Boolean(link.beside.work) || app.isReplying();
  function drawChips() {
    const { page } = link.beside;
    const shown = link.next.more.map((tab) => chip(tab, () => ctx.toggleTab(tab, false), text('removeTab', { name: tab.title })));
    if (page?.readable && !link.next.without && !link.held) shown.push(chip(page, () => ctx.toggleTab(page, false), text('removePage')));
    if (page && !page.readable) { const note = make(document, 'span', 'pn-chip is-note'); note.append(glyph(document, 'off'), text('notReadable')); shown.push(note); }
    chips.replaceChildren(...(running() ? [] : shown));
  }
  function drawAway() {
    const { work } = link.beside;
    away.hidden = !work?.away;
    if (away.hidden) return;
    const button = make(document, 'button', '', text('switchThere'));
    button.type = 'button';
    button.addEventListener('click', () => { void link.ask('show'); });
    away.replaceChildren(pageIcon(document, work), make(document, 'span', 'pn-el', text('workingIn', { name: work.title || hostOf(work.url) })), button);
  }
  const askWords = () => {
    const usual = app.i18n[language()]?.enterMessagePlaceholder;
    const own = text('runningHint');
    if (input.placeholder === usual || input.placeholder === own) input.placeholder = running() ? own : usual;
  };

  let named = '';
  let chatSeen = '';
  // (The language is the one of the account, which is known only once it is loaded.)
  function nameButtons() {
    for (const [button, key] of [[historyButton, 'history'], [newButton, 'newChat'], [addButton, 'attach']]) {
      button.title = text(key);
      button.setAttribute('aria-label', text(key));
    }
  }
  // A reply is over: the group of the tabs says how it went, also when no page was needed. (One the person stopped says nothing.)
  let replying = '';
  function tellOver(chat) {
    const now = app.isReplying() ? chat?.id || '' : '';
    if (now === replying) return;
    const was = replying;
    replying = now;
    if (!was || app.wasStopped()) return;
    const last = app.getConversations().find((one) => one.id === was)?.messages?.at(-1);
    if (last?.role === 'model') void link.ask('over', { conversation: was, mark: last.metadata?.replyNotice ? 'need' : 'done' });
  }
  function draw() {
    nameButtons();
    tellOver(open());
    const chat = open();
    const fresh = isNew();
    if (chat?.id !== chatSeen) { chatSeen = chat?.id; link.next.without = false; }
    html.dataset.panelNew = String(fresh);
    name.textContent = fresh ? text('newChat') : chat?.title || text('newChat');
    title.disabled = fresh;
    title.title = fresh ? '' : text('thisChat');
    const mode = ctx.mode();
    modeButton.replaceChildren(glyph(document, MODE_ICONS[mode]), make(document, 'span', '', text(mode)));
    modeButton.title = text('modeTitle');
    modelButton.textContent = String(app.normalizeConversationModel(chat)?.name || '').replace(/^.*?:\s*/, '').replace(/^Claude /, '');
    modelButton.title = text('chooseModel');
    if (fresh) drawHello();
    else drawBeside();
    drawChips();
    drawAway();
    askWords();
    // The group of the tabs has the name of the chat.
    const now = chat?.title && !fresh ? `${chat.id} ${chat.title}` : '';
    if (now && now !== named) { named = now; void link.ask('name', { conversation: chat.id, name: chat.title }); }
  }
  let waiting = 0;
  function refresh() { waiting ||= win.requestAnimationFrame(() => { waiting = 0; draw(); }); }
  const watch = new win.MutationObserver(refresh);
  watch.observe(list, { childList: true });
  for (const id of ['history-list', 'model-council-control', 'submit-btn-icon']) { const node = document.getElementById(id); if (node) watch.observe(node, { childList: true, subtree: true }); }
  input.addEventListener('composerplaceholderchange', askWords);
  let besideId = null;
  link.watch(({ page }) => {
    const id = page ? `${page.tabId} ${page.url}` : '';
    if (id !== besideId) { besideId = id; link.next.without = false; }
    link.next.more = link.next.more.filter((tab) => tab.tabId !== page?.tabId);
    if (link.held) pages.close();
    tellOnce('old', link.old);
    refresh();
  });
  // What is marked on the page beside the panel is asked about: with the right button there, or by coming over to the panel. (The same words are offered once: taken out, they stay out.)
  const quote = (detail) => document.dispatchEvent(new win.CustomEvent('noureon:page-quote', { detail }));
  link.onQuote((marked) => { quote(marked); ctx.focus(); });
  let offered = '';
  win.addEventListener('focus', async () => {
    if (link.held || running()) return;
    const marked = await link.ask('selection');
    if (!marked || marked.text === offered) return;
    offered = marked.text;
    quote(marked.text ? { ...marked, found: true } : null);
  });
  link.onSent(() => { follower.sent(); link.next.more = []; link.next.without = false; refresh(); });
  addListSources(ctx);
  // Esc stops what is going on (a page or a list that is open takes it first).
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || pages.open || !running() || document.querySelector('.cli-menu:not([hidden])')) return;
    event.preventDefault();
    app.stopReply();
  });
  draw();
  // (Nothing of the chats is seen before it is known whether the person has to sign in.)
  await Promise.race([link.answered, new Promise((resolve) => { win.setTimeout(resolve, 4000); })]);
  link.drawn();
  if (document.querySelector('#app-container.visible')) ctx.focus();
  return ctx;
}
