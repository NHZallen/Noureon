// What the message box does as the person types: the send button's state, its height, Enter to send, the unsent text kept with the
// conversation, the box kept above a phone's keyboard, and the button that sends or stops.

import { stopBrowserWork } from '../browser-agent/browser-running.js';
import { removeLastComposerIndicatorOnDelete } from './composer-indicator-keyboard.js';
import { replySteering } from './reply-steering.js';
import { watchComposerGrowth } from './composer-growth-watch.js';
import { whenCalm } from '../../ui/motion/calm.js';

export function bindComposerInput({
    window, document, elements: ALL_ELEMENTS, setSendConfirmed, updateInputState: resolveEventsUpdateInputState, adjustTextareaHeight,
    submitChatForm, getActiveConversation, getAbortController, scheduleTimeout,
    // What a message does while a reply is running (reply-steering.js): the settings, whether the reply can be steered, and drawing the line that says a message waits.
    getConfig = () => ({}), isSteerable = () => true, renderInputIndicators = () => {},
    // What voice input needs besides (ui/voice): { i18n, showNotification, confirm }. Without it there is no microphone.
    voice = null
}) {
    if (voice) {
        import('../../ui/voice/start-voice-input.js')
            .then(({ startVoiceInput }) => startVoiceInput({ window, document, elements: ALL_ELEMENTS, getConfig, getActiveConversation, ...voice }))
            .catch((error) => console.warn('Voice input did not start.', error));
    }
    replySteering.configure({
        getConfig, getAbortController, submitChatForm, isSteerable, getActiveConversation,
        onChange: () => { renderInputIndicators(); resolveEventsUpdateInputState(); },
        // Messages put into the reply that it never took come back to the box (in front of what is there).
        fillDraft: (text) => {
            const current = ALL_ELEMENTS.messageInput.value;
            ALL_ELEMENTS.messageInput.value = current.trim() ? `${text}\n\n${current}` : text;
            const conv = getActiveConversation();
            if (conv) conv.unsentMessage = ALL_ELEMENTS.messageInput.value;
            adjustTextareaHeight();
            resolveEventsUpdateInputState();
        }
    });
    ALL_ELEMENTS.messageInput.addEventListener('input', () => {
        setSendConfirmed(false);
        resolveEventsUpdateInputState();
    });
    ALL_ELEMENTS.messageInput.addEventListener('input', adjustTextareaHeight);
    ALL_ELEMENTS.messageInput.addEventListener('composerplaceholderchange', adjustTextareaHeight);
    watchComposerGrowth({ textarea: ALL_ELEMENTS.messageInput, adjust: adjustTextareaHeight });
    ALL_ELEMENTS.expandInputButton?.addEventListener('click', () => {
        const wrapper = ALL_ELEMENTS.messageInput.closest('.input-wrapper');
        if (!wrapper) return;
        wrapper.classList.toggle('is-composer-expanded');
        adjustTextareaHeight();
        ALL_ELEMENTS.messageInput.focus();
    });
    ALL_ELEMENTS.messageInput.addEventListener('keydown', (e) => {
        const removedIndicator = removeLastComposerIndicatorOnDelete({
            event: e,
            messageInput: ALL_ELEMENTS.messageInput,
            inputIndicatorContainer: ALL_ELEMENTS.inputIndicatorContainer
        });
        if (removedIndicator) return;
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            if (getAbortController()) replySteering.press();
            else if (!ALL_ELEMENTS.submitButton.disabled && !ALL_ELEMENTS.submitButton.hasAttribute('data-stops-browser')) {
                submitChatForm();
            }
        }
    });
    const handleInputFocus = () => {
        // (Where the browser tells what is seen, runtime/features/viewport-lock.js keeps the box above the keyboard.)
        if (window.visualViewport) return;
        scheduleTimeout(() => {
            document.getElementById('input-bar-container')?.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }, 300);
    };

    ALL_ELEMENTS.messageInput.addEventListener('focus', handleInputFocus);
    // (Once the keyboard is up and the hand rests: loaded in the press itself, it held the first opening of the box up.)
    ALL_ELEMENTS.messageInput.addEventListener('focus', () => whenCalm(() => { import('../reply/begin-early.js').then(({ warmReply }) => warmReply()).catch(() => {}); }, { quietMs: 900, typing: true }), { once: true });

    ALL_ELEMENTS.messageInput.addEventListener('input', () => {
        const conv = getActiveConversation();
        if (conv) {
            conv.unsentMessage = ALL_ELEMENTS.messageInput.value;
        }
    });
    ALL_ELEMENTS.submitButton.addEventListener('click', (e) => {
        e.preventDefault();
        if (getAbortController()) {
            // With something in the box the press goes to what the person chose (steer, queue, send now); with nothing it stops the reply.
            if (replySteering.press()) return;
            replySteering.cancelQueue();
            try { getAbortController().abort(); } catch {}
            // The button is the send button again at once; what is written now goes when the stopped reply is written down.
            resolveEventsUpdateInputState();
        } else if (ALL_ELEMENTS.submitButton.hasAttribute('data-stops-browser')) {
            stopBrowserWork(ALL_ELEMENTS.submitButton.getAttribute('data-stops-browser'));
        } else if (!ALL_ELEMENTS.submitButton.disabled) {
            submitChatForm();
        }
    });
    // The work of the browser agent began or ended: the button says what it does now.
    document.addEventListener?.('noureon:browser-running', () => resolveEventsUpdateInputState());
}
