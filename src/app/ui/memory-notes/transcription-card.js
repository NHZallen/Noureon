// The card of the settings for speech to text (docs/superpowers/specs/2026-11-02-chat-video-audio-design.md, §3), as rows like the other settings: a switch for the attached recordings
// (off until the person reads where the sound goes and agrees: to the speech model of a provider they have a key for, a piece of a minute at a time, or nowhere when Whisper runs in this
// browser), the way, the model of Gemini or the size of Whisper, and the language spoken (used by voice input too, so they are there with the switch off), and the models this
// browser keeps, which can be removed.
// Drawn with textContent only. The page gives `transcription` (runtime/transcription/page-transcription.js) and the helpers of the settings screen.

// The names of the languages are the ones the people who speak them use.
const LANGUAGE_NAMES = Object.freeze({ zh: '中文', en: 'English', ja: '日本語', ko: '한국어', fr: 'Français', ru: 'Русский', es: 'Español', de: 'Deutsch' });

// What each size takes to fetch (MB), said when the browser does not tell the length of the kept files.
const APPROXIMATE_MB = Object.freeze({ base: 80, small: 250 });

export function renderTranscriptionCard({ transcription, el, text, ask, showNotification, render }) {
  if (!transcription) return null;
  const card = el('section', 'pz-card mn-root');
  const head = el('div', 'pz-head');
  head.append(el('h3', '', text('mnSttTitle')));
  card.append(head);

  const row = (title, description) => {
    const node = el('div', 'pz-row');
    const copy = el('div', 'pz-text');
    copy.append(el('span', 'pz-label', title), el('p', 'pz-sub text-[var(--text-secondary)]', description));
    node.append(copy);
    card.append(node);
    return node;
  };
  const select = (title, description, name, options, chosen, onChange) => {
    const node = el('select', 'pz-select');
    node.setAttribute('data-stt', name);
    node.setAttribute('aria-label', title);
    for (const [value, label] of options) {
      const option = el('option', '', label);
      option.value = value;
      node.append(option);
    }
    node.value = chosen;
    node.addEventListener('change', async () => {
      await onChange(node.value);
      render();
    });
    row(title, description).append(node);
  };

  const ways = transcription.providers();
  const current = ways.find((way) => way.current) || ways[0];
  const enabled = transcription.isEnabled() && Boolean(current);

  const toggle = el('div', 'relative inline-block w-12 h-6 select-none transition duration-200 ease-in pz-toggle');
  const input = el('input', 'toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer');
  input.type = 'checkbox';
  input.id = 'speech-attachments-toggle';
  input.checked = enabled;
  input.setAttribute('aria-label', text('mnSttSwitch'));
  const knob = el('label', 'toggle-label block overflow-hidden h-6 rounded-full bg-gray-300 cursor-pointer');
  knob.setAttribute('for', input.id);
  toggle.append(input, knob);
  input.addEventListener('change', async () => {
    if (!input.checked) {
      await transcription.disable();
      showNotification(text('mnSttOffDone'), 'success');
      render();
      return;
    }
    const way = transcription.providers().find((item) => item.current) || transcription.providers()[0];
    const agreed = way && await ask({
      title: text('mnSttConsentTitle'),
      message: text(way.name === 'browser' ? 'mnSttConsentBrowser' : 'mnSttConsentApi', { provider: way.label, model: way.model }),
      confirmLabel: text('mnSttConsentOk')
    });
    if (agreed && !(await transcription.enable(way.name))) showNotification(text('mnSttNotReady'), 'error');
    render();
  });
  row(text('mnSttSwitch'), enabled ? text(current.name === 'browser' ? 'mnSttIsBrowser' : 'mnSttIs', { provider: current.label, model: current.model }) : text('mnSttDesc')).append(toggle);

  // The models this browser has kept, each with what it takes and a button that removes it; there even when another way is picked, to get the room back.
  const listModels = async () => {
    for (const { size, bytes } of await transcription.downloadedModels()) {
      const name = `Whisper ${size}`;
      const mb = Math.round(bytes / 1048576) || APPROXIMATE_MB[size];
      const line = row(text('mnSttModelRow', { model: name }), text('mnSttModelSize', { mb }));
      line.classList.add('mn-model');
      line.setAttribute('data-stt-model', size);
      const remove = el('button', 'mn-btn', text('mnSttModelDelete'));
      remove.type = 'button';
      remove.addEventListener('click', async () => {
        const agreed = await ask({ title: text('mnSttModelDeleteTitle'), message: text('mnSttModelDeleteBody', { model: name, mb }), confirmLabel: text('mnSttModelDelete') });
        if (!agreed) return;
        const done = await transcription.removeModel(size);
        showNotification(text(done ? 'mnSttModelDeleted' : 'mnSttModelDeleteFailed'), done ? 'success' : 'error');
        render();
      });
      line.append(remove);
    }
  };

  if (!current) {
    listModels();
    return card;
  }
  select(text('mnSttProviderTitle'), text('mnSttProviderDesc'), 'provider', ways.map((way) => [way.name, way.label]), current.name, (name) => transcription.setProvider(name));
  if (current.name === 'gemini') {
    select(text('mnSttGeminiTitle'), text('mnSttGeminiDesc'), 'model', [['gemini-transcribe-1', text('mnSttGeminiTranscribe')], ['gemini-helium', 'Gemini Helium']], transcription.geminiModel(), (model) => transcription.setGeminiModel(model));
  }
  if (current.name === 'browser') {
    select(text('mnSttSizeTitle'), text('mnSttSizeDesc'), 'size', [['small', text('mnSttSizeSmall')], ['base', text('mnSttSizeBase')]], transcription.whisperSize(), (size) => transcription.setWhisperSize(size));
  }
  // The language spoken: the hint Whisper needs (and the providers' own Whisper is told it too).
  select(text('mnSttLangTitle'), text('mnSttLangDesc'), 'language', ['', ...Object.keys(LANGUAGE_NAMES)].map((code) => [code, code ? LANGUAGE_NAMES[code] : text('mnSttLangAuto')]), transcription.language(), (code) => transcription.setLanguage(code));
  listModels();
  return card;
}
