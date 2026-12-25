// Voice input of the message box (voice-input.js), wired to the page. Loaded once the box is bound (features/composer-input-bindings.js).

import './voice-input.css';
import { mountVoiceInput } from './voice-input.js';
import * as capture from './mic-capture.js';
import { inTaiwanCharacters, spacedAfter } from './voice-text.js';
import { insertComposerText } from '../../runtime/features/composer-rich-editor.js';
import { getPageTranscription } from '../../runtime/memory-store/memory-ref.js';
import { getService, SERVICES } from '../../runtime/services.js';

/** deps: the window, the document, the elements of the page, the settings, the chat shown, the tables of the texts, how to tell and how to ask. */
export function startVoiceInput({ window, document, elements, getConfig, getActiveConversation, i18n, showNotification, confirm }) {
  const language = () => getConfig()?.uiLanguage || 'zh-TW';
  const text = (key, values = {}) => Object.entries(values).reduce((words, [name, value]) => words.replaceAll(`{${name}}`, String(value)), String((i18n[language()] || i18n['zh-TW'] || {})[key] ?? ''));
  return mountVoiceInput({
    window,
    document,
    messageInput: elements.messageInput,
    submitButton: elements.submitButton,
    capture,
    getTranscription: getPageTranscription,
    getUiLanguage: language,
    conversationId: () => getActiveConversation()?.id ?? null,
    text,
    insert: (words) => insertComposerText(elements.messageInput, document, (before) => spacedAfter(before, words)),
    send: () => { if (!elements.submitButton.disabled) elements.submitButton.click(); },
    notify: showNotification,
    confirm,
    save: () => { void getService(SERVICES.settingsAccess)?.save?.(); },
    inTraditional: inTaiwanCharacters
  });
}
