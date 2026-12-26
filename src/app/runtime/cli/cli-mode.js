// The CLI tools (命令工具) and the connectors (連接器) as the composer sees them (docs/superpowers/specs/2026-10-04-cli-store-design.md): "@" in the message box opens a list
// (cli-mentions.js), choosing a tool or a connector there puts a chip in the box (the next message uses it), and the left menu has the entry that opens the store page. The store
// page itself (ui/cli/) is loaded when it is opened.

import { chipIconMarkup, extensionsIcon, watchToolIcons } from '../../ui/cli/cli-icons.js';
import { whenCalm } from '../../ui/motion/calm.js';
import { storeKindFromPath } from '../../ui/cli/store-path.js';
import { registerCliMode } from './cli-bridge.js';
import { cliIndicatorId, connectorIndicatorId, enabledCliTools } from './cli-state.js';
import { cliText } from './cli-texts.js';
import { rememberNetAnswer } from './net-state.js';

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
const ENTRY_ID = 'open-cli-store-btn';

// `isLocked` is true in a temporary chat, which has no CLI tools and no connectors: no chips, and what was chosen before is let go.
export function createCliMode({ document, messageInput, isLocked = () => false, refreshMenu = () => {}, getConfig, saveConfig = async () => {}, getUiLanguage, refresh, showNotification = () => {}, getAccountReady = () => true, getAccountKnown = () => true, skillStore = null, logger = console }) {
  const win = document.defaultView;
  const language = () => getUiLanguage();
  const t = (key, values) => cliText(language(), key, values);
  // What was chosen with "@" for the next message: [{ kind: 'cli' | 'connector', id, name }].
  let selected = [];
  let storeApi = null;

  // ----- the Extensions page (loaded when it is first opened); `kind` is the part to show, skills when none is said
  const openStore = async (kind) => {
    mentions?.forget();
    try {
      // The styles are a separate file: if they fail to load the page still opens (plain), and the reason is logged.
      const [{ openCliStore }] = await Promise.all([import('../../ui/cli/cli-store.js'), import('../../ui/cli/cli-store.css').catch((error) => { logger?.warn?.('Loading the CLI store styles failed.', error); })]);
      storeApi = openCliStore({ document, kind, getConfig, saveConfig, getLanguage: language, showNotification, getAccountReady, getAccountKnown, skillStore, onChange: () => { refresh(); } });
    } catch (error) {
      logger?.warn?.('Opening the CLI store failed.', error);
    }
    return storeApi;
  };

  // ----- the entry of the left menu
  const ensureEntry = () => {
    const list = document.querySelector('#sidebar .overflow-y-auto');
    if (!list) return null;
    let entry = document.getElementById(ENTRY_ID);
    if (!entry) {
      entry = document.createElement('button');
      entry.id = ENTRY_ID;
      entry.type = 'button';
      entry.className = 'sidebar-item cli-sidebar-entry w-full text-left rounded-lg flex items-center';
      entry.innerHTML = `${extensionsIcon(18, 'cli-sidebar-icon')}<span class="cli-sidebar-label"></span>`;
      entry.addEventListener('click', () => {
        // On a phone the menu is a drawer over the chat: it goes away as the page comes.
        const overlay = document.getElementById('sidebar-overlay');
        if (overlay?.classList.contains('visible')) overlay.click();
        void openStore();
      });
      list.insertBefore(entry, list.firstChild);
    }
    const label = t('entry');
    const text = entry.querySelector('.cli-sidebar-label');
    if (text && text.textContent !== label) text.textContent = label;
    entry.title = label;
    return entry;
  };

  // ----- the chips of the chosen tools and connectors
  const selection = () => (isLocked() ? [] : selected).map(({ kind, id, name }) => ({ id, kind, indicatorId: kind === 'connector' ? connectorIndicatorId(id) : cliIndicatorId(id), label: name }));
  const pick = ({ kind, id, name }) => {
    if (!selected.some((entry) => entry.kind === kind && entry.id === id)) selected = [...selected, { kind, id, name }];
    refresh();
  };
  const remove = (chip) => {
    selected = selected.filter((entry) => entry.kind !== chip.kind || entry.id !== chip.id);
    refresh();
  };
  const indicators = (map, closeButton) => {
    for (const chip of selection()) {
      const { id, kind, indicatorId, label } = chip;
      const closeId = `close-${kind}-btn-input-${id}`;
      map.set(indicatorId, {
        id: indicatorId,
        html: `<span class="input-indicator-content flex items-center gap-2"><span class="input-indicator-leading">${chipIconMarkup(indicatorId, 18, 'input-indicator-mode-icon')}</span><span>${escapeHTML(label)}</span></span>${closeButton(closeId, escapeHTML(t('chipClose', { name: label })))}`,
        eventListener: (element) => element.querySelector(`#${closeId}`)?.addEventListener('click', () => remove(chip))
      });
    }
  };
  const clear = () => {
    if (!selected.length) return;
    selected = [];
    refresh();
  };

  // ----- the "@" list (cli-mentions.js): loaded once the box is typed in, or with the first "@"
  let mentions = null;
  let loading = null;
  const loadMentions = () => (loading ||= import('./cli-mentions.js').then(({ createCliMentions }) => {
    mentions = createCliMentions({ document, messageInput, isLocked, getConfig, getAccountReady, t, pick, openStore, refreshMenu });
    return mentions;
  }).catch((error) => {
    loading = null;
    logger?.warn?.('Loading the "@" list failed.', error);
    return null;
  }));
  messageInput.addEventListener('input', () => {
    if (!mentions && (messageInput.textContent || '').includes('@')) void loadMentions().then((list) => list?.evaluate());
  });
  messageInput.addEventListener('focus', () => whenCalm(() => { void loadMentions().then((list) => list?.warm()); }, { quietMs: 700, typing: true }), { once: true });

  // The logos in the chips and in the sent messages: the glyph takes the place of one that fails to load.
  watchToolIcons(document, 18);

  const sync = () => {
    ensureEntry();
    // A tool that was removed (on another device, or in the store) is not kept chosen.
    const known = new Set(enabledCliTools(getConfig()).map((tool) => tool.id));
    const next = isLocked() ? [] : selected.filter(({ kind, id }) => kind !== 'cli' || known.has(id));
    if (next.length !== selected.length) {
      selected = next;
      refresh();
    }
  };

  // The addresses noureon.com/skill and noureon.com/cli open the page (a refresh, a bookmark, a shared link).
  if (storeKindFromPath(win.location?.pathname)) void openStore();

  // What a person's answer to a question about a site leaves in the settings (a rule for "always" and for a refusal, the site in the list for "once").
  const rememberNet = async (host, decision) => {
    if (!rememberNetAnswer(getConfig(), host, decision)) return;
    try {
      await saveConfig();
    } catch (error) {
      logger?.warn?.('Saving the rule for a site failed.', error);
    }
  };

  const mode = { sync, indicators, selection, clear, openStore, closeMenu: () => mentions?.close(), ensureEntry, rememberNet, loadMentions };
  registerCliMode(mode);
  sync();
  return mode;
}
