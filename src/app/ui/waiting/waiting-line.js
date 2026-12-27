// The words that say something is being written, as long as there is nothing of it to see: the light of everything that waits goes over them, and the step it is at rolls below.
// (Styles: styles/waiting.css.)

/** `label`: what is being made. The step is told later (`tellStep`). */
export function createWaitingLine(document, label) {
  const line = document.createElement('div');
  const words = document.createElement('div');
  line.className = 'waiting-line';
  line.setAttribute('role', 'status');
  line.setAttribute('aria-label', label);
  words.className = 'waiting-words';
  words.setAttribute('aria-hidden', 'true');
  words.textContent = label;
  line.append(words);
  return line;
}

/** Says which step it is at; the one before rolls away. */
export function tellStep(line, text) {
  const document = line.ownerDocument;
  let steps = line.querySelector('.waiting-steps');
  if (!steps) {
    steps = document.createElement('div');
    steps.className = 'waiting-steps';
    steps.setAttribute('aria-hidden', 'true');
    line.append(steps);
  }
  const before = steps.lastElementChild;
  if (before?.textContent === text) return;
  steps.replaceChildren(...(before ? [before] : []));
  before?.classList.add('is-over');
  const now = document.createElement('span');
  now.textContent = text;
  steps.append(now);
}
