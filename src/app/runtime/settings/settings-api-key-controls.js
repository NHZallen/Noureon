import {
  markApiKeyInputCleared,
  markApiKeyInputDirty,
  markApiKeyInputSaved,
  prepareApiKeyInput,
  readApiKeyInputIntent
} from '../security/api-key-input-intent.js';
import { maskApiKeyForDisplay } from '../security/sensitive-config-redaction.js';
import { getRuntimeTexts } from '../i18n/runtime-texts.js';

const REQUIRED_DEPENDENCIES = [
  'document',
  'elements',
  'getApiKeyForProvider',
  'mergeSensitiveApiKeys',
  'clearSensitiveApiKeys',
  'saveSensitiveConfig'
];

function assertRequiredDependencies(dependencies) {
  const missing = REQUIRED_DEPENDENCIES.filter((key) => dependencies[key] == null);
  if (missing.length > 0) {
    throw new Error(`createSettingsApiKeyControls missing dependencies: ${missing.join(', ')}`);
  }
}

export function createSettingsApiKeyControls(dependencies = {}) {
  assertRequiredDependencies(dependencies);

  const {
    document,
    elements,
    getApiKeyForProvider,
    setApiKeyForProvider,
    mergeSensitiveApiKeys,
    clearSensitiveApiKeys,
    saveSensitiveConfig,
    getUiLanguage = () => 'zh-TW'
  } = dependencies;
  const text = () => getRuntimeTexts(getUiLanguage());

  // The words of the buttons beside the keys are written when they are made: they are written again when the language changes.
  const relabelApiKeyButtons = () => {
    document.querySelectorAll?.('[data-api-key-clear-provider]').forEach((button) => { button.textContent = text().clear; });
    document.querySelectorAll?.('[data-api-key-visibility-provider]').forEach((button) => {
      const label = button.dataset.apiKeyVisible === 'true' ? text().hideApiKey : text().showApiKey;
      button.setAttribute('aria-label', label);
      button.title = label;
    });
    const clearAll = document.getElementById?.('clear-all-api-keys-btn');
    if (clearAll) clearAll.textContent = text().clearAllApiKeys;
  };
  document.defaultView?.addEventListener?.('astra:language-changed', relabelApiKeyButtons);

  const getApiKeyInputDescriptors = () => [
    { provider: 'gemini', input: elements.geminiApiKeyInput },
    { provider: 'openrouter', input: elements.openrouterApiKeyInputAll },
    { provider: 'nvidia', input: elements.nvidiaApiKeyInput },
    { provider: 'opencode-go', input: elements.opencodeGoApiKeyInput },
    { provider: 'tavily', input: elements.tavilyApiKeyInput },
    { provider: 'tinyfish', input: elements.tinyfishApiKeyInput }
  ].filter(({ input }) => input);

  const createApiKeyClearButton = (provider, input) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'api-key-clear-btn';
    button.textContent = text().clear;
    button.dataset.apiKeyClearProvider = provider;
    button.addEventListener('click', async (event) => {
      event.preventDefault();
      markApiKeyInputCleared(input);
      if (typeof setApiKeyForProvider === 'function') {
        setApiKeyForProvider(provider, '');
      } else {
        mergeSensitiveApiKeys({ [provider]: '' });
      }
      await saveSensitiveConfig();
      markApiKeyInputSaved(input);
    });
    return button;
  };

  const getStoredApiKeyForInput = (provider) => {
    return getApiKeyForProvider(provider) || '';
  };

  const getEyeIconSvg = (isVisible = false) => isVisible
    ? '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"></path><path d="M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"></path><line x1="2" x2="22" y1="2" y2="22"></line><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path></svg>'
    : '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';

  const setApiKeyVisibilityButtonState = (button, isVisible) => {
    button.dataset.apiKeyVisible = isVisible ? 'true' : 'false';
    button.setAttribute?.('aria-pressed', isVisible ? 'true' : 'false');
    button.innerHTML = getEyeIconSvg(isVisible);
  };

  const createApiKeyVisibilityButton = (provider, input) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'api-key-visibility-btn';
    button.dataset.apiKeyVisibilityProvider = provider;
    button.setAttribute('aria-label', text().showApiKey);
    button.title = text().showApiKey;
    setApiKeyVisibilityButtonState(button, false);
    button.addEventListener('click', (event) => {
      event.preventDefault();
      const isVisible = button.dataset.apiKeyVisible === 'true';
      const isDirty = input.dataset?.apiKeyDirty === 'true';
      if (isVisible) {
        if (!isDirty) {
          prepareApiKeyInput(input, {
            provider,
            rawValue: getStoredApiKeyForInput(provider)
          });
        }
        input.type = 'password';
        button.setAttribute('aria-label', text().showApiKey);
        button.title = text().showApiKey;
        setApiKeyVisibilityButtonState(button, false);
        return;
      }

      if (!isDirty) {
        const rawValue = getStoredApiKeyForInput(provider);
        if (rawValue) input.value = rawValue;
      }
      input.type = 'text';
      button.setAttribute('aria-label', text().hideApiKey);
      button.title = text().hideApiKey;
      setApiKeyVisibilityButtonState(button, true);
    });
    return button;
  };

  const resetApiKeyInputVisibility = (input) => {
    if (!input) return;
    input.type = 'password';
    const button = input.id ? document.getElementById(`${input.id}-visibility-btn`) : null;
    if (!button) return;
    button.setAttribute?.('aria-label', text().showApiKey);
    button.title = text().showApiKey;
    setApiKeyVisibilityButtonState(button, false);
  };

  const ensureApiKeyInputSecurityControls = () => {
    getApiKeyInputDescriptors().forEach(({ provider, input }) => {
      if (input.dataset.apiKeyIntentBound !== 'true') {
        input.dataset.apiKeyIntentBound = 'true';
        input.addEventListener('input', () => markApiKeyInputDirty(input));
      }

      const wrapper = input.closest?.('div');
      if (wrapper?.classList?.add) wrapper.classList.add('api-key-input-group');
      if (!input.id || !wrapper?.appendChild) return;
      if (!document.getElementById(`${input.id}-visibility-btn`)) {
        const visibilityButton = createApiKeyVisibilityButton(provider, input);
        visibilityButton.id = `${input.id}-visibility-btn`;
        wrapper.appendChild(visibilityButton);
      }
      if (!document.getElementById(`${input.id}-clear-btn`)) {
        const clearButton = createApiKeyClearButton(provider, input);
        clearButton.id = `${input.id}-clear-btn`;
        wrapper.appendChild(clearButton);
      }
    });

    // The button is in the page already (the Models tab); an older page without it gets one after the last key.
    let clearAllButton = document.getElementById('clear-all-api-keys-btn');
    if (!clearAllButton) {
      const lastKeyInput = elements.tavilyApiKeyInput || elements.openrouterApiKeyInputAll || elements.geminiApiKeyInput;
      const lastKeyWrapper = lastKeyInput?.closest?.('div');
      if (!lastKeyWrapper?.insertAdjacentElement && !lastKeyWrapper?.appendChild) return;
      clearAllButton = document.createElement('button');
      clearAllButton.type = 'button';
      clearAllButton.id = 'clear-all-api-keys-btn';
      clearAllButton.className = 'api-key-clear-all-btn';
      if (lastKeyWrapper.insertAdjacentElement) {
        lastKeyWrapper.insertAdjacentElement('afterend', clearAllButton);
      } else {
        lastKeyWrapper.appendChild(clearAllButton);
      }
    }
    clearAllButton.textContent = text().clearAllApiKeys;
    if (clearAllButton.dataset.clearAllBound === 'true') return;
    clearAllButton.dataset.clearAllBound = 'true';
    clearAllButton.addEventListener('click', async (event) => {
      event.preventDefault();
      getApiKeyInputDescriptors().forEach(({ input }) => markApiKeyInputCleared(input));
      await clearSensitiveApiKeys();
      await saveSensitiveConfig();
      getApiKeyInputDescriptors().forEach(({ input }) => markApiKeyInputSaved(input));
    });
  };

  const hasUnsavedApiKeyChange = (input, storedValue) => {
    const intent = readApiKeyInputIntent(input);
    if (intent.action === 'set') return intent.value !== storedValue;
    return intent.action === 'clear' && storedValue !== '';
  };

  const prepareApiKeyInputsForSettings = () => {
    ensureApiKeyInputSecurityControls();
    getApiKeyInputDescriptors().forEach(({ provider, input }) => {
      const rawValue = getApiKeyForProvider(provider);
      // The page is prepared again a few seconds after it loaded (open-settings-when-built.js): a key typed or cleared by then and not yet
      // stored is kept, not replaced by what is stored.
      if (hasUnsavedApiKeyChange(input, rawValue)) return;
      prepareApiKeyInput(input, { provider, rawValue });
      resetApiKeyInputVisibility(input);
    });
  };

  // Keys also arrive after the fields were filled (the cloud sync, "Sync now", the unlock of the sync vault): the fields then show what is held. One that is being
  // typed in keeps what is in it.
  const showArrivedApiKeys = () => {
    getApiKeyInputDescriptors().forEach(({ provider, input }) => {
      if (input.dataset?.apiKeyIntentBound !== 'true' || document.activeElement === input) return;
      const rawValue = getApiKeyForProvider(provider) || '';
      if (hasUnsavedApiKeyChange(input, rawValue) || input.value === rawValue || input.value === maskApiKeyForDisplay(rawValue)) return;
      prepareApiKeyInput(input, { provider, rawValue });
      resetApiKeyInputVisibility(input);
    });
  };
  // (After everything that hears of the arrival: the keys are held by then.)
  document.defaultView?.addEventListener?.('astra:cloud-sensitive-config', () => queueMicrotask(showArrivedApiKeys));

  const persistApiKeyInputIntents = async () => {
    const changes = {};
    const taken = [];
    for (const { provider, input } of getApiKeyInputDescriptors()) {
      const intent = readApiKeyInputIntent(input);
      const targetProvider = intent.provider || provider;
      if (!targetProvider || intent.action === 'unchanged') continue;
      changes[targetProvider] = intent.action === 'clear' ? '' : intent.value;
      taken.push([input, changes[targetProvider]]);
    }

    if (Object.keys(changes).length === 0) return;

    if (typeof setApiKeyForProvider === 'function') {
      Object.entries(changes).forEach(([provider, value]) => setApiKeyForProvider(provider, value));
    } else {
      mergeSensitiveApiKeys(changes);
    }
    await saveSensitiveConfig();
    taken.forEach(([input, value]) => markApiKeyInputSaved(input, value));
  };

  return {
    getApiKeyInputDescriptors,
    createApiKeyClearButton,
    createApiKeyVisibilityButton,
    ensureApiKeyInputSecurityControls,
    prepareApiKeyInputsForSettings,
    persistApiKeyInputIntents
  };
}
