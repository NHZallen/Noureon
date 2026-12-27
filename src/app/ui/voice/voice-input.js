// Voice input in the message box, after ChatGPT's phone app (Allen's recording of 2026-12-25): a microphone beside the send button (alone while nothing is written). Pressed, the box
// becomes one row: ✕, the sound as it goes, ■ (stop and write it into the box) and ↑ (stop, write and send). While it is written down the row says so. The words go where the caret is,
// else after what is there; nothing is sent unless ↑ was pressed. The recording is not kept. The words are taken by the way chosen for speech to text (transcription/page-transcription.js).
// On a phone the line of the box may be held instead (voice-hold.js): the row then says what letting go will do.

import { hasSound } from './voice-audio.js';
import { wordsOfSamples } from './voice-text.js';
import { createWave } from './voice-wave.js';
import { installVoiceHold } from './voice-hold.js';

const MOVE_MS = 300;
/** A microphone that is not there so long after is being asked for. */
const WAITING_MS = 700;
const MOVE_CURVE = 'cubic-bezier(0.25, 0.6, 0.25, 1)';
const svg = (body, width = 2) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICONS = Object.freeze({
  mic: svg('<rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3.5"/>'),
  cancel: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  stop: svg('<rect x="6.5" y="6.5" width="11" height="11" rx="2.5" fill="currentColor" stroke="none"/>'),
  send: svg('<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>', 2.6),
  wait: '<span class="voice-spinner" aria-hidden="true"></span>'
});

/**
 * Puts the microphone beside the send button. `capture` is mic-capture.js, `insert(words)` puts them into the box, `send()` presses send, `text(key, values)` gives the words of the screen,
 * `confirm(message, title)` asks, `notify(message, type)` tells. Returns { cancel, finish } (for tests), or null when this browser cannot record.
 */
