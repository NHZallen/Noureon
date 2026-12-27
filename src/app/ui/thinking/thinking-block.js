// One stretch of the model's thinking while a reply is written: a line that
// shimmers with "Thinking…" and the time, opening to the thinking as it streams
// when the reader opens it (folded until then), "Thinking · 12s ›" when the
// model does something else or the answer starts. Made with the same step
// list the Python runs use (ledger.js). What it collected is kept with the
// reply by the caller (the run record), so it is still there after a reload.

import { sandboxText } from '../../runtime/sandbox/sandbox-texts.js';
import { createLedger } from '../ledger/ledger.js';
import { keepEndInView } from '../motion/collapse-motion.js';
import { fillThinkingText } from './thinking-text.js';

const MAX_THOUGHT_CHARS = 12_000;

// `startOffsetMs`: it was thinking already when this page came in (its clock counts from then). `label`: what the line says while it thinks. `collapse(ms)`: the time it thought is told (by the server), not measured here.
// `list`: a step list the line is a row of, in its place among the other rows (else it makes its own in `host`).
export function createThinkingBlock({ document, host = null, before = null, list = null, language = 'zh-TW', now = () => Date.now(), startOffsetMs = 0, label = sandboxText(language, 'thinkingLive') }) {
  const ledger = list || createLedger({ document, host, before });
  const row = ledger.addRow(label);
  // Folded while it thinks (the shimmering line says so); opened by the reader when they want to read along.
  row.enableBody(false);
  const pre = document.createElement('div');
  pre.className = 'ledger-thought';
  row.body.append(pre);
  const startedAt = now() - Math.max(0, startOffsetMs);
  if (startOffsetMs > 0) row.setStartedAt(startedAt);
  let text = '';
  let toldMs = null;
  let kind = 'raw';
  let endedAt = null;
  let live = label;
  let paused = false;

  const seconds = () => Math.max(1, Math.round((toldMs ?? ((endedAt ?? now()) - startedAt)) / 1000));
  // The same line the saved reply shows: no tick, no timer, so drawing it again does not shift.
  const say = () => {
    row.setLabel(sandboxText(language, kind === 'summary' ? 'thinkingDoneSummary' : 'thinkingDoneRaw', { s: seconds() }));
    row.finish('done');
    row.node.classList.add('is-quiet');
  };
  const goOn = () => {
    if (!paused) return;
    paused = false;
    row.resume();
    row.node.classList.remove('is-quiet');
    row.setLabel(live);
  };
  return {
    row,
    add(chunk, chunkKind) {
      if (!chunk || endedAt !== null) return;
      if (chunkKind) kind = chunkKind;
      goOn();
      text = (text + chunk).slice(0, MAX_THOUGHT_CHARS);
      // Reading further up is never pulled down to the newest line.
      keepEndInView(pre, () => fillThinkingText(document, pre, text));
    },
    // The answer has started: the line says how long it thought and folds.
    // `keepOpen`: the model only went on to something else; one the reader opened to read stays open.
    collapse(ms = null, { keepOpen = false } = {}) {
      if (endedAt !== null) return;
      endedAt = now();
      if (Number.isFinite(ms)) toldMs = ms;
      say();
      if (!(keepOpen && row.openedByReader)) row.setOpen(false);
    },
    // It has thought for now and is writing what it will call (a long page, say): the line stands still until it thinks again.
    pause() {
      if (endedAt !== null || paused) return;
      paused = true;
      say();
    },
    setLabel(value) {
      live = value;
      if (endedAt === null && !paused) row.setLabel(value);
    },
    remove() { if (list) row.discard(); else ledger.remove(); }
  };
}
