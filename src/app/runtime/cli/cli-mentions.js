// What "@" offers in the message box, in the order of the reference app (Allen's recording, 2026-12-26): the add-on functions (those that are on carry a tick), the connectors the person has logged in to,
// and the CLI tools they added. An add-on is turned on as from the "+" menu; a connector or a tool stands in the text as a chip and the next message uses it (cli-mode.js). In a temporary chat there are only the
// add-ons. Loaded once the box is typed in.

import { getConnector } from '../../../data/connector-catalog.js';
import { renderComposerToolIcon } from '../../composer-tool-icons.js';
import { connectorIconMarkup, terminalIcon, toolIconMarkup } from '../../ui/cli/cli-icons.js';
import { createMentionList } from '../../ui/composer/mention-list.js';
import { dropKeyboard, isTouched } from '../../ui/motion/phone-slide.js';
import { addOnsOf } from '../../ui/plus-sheet/add-ons.js';
import { listConnectors } from '../connector/connectors-client.js';
import { enabledCliTools } from './cli-state.js';

// "@" and what is typed after it, at the end of the text before the caret, at the start or after a space.
const SIGN = /(^|[\s\u200b])@([^\s@]{0,40})$/u;
/** The connectors are asked for again after so long. */
const FRESH_MS = 60_000;
const ICON = 22;

/** `t`: the words; `pick({ kind, id, name })`: a connector or a tool was chosen; `refreshMenu()`: brings the buttons of the "+" menu up to date. */
export function createCliMentions({ document, messageInput, isLocked, getConfig, getAccountReady, t, pick, openStore, refreshMenu = () => {}, readConnectors = listConnectors, now = () => Date.now() }) {
  const win = document.defaultView;
  let connectors = [];
  let readAt = -Infinity;
  let reading = false;

  const addOn = ({ button, icon, label, on }) => ({
    key: `add-on:${icon}`, icon: renderComposerToolIcon(icon, 'cli-menu-glyph'), name: label, kind: t('kindAddOn'), words: `${label} ${icon}`, on,
    // (The council opens the list of the models, which comes over the box: the keyboard goes first.)
    leaves: icon === 'modelCouncil',
    choose: () => {
      // (One that is on stays on, its button would turn it off. The council's button opens the list of its members.)
      if (on && icon !== 'modelCouncil') return;
      if (icon === 'modelCouncil' && isTouched(win)) dropKeyboard(win);
      button.click();
    }
  });
  const thing = (kind, { id, name }, icon) => ({ key: `${kind}:${id}`, icon, name, kind: t(kind === 'cli' ? 'menuLabel' : 'kindConnector'), words: `${name} ${id}`, choose: () => pick({ kind, id, name }) });

  const find = (query) => {
    const all = [
      ...addOnsOf(document).map(addOn),
      ...(isLocked() ? [] : [
        ...connectors.map((connector) => thing('connector', connector, connectorIconMarkup(connector.icon, ICON))),
        ...enabledCliTools(getConfig()).map((tool) => thing('cli', tool, toolIconMarkup(tool, ICON)))
      ])
    ];
    if (!all.length && isLocked()) return null;
    const needle = query.trim().toLowerCase();
    const rows = all.filter(({ words }) => words.toLowerCase().includes(needle));
    if (rows.length) return { rows };
    return { rows, none: all.length ? { text: t('menuNoMatch') } : { text: t('menuEmpty'), link: { icon: terminalIcon(16), text: t('menuOpenStore'), open: () => { void openStore('cli'); } } } };
  };

  const list = createMentionList({ document, messageInput, id: 'cli-mention-menu', sign: SIGN, mark: '@', header: () => t('menuHeader'), find: (query) => {
    if (!list.isOpen()) {
      refreshMenu();
      void warm();
    }
    return find(query);
  } });

  /** Asks the server which connectors the person has, so that they are there when "@" is typed; the list is drawn again when that changed something. */
  const warm = async () => {
    if (!getAccountReady()) {
      connectors = [];
      return;
    }
    if (reading || now() - readAt < FRESH_MS) return;
    reading = true;
    const result = await readConnectors();
    reading = false;
    readAt = now();
    if (!result.ok) return;
    const found = result.connectors.filter(({ status }) => status === 'connected').map(({ id }) => getConnector(id)).filter(Boolean);
    if (found.map(({ id }) => id).join() === connectors.map(({ id }) => id).join()) return;
    connectors = found;
    if (list.isOpen()) list.evaluate();
  };

  return { evaluate: list.evaluate, close: list.close, warm, /** The page of the connectors was opened: what was known may be old. */ forget: () => { readAt = -Infinity; } };
}