export function mountVoiceInput({ window, document, messageInput, submitButton, capture, getTranscription, getUiLanguage, conversationId = () => null, text, insert, send, notify, confirm, save = () => {}, inTraditional = async (words) => words }) {
  const wrapper = submitButton?.closest?.('.input-wrapper');
  if (!wrapper || !messageInput || !capture?.canRecord(window)) return null;

  // (The press keeps the focus, and with it a phone's keyboard, where it is.)
  const button = (name, label, icon) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = name;
    element.title = text(label);
    element.setAttribute('aria-label', text(label));
    element.dataset.langKeyTitle = label;
    element.dataset.langKeyAria = label;
    element.innerHTML = icon;
    element.addEventListener('mousedown', (event) => event.preventDefault());
    return element;
  };

  const mic = button('voice-mic', 'voiceInput', ICONS.mic);
  submitButton.before(mic);
  wrapper.dataset.mic = 'on';

  // Whether the microphone has been had on this page: until then the phone asks for it first (an iPhone once each time the page is loaded).
  let micReady = false;
  window.navigator.permissions?.query?.({ name: 'microphone' }).then((status) => { if (status.state === 'granted') micReady = true; }, () => {});

  let session = null;
  let bar = null;
  let wave = null;
  let moving = null;

  // The box goes from one shape to the other with its foot where it is, as in the recording of ChatGPT (voice-input.css fades what comes and goes).
  const height = () => wrapper.getBoundingClientRect?.().height || 0;
  const morph = (from, way) => {
    moving?.cancel();
    moving = null;
    delete wrapper.dataset.voiceMoving;
    if (!from || !wrapper.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    // (The mark goes on first: while the box moves no smallest height holds it, so the height asked for is the one seen.)
    wrapper.dataset.voiceMoving = way;
    const to = height();
    const animation = wrapper.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: MOVE_MS, easing: MOVE_CURVE });
    moving = animation;
    const done = () => {
      if (moving !== animation) return;
      moving = null;
      delete wrapper.dataset.voiceMoving;
    };
    animation.finished.then(done, done);
  };

  /** `then()` runs when the box is back and before it is measured: what is put into it is part of its new shape. */
  const hideBar = (then = () => {}) => {
    if (!bar) {
      then();
      return;
    }
    const from = height();
    wave?.stop();
    wave = null;
    bar.remove();
    bar = null;
    delete wrapper.dataset.voice;
    then();
    morph(from, 'close');
  };
  const end = (then) => {
    session = null;
    hideBar(then);
  };
  const cancel = () => {
    const mine = session;
    if (!mine) return;
    mine.abort.abort();
    if (mine.capture) mine.capture.cancel();
    else mine.context.close?.()?.catch?.(() => {});
    end();
  };

  const showBar = (held) => {
    const from = height();
    bar = document.createElement('div');
    // (With nothing written there was no send button where the one of the row comes: it fades in with the rest.)
    bar.className = submitButton.hasAttribute('data-idle') ? 'voice-bar is-from-idle' : 'voice-bar';
    if (held) bar.classList.add('is-hold');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', text('voiceInput'));
    const sound = document.createElement('div');
    sound.className = 'voice-wave';
    const canvas = document.createElement('canvas');
    const status = document.createElement('span');
    status.className = 'voice-status glint-words';
    status.setAttribute('aria-live', 'polite');
    sound.append(canvas, status);
    const hint = document.createElement('span');
    hint.className = 'voice-hint';
    const cancelButton = button('voice-cancel', 'voiceCancel', ICONS.cancel);
    const stopButton = button('voice-stop', 'voiceStop', ICONS.stop);
    const sendButton = button('voice-send', 'voiceSend', ICONS.send);
    cancelButton.addEventListener('click', cancel);
    stopButton.addEventListener('click', () => finish(false));
    sendButton.addEventListener('click', () => finish(true));
    bar.append(cancelButton, hint, sound, stopButton, sendButton);
    wrapper.append(bar);
    wrapper.dataset.voice = 'recording';
    morph(from, 'open');
    wave = createWave(canvas, window);
    wave.start();
  };

  const showWriting = () => {
    if (!bar) return;
    wave?.stop();
    wrapper.dataset.voice = 'transcribing';
    bar.classList.add('is-released');
    bar.querySelector('.voice-status').textContent = text('voiceTranscribing');
    const stopButton = bar.querySelector('.voice-stop');
    stopButton.innerHTML = ICONS.wait;
    stopButton.disabled = true;
  };

  const start = async ({ held = false } = {}) => {
    if (session) return;
    const transcription = getTranscription();
    const way = transcription?.dictation?.();
    if (!way) {
      notify(text('voiceUnavailable'), 'warning');
      return;
    }
    const mine = { state: 'asking', abort: new window.AbortController(), context: capture.createContext(window), capture: null, sendAfter: false, stopAsked: false, conversation: conversationId() };
    session = mine;
    if (!transcription.dictationAgreed()) {
      const agreed = await confirm(text(way.provider === 'browser' ? 'voiceConsentBrowser' : 'voiceConsentApi', { provider: way.label, model: way.model }), text('voiceConsentTitle'));
      if (session !== mine) return;
      if (!agreed) {
        cancel();
        return;
      }
      await transcription.agreeDictation();
      save();
      if (session !== mine) return;
    }
    mine.state = 'starting';
    showBar(held);
    // (A phone asks before it lets the microphone be heard, once each time the page is loaded: the row says what it waits for.)
    const asked = window.setTimeout(() => {
      if (session !== mine || mine.state !== 'starting' || !bar) return;
      bar.classList.add('is-waiting');
      bar.querySelector('.voice-status').textContent = text('voiceAllowMic');
    }, WAITING_MS);
    try {
      const recording = await capture.startCapture({ window, context: mine.context, onLevel: (level) => wave?.push(level), onEnded: () => { void finish(false); } });
      micReady = true;
      if (session !== mine) {
        recording.cancel();
        // (The hold that asked was let go to answer the question: the next one records at once.)
        if (mine.letGo && !session) notify(text('voiceMicReady'), 'success');
        return;
      }
      mine.capture = recording;
      mine.state = 'recording';
      sayHint();
      window.clearTimeout(asked);
      if (bar?.classList.contains('is-waiting')) {
        bar.classList.remove('is-waiting');
        bar.querySelector('.voice-status').textContent = '';
      }
      if (mine.stopAsked) await finish(mine.sendAfter);
    } catch (error) {
      if (session !== mine) {
        if (mine.letGo && ['NotAllowedError', 'SecurityError'].includes(error?.name)) notify(text('voiceNoMic'), 'warning');
        return;
      }
      cancel();
      console.warn('The microphone did not start.', error);
      notify(text(['NotAllowedError', 'SecurityError'].includes(error?.name) ? 'voiceNoMic' : 'voiceNoDevice'), 'warning');
    }
  };

  async function finish(thenSend) {
    const mine = session;
    if (!mine) return;
    mine.sendAfter ||= Boolean(thenSend);
    if (mine.state === 'starting') mine.stopAsked = true;
    if (mine.state !== 'recording') return;
    mine.state = 'transcribing';
    const samples = mine.capture.stop();
    showWriting();
    if (!hasSound(samples)) {
      end();
      notify(text('voiceNothing'), 'warning');
      return;
    }
    const transcription = getTranscription();
    const way = transcription.dictation();
    // (Whisper in this browser is fetched the first time: the row says how far it is.)
    const unsubscribe = transcription.subscribe((state) => {
      if (session !== mine || state.status !== 'loading-model' || !bar) return;
      // (Once all of it is here the model is made ready and the words are written: the row says it is transcribing again.)
      bar.querySelector('.voice-status').textContent = state.done < 100 ? text('voiceLoadingModel', { percent: state.done }) : text('voiceTranscribing');
    });
    try {
      const heard = await wordsOfSamples({ samples, transcriber: way.transcriber, language: way.language, signal: mine.abort.signal });
      if (session !== mine) return;
      const words = heard.text && getUiLanguage() === 'zh-TW' ? await inTraditional(heard.text) : heard.text;
      if (session !== mine) return;
      if (!words) {
        end();
        notify(text('voiceNothing'), 'warning');
        return;
      }
      end(() => {
        insert(words);
        if (heard.partial) notify(text('voicePartial'), 'warning');
        else if (mine.sendAfter && conversationId() === mine.conversation) send();
      });
    } catch (error) {
      if (session !== mine) return;
      end();
      console.warn('The recording could not be turned into text.', error?.message || error);
      // (A refused key is said as such, with whose it is; anything else as the provider said it.)
      const refused = [401, 403].includes(error?.status) || /api key not valid|api_key_invalid/i.test(String(error?.message || ''));
      notify(text(refused ? 'voiceBadKey' : 'voiceFailed', { provider: way.label, detail: String(error?.message || '').slice(0, 160) }), 'error');
    } finally {
      unsubscribe();
      way.done();
    }
  }

  mic.addEventListener('click', () => { void start(); });

  /** What the row under a finger says: what letting go does, once the microphone is there. */
  const sayHint = () => {
    if (!bar?.classList.contains('is-hold') || !session) return;
    bar.querySelector('.voice-hint').textContent = text(session.state !== 'recording' ? 'voiceHoldWait' : bar.dataset.aim === 'send' ? 'voiceHoldSend' : 'voiceHoldStop');
  };

  // The line of the box is held: it records at once. Before the person has agreed to where the sound goes, it is the microphone's press instead (a question under a finger cannot be answered).
  const hold = () => {
    if (session) return null;
    const transcription = getTranscription();
    const agreed = Boolean(transcription?.dictation?.()) && transcription.dictationAgreed();
    void start({ held: agreed });
    const mine = session;
    // (Asked, or told that it cannot: the finger that is still down does nothing more, and its lifting does not type in the box either.)
    if (!agreed || !mine) return { aim() {}, release() {}, lost() {} };
    let side = 'stop';
    const letGo = (thenSend) => {
      if (session !== mine) return;
      // Let go before the microphone was there: nothing has been heard. Where the phone is asking for it, the box comes back and the next hold records (no row with buttons is left behind).
      if (mine.state === 'starting') {
        if (micReady) {
          cancel();
          notify(text('voiceNothing'), 'warning');
          return;
        }
        mine.letGo = true;
        end();
        return;
      }
      bar?.classList.add('is-released');
      void finish(thenSend);
    };
    return {
      aim: (to) => {
        side = to;
        if (session !== mine || !bar || bar.dataset.aim === to) return;
        bar.dataset.aim = to;
        sayHint();
      },
      release: () => letGo(side === 'send'),
      lost: () => letGo(false)
    };
  };
  installVoiceHold({
    window, wrapper, hold,
    isLine: () => !session && !mic.hidden && window.getComputedStyle(wrapper).getPropertyValue('--box-line').trim() === '1'
  });

  // No microphone where nothing can be written (no key, an archived chat).
  const follow = () => {
    const shut = messageInput.getAttribute('aria-disabled') === 'true' || messageInput.disabled === true;
    mic.hidden = shut;
    if (shut) cancel();
  };
  new window.MutationObserver(follow).observe(messageInput, { attributes: true, attributeFilter: ['aria-disabled', 'disabled'] });
  follow();
  // Beside the send button, or in its place when there is nothing to send (voice-input.css).
  const place = () => mic.classList.toggle('is-alone', submitButton.hasAttribute('data-idle'));
  new window.MutationObserver(place).observe(submitButton, { attributes: true, attributeFilter: ['data-idle'] });
  place();

  // While the row is shown the box is out of sight: Escape takes the recording away, Enter sends it, and nothing is typed into the box.
  // (Only while the row is on the screen: in the settings or another page, Enter and Escape are not ours.)
  const listening = () => session && session.state !== 'asking' && bar?.getClientRects().length > 0;
  window.addEventListener('keydown', (event) => {
    if (!listening()) return;
    if (event.key === 'Escape') cancel();
    else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.target?.closest?.('.voice-bar')) void finish(true);
    else {
      if (event.target === messageInput && !event.metaKey && !event.ctrlKey && !event.altKey && event.key !== 'Tab') event.preventDefault();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }, true);
  messageInput.addEventListener('beforeinput', (event) => { if (listening()) event.preventDefault(); });

  return { cancel, finish };
}
