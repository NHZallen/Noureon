// The Privacy tab of the settings: where replies are made (the server or this device), whether what runs on the server may reach the web, and the way to the
// privacy policy, which says what is sent where. Its texts are in server-reply-texts.js (five languages).
// The choice is saved as soon as it is made (it is not part of the Save button), like the account controls.

import { serverReplyText } from '../server-reply/server-reply-texts.js';
import { SERVICES, getService } from '../services.js';
import { hasCloudAccount } from '../features/user-ready.js';

const SECTION_ID = 'privacy-section';
const NAV_ID = 'privacy-section-nav';
const languageBound = new WeakSet();
const CHEVRON = '<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" /></svg>';

const el = (document, tag, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

export function renderPrivacySection({ document, section, config, language, hasAccount, onChange, onNetworkChange = () => {} }) {
  const t = (key) => serverReplyText(language, key);
  section.replaceChildren();
  const wrap = el(document, 'div', 'pz');
  const card = (title) => {
    const node = el(document, 'section', 'pz-card');
    node.appendChild(el(document, 'div', 'pz-head')).appendChild(el(document, 'h3', '', title));
    wrap.appendChild(node);
    return node;
  };

  const run = card(t('runTitle'));
  const current = config.replyRunLocation === 'local' ? 'local' : 'server';
  for (const [value, label, description] of [['server', t('runServer'), t('runServerDesc')], ['local', t('runLocal'), t('runLocalDesc')]]) {
    const row = el(document, 'label', 'pz-row pz-pick');
    row.htmlFor = `reply-run-location-${value}`;
    const input = el(document, 'input');
    input.type = 'radio';
    input.name = 'reply-run-location';
    input.id = `reply-run-location-${value}`;
    input.value = value;
    input.checked = current === value;
    input.addEventListener('change', () => { if (input.checked) onChange(value); });
    const text = el(document, 'span', 'pz-text');
    text.append(el(document, 'span', 'pz-label', label), el(document, 'span', 'pz-sub text-[var(--text-secondary)]', description));
    row.append(input, text);
    run.appendChild(row);
  }
  if (!hasAccount) run.appendChild(el(document, 'p', 'pz-note text-[var(--text-secondary)]', t('needAccount')));

  // What runs in the server's sandbox (Python and the command tools) may reach the web, or nothing at all.
  const network = card(t('netTitle'));
  const networkNow = config.sandboxNetwork === 'off' ? 'off' : 'on';
  for (const [value, label] of [['on', t('netOn')], ['off', t('netOff')]]) {
    const row = el(document, 'label', 'pz-row pz-pick');
    row.htmlFor = `sandbox-network-${value}`;
    const input = el(document, 'input');
    input.type = 'radio';
    input.name = 'sandbox-network';
    input.id = `sandbox-network-${value}`;
    input.value = value;
    input.checked = networkNow === value;
    input.addEventListener('change', () => { if (input.checked) onNetworkChange(value); });
    const text = el(document, 'span', 'pz-text');
    text.append(el(document, 'span', 'pz-label', label));
    row.append(input, text);
    network.appendChild(row);
  }

  // What is sent where, and how long it is kept, is told in full in the privacy policy.
  const more = el(document, 'section', 'pz-card');
  const link = el(document, 'a', 'pz-nav');
  link.href = '/privacy';
  link.target = '_blank';
  link.rel = 'noopener';
  link.innerHTML = CHEVRON;
  link.prepend(el(document, 'span', '', t('policy')));
  more.appendChild(link);
  wrap.appendChild(more);
  section.appendChild(wrap);
}

/** Adds the tab (and its section) once, and fills it in the language of the page. */
export function ensurePrivacySettingsSection({ document, elements, config, saveConfig = async () => {}, getSync = () => getService(SERVICES.cloudSync) }) {
  const nav = elements.settingsNav || document.getElementById('settings-nav');
  const dataNav = nav?.querySelector?.('[data-section="data-management"]');
  const dataSection = document.getElementById('data-management-section');
  if (!nav || !dataNav || !dataSection) return;

  if (!document.getElementById(NAV_ID)) {
    const item = el(document, 'li', 'settings-nav-item p-3 rounded-md');
    item.id = NAV_ID;
    item.dataset.section = 'privacy';
    item.dataset.langKey = 'privacy';
    item.textContent = serverReplyText(config.uiLanguage, 'navPrivacy');
    dataNav.after(item);
  }
  let section = document.getElementById(SECTION_ID);
  if (!section) {
    section = el(document, 'div', 'settings-section');
    section.id = SECTION_ID;
    dataSection.after(section);
  }

  const render = (language) => renderPrivacySection({
    document,
    section,
    config,
    language,
    hasAccount: hasCloudAccount() || getSync()?.getStatus?.()?.enabled === true,
    onChange: async (value) => {
      config.replyRunLocation = value;
      try {
        await saveConfig();
      } catch (error) {
        console.warn('Saving where replies run failed.', error);
      }
    },
    onNetworkChange: async (value) => {
      config.sandboxNetwork = value === 'off' ? 'off' : 'on';
      try {
        await saveConfig();
      } catch (error) {
        console.warn('Saving the network of the server sandbox failed.', error);
      }
    }
  });
  render(config.uiLanguage);
  // The language menu applies at once while the settings stay open.
  const languageSelect = elements.uiLanguageSelect;
  if (languageSelect?.addEventListener && !languageBound.has(languageSelect)) {
    languageBound.add(languageSelect);
    languageSelect.addEventListener('change', (event) => {
      render(event.target.value);
      const navItem = document.getElementById(NAV_ID);
      if (navItem) navItem.textContent = serverReplyText(event.target.value, 'navPrivacy');
    });
  }
}
