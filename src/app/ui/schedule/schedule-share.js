// The sheet that shares a scheduled task (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §6): what is shared (the name, the words, the times as they are now) and one button, which makes the link.
// On a phone it rises from below, on a computer it is a dialog in the middle, as the others are.

import { repeatLabel, timeLabel } from '../../../shared/schedule/schedule-words.js';
import { isWide, make } from '../projects/project-parts.js';
import { createBottomSheet } from '../sheet/bottom-sheet.js';
import { openPanel } from './schedule-parts.js';
import { sharedTaskUrl } from './schedule-path.js';
import { scheduleText } from './schedule-texts.js';

/** `name`: the account name of the person, which whoever has the link sees (the server puts it there itself): they are told before they share. */
export function openScheduleShare({ document, language, task, name = '', makeCode, notify }) {
  const t = (key, values) => scheduleText(language, key, values);
  const win = document.defaultView;
  const body = make(document, 'div', 'sch-share-body');
  const words = make(document, 'p', 'sch-share-note', [t('shareBody'), name && t('shareName', { name })].filter(Boolean).join('\n'));
  const card = make(document, 'div', 'sch-share-card');
  card.append(make(document, 'div', 'sch-share-when', `${repeatLabel(task.schedule, language)} · ${timeLabel(task.schedule.time, language)}`), make(document, 'div', 'sch-share-name', `${task.emoji ? `${task.emoji} ` : ''}${task.title}`), make(document, 'div', 'sch-share-prompt', task.prompt));
  const button = make(document, 'button', 'pj-button pj-primary', t('shareLink'));
  button.type = 'button';
  body.append(words, card, button);
  let sheet;
  if (isWide(document)) {
    sheet = openPanel({ document, root: document.body, title: t('shareTitle'), closeLabel: t('close'), className: 'sch-share' });
    sheet.body.append(body);
  } else {
    const grip = make(document, 'div', 'pj-action-grip');
    const title = make(document, 'div', 'sch-share-title', t('shareTitle'));
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    sheet = createBottomSheet({ document, parts: [grip, title, body], handles: [grip, title], body, label: t('shareTitle'), zIndex: 1300 });
    sheet.card.classList.add('pj-action-sheet', 'sch-share');
  }
  // The link is made ahead, while the sheet is read: a phone opens its own share sheet only right after a press.
  let made = makeCode();
  button.addEventListener('click', async () => {
    button.disabled = true;
    let result = await made;
    if (!result.ok) { made = makeCode(); result = await made; }
    button.disabled = false;
    if (!result.ok) { notify(t(result.reason), 'error'); return; }
    const url = sharedTaskUrl(result.code, win.location.origin);
    try {
      if (win.navigator.share && win.matchMedia?.('(pointer: coarse)').matches) await win.navigator.share({ title: task.title, url });
      else { await win.navigator.clipboard.writeText(url); notify(t('copied'), 'success'); }
      sheet.close();
    } catch (error) {
      // (The person closed the share sheet of the phone: nothing went wrong.)
      if (error?.name === 'AbortError') return;
      try { await win.navigator.clipboard.writeText(url); notify(t('copied'), 'success'); sheet.close(); } catch { notify(t('failed'), 'error'); }
    }
  });
  sheet.refit?.();
  return sheet;
}
