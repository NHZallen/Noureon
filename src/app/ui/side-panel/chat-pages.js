// The pages of the side panel about chats: all of them, the one that is open, and the model it is answered by.
import { addressOfChat } from '../../runtime/side-panel/side-panel-part.js';
import { messageCountOf } from '../../runtime/kernel/conversation-stub.js';
import { rememberedEffort, chooseEffort } from '../../runtime/shell/reasoning-memory.js';
import { levelsOf, modelGroups, modelProviderOf } from '../../runtime/schedule/task-choice.js';
import { card, field, iconButton, label, make, row, tick, glyph } from './panel-parts.js';

const DAY = 86_400_000;
const timeOf = (chat) => Date.parse(chat.lastUpdatedAt || chat.updatedAt || chat.createdAt || '') || 0;
const dayOf = (time) => new Date(time).setHours(0, 0, 0, 0);

/** The chats as the list has them: [{ key, chats }], the pinned ones first, then by how long ago. */
export function groupChats(chats, now = Date.now()) {
  const today = dayOf(now);
  const keyOf = (chat) => {
    if (chat.pinned) return 'pinned';
    const ago = Math.round((today - dayOf(timeOf(chat))) / DAY);
    return ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : ago <= 7 ? 'week' : ago <= 30 ? 'month' : 'older';
  };
  const groups = new Map(['pinned', 'today', 'yesterday', 'week', 'month', 'older'].map((key) => [key, []]));
  for (const chat of [...chats].sort((a, b) => timeOf(b) - timeOf(a))) groups.get(keyOf(chat)).push(chat);
  return [...groups].filter(([, list]) => list.length).map(([key, list]) => ({ key, chats: list }));
}
export const listedChats = (chats) => chats.filter((chat) => !chat.archived && !chat.deletedAt && !chat.sharedView && chat.retentionMode !== 'ephemeral' && messageCountOf(chat) > 0);

export function createChatPages(ctx) {
  const { document, text, app, language } = ctx;
  const when = (time) => {
    const ago = (dayOf(Date.now()) - dayOf(time)) / DAY;
    return new Intl.DateTimeFormat(language(), ago < 1 ? { hour: '2-digit', minute: '2-digit', hour12: false } : ago < 7 ? { weekday: 'short' } : { month: 'numeric', day: 'numeric' }).format(time);
  };

  function history({ body, foot, pages }) {
    const list = make(document, 'div');
    const draw = (query) => {
      const words = query.toLowerCase();
      const found = listedChats(app.getConversations()).filter((chat) => String(chat.title || '').toLowerCase().includes(words));
      list.replaceChildren(...groupChats(found).flatMap(({ key, chats }) => [label(document, text(key)), ...chats.map((chat) => row(document, {
        title: chat.title || text('newChat'), className: chat.id === app.getCurrentConversationId() ? 'is-at' : '', end: [make(document, 'span', 'pn-time', when(timeOf(chat)))],
        onPress: () => { pages.close(); void app.loadChat(chat.id); }
      }))]));
      if (!found.length) list.append(make(document, 'div', 'pn-none', text(query ? 'noMatch' : 'noChats')));
    };
    const search = field(document, { placeholder: text('searchChats'), onInput: draw });
    search.input.dataset.first = '';
    draw('');
    body.append(search.box, list);
    foot.append(row(document, { lead: 'sliders', title: text('settings'), end: [glyph(document, 'right')], onPress: () => pages.show('prefs', { over: true }) }));
    return { title: text('history'), right: iconButton(document, 'pen', text('newChat'), () => { pages.close(); ctx.newChat(); }) };
  }

  function chat({ body, pages }) {
    const open = app.getActiveConversation();
    const time = timeOf(open);
    const day = dayOf(time) === dayOf(Date.now()) ? text('today') : new Intl.DateTimeFormat(language(), { month: 'long', day: 'numeric' }).format(time);
    const head = make(document, 'div', 'pn-about');
    head.append(
      make(document, 'div', '', open.title || text('newChat')),
      make(document, 'small', '', [`${day} ${new Intl.DateTimeFormat(language(), { hour: '2-digit', minute: '2-digit', hour12: false }).format(time)}`, app.normalizeConversationModel(open)?.name].filter(Boolean).join(' · '))
    );
    const does = (act) => () => { pages.close(); act(); };
    body.append(head, card(document, [
      row(document, { lead: 'ext', title: text('openOnSite'), onPress: does(() => ctx.win.open(addressOfChat(open.id, ctx.win.location.origin), '_blank')) }),
      row(document, { lead: 'pen', title: text('rename'), onPress: does(() => app.showRenameModal(open.id, 'conversation')) }),
      row(document, { lead: 'pin', title: text(open.pinned ? 'unpin' : 'pin'), onPress: async () => { await app.togglePinChat(open.id); pages.again(); } }),
      row(document, { lead: 'share', title: text('share'), onPress: does(() => ctx.win.dispatchEvent(new ctx.win.CustomEvent('astra:share-conversation', { detail: { id: open.id } }))) })
    ]), card(document, [row(document, { lead: 'trash', title: text('deleteChat'), danger: true, onPress: does(() => { void app.deleteChat(open.id); }) })]));
    return { title: text('thisChat') };
  }

  function model({ body, foot, pages }) {
    const open = app.getActiveConversation();
    const config = app.configAccess.getConfig();
    const current = app.normalizeConversationModel(open)?.id || '';
    const groups = modelGroups({ config, hasKey: (provider) => Boolean(app.getApiKeyForProvider(provider)), current, recentLabel: text('recent'), betaLabel: text('beta') });
    const list = make(document, 'div');
    const draw = (query) => {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const fits = (entry) => words.every((word) => entry.find.join(' ').toLowerCase().includes(word));
      const shown = groups.map((group) => ({ ...group, models: group.models.filter(fits) })).filter((group) => group.models.length && !(words.length && group.label === text('recent')));
      list.replaceChildren(...shown.flatMap((group) => [label(document, group.label), ...group.models.map((entry) => row(document, {
        title: entry.name, note: modelProviderOf(entry.id), on: entry.id === current, end: [tick(document)], onPress: () => { pages.close(); void app.chooseModel(entry.id).then(ctx.refresh); }
      }))]));
      if (!shown.length) list.append(make(document, 'div', 'pn-none', text('noMatch')));
    };
    const search = field(document, { placeholder: text('searchModels'), onInput: draw });
    search.input.dataset.first = '';
    draw('');
    body.append(search.box, list);
    const levels = levelsOf(current, language());
    if (levels.length) {
      const chosen = open.reasoningEffort || rememberedEffort(open, current) || levels.find((level) => level.usual)?.value;
      const bar = make(document, 'div', 'pn-seg');
      bar.setAttribute('role', 'radiogroup');
      bar.setAttribute('aria-label', text('depth'));
      for (const level of levels) {
        const button = make(document, 'button', level.value === chosen ? 'is-on' : '', level.label);
        button.type = 'button';
        button.setAttribute('role', 'radio');
        button.setAttribute('aria-checked', String(level.value === chosen));
        button.addEventListener('click', () => {
          chooseEffort(open, current, level.value);
          bar.querySelectorAll('button').forEach((one) => { one.classList.toggle('is-on', one === button); one.setAttribute('aria-checked', String(one === button)); });
          void app.saveAppData();
        });
        bar.append(button);
      }
      foot.append(label(document, text('depth')), bar);
    }
    return { title: text('chooseModel') };
  }
  return { history, chat, model };
}
