// The mode of one chat of the side panel (how much the model may do before it asks: shared/browser/asking.js). The choice for new chats is a setting of the account (`browserMode`); a chat may have another one,
// which is remembered on this computer.
import { BROWSER_MODES, modeOf, siteOf, withSite } from '../../../shared/browser/asking.js';

const KEY = 'noureon-panel-modes';
const MOST = 60;
const read = (storage) => { try { const kept = JSON.parse(storage.getItem(KEY)); return kept && typeof kept === 'object' ? kept : {}; } catch { return {}; } };

/** The mode of a chat of the side panel, or the one of the account. */
export function modeOfChat(conversationId, config, storage = globalThis.localStorage) {
  const own = read(storage)[conversationId];
  return BROWSER_MODES.includes(own) ? own : modeOf(config?.browserMode);
}
export function setModeOfChat(conversationId, mode, storage = globalThis.localStorage) {
  const { [conversationId]: _old, ...others } = read(storage);
  const kept = [...Object.entries(others), [conversationId, modeOf(mode)]].slice(-MOST);
  try { storage.setItem(KEY, JSON.stringify(Object.fromEntries(kept))); } catch { /* a full storage: the mode of the account is used */ }
}

/** "Always on this site", pressed in a question of the browser (ui/sandbox/browser-panels.js): the site goes into the list of the settings. */
export function keepAllowedSites({ document, configAccess, saveConfig }) {
  document.addEventListener('noureon:browser-site-allowed', (event) => {
    const site = siteOf(event.detail?.site);
    if (!site) return;
    configAccess.mutateConfig(withSite(configAccess.getConfig(), 'browserAllow', site));
    void saveConfig();
  });
}
