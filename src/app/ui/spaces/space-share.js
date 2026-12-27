// The sheet that shares a space (docs/superpowers/specs/2026-12-27-spaces-design.md, §7). Whoever gets the link has the look of the space and what it does. When something of the person is in it (what it remembers,
// files, photos), they say themselves whether that goes along: not agreed is the beginning. What is shared is the space at that moment. On a phone the sheet rises from below, on a computer it is a dialog.

import { ICONS, isWide, make } from '../projects/project-parts.js';
import { openPanel } from '../schedule/schedule-parts.js';
import { createBottomSheet } from '../sheet/bottom-sheet.js';
import { sharedSpaceUrl } from './space-events.js';
import { spaceIcon } from './space-parts.js';
import { spaceText } from './space-texts.js';

/** `name`: the account name of the person, which whoever has the link sees. `notify(words, tone)`. */
export function openSpaceShare({ document, language, space, client, name = '', notify }) {
  const t = (key, values) => spaceText(language, key, values);
  const win = document.defaultView;
  let withPrivate = false;
  let made = null;
  let used = false;
  const body = make(document, 'div', 'sp-share');
  const what = make(document, 'div', 'sp-share-what');
  const foot = make(document, 'div', 'sp-foot');
  const words = make(document, 'div', 'sp-words');
  words.append(make(document, 'div', 'sp-name', space.name), make(document, 'div', 'sp-kind', t('kind')));
  foot.append(spaceIcon(document, space.icon), words);
  what.append(foot);
  const note = make(document, 'p', 'sp-share-note', t('shareFrame'));
  const agree = make(document, 'button', 'sp-agree');
  agree.type = 'button';
  agree.setAttribute('role', 'checkbox');
  agree.setAttribute('aria-checked', 'false');
  agree.hidden = true;
  const box = make(document, 'span', 'sp-agree-box');
  box.innerHTML = ICONS.check(14);
  const says = make(document, 'span');
  const more = make(document, 'span', 'sp-agree-text');
  says.append(make(document, 'span', 'sp-agree-title', t('shareWith')), more);
  agree.append(box, says);
  const button = make(document, 'button', 'pj-button pj-primary', t('shareLink'));
  button.type = 'button';
  button.disabled = true;
  const stop = make(document, 'button', 'pj-button', t('shareStop'));
  stop.type = 'button';
  stop.hidden = true;
  body.append(what, note, agree, ...(name ? [make(document, 'p', 'sp-share-note', t('shareName', { name }))] : []), button, stop);

  let sheet;
  // (A link that was made ahead and not used is taken back.)
  const onClose = () => { if (!used && made) void made.work.then((result) => { if (result.ok) void client.unshare(result.code); }); };
  if (isWide(document)) {
    sheet = openPanel({ document, root: document.body, title: t('shareTitle'), closeLabel: t('close'), className: 'sch-share', onClose });
    sheet.body.append(body);
  } else {
    const grip = make(document, 'div', 'pj-action-grip');
    const title = make(document, 'div', 'sch-share-title', t('shareTitle'));
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '2');
    sheet = createBottomSheet({ document, parts: [grip, title, body], handles: [grip, title], body, label: t('shareTitle'), zIndex: 1300, onClose });
    sheet.card.classList.add('pj-action-sheet', 'sch-share');
  }

  // (The link is made ahead while the sheet is read, when nothing of the person is in the space: a phone opens its own share sheet only right after a press.)
  const prepare = () => { const before = made; if (before) void before.work.then((result) => { if (result.ok) void client.unshare(result.code); }); made = { withPrivate, work: client.share(space.id, withPrivate) }; };
  const links = [];
  void client.about(space.id).then(({ ok, about, reason }) => {
    button.disabled = false;
    if (!ok) { notify(t(reason), 'error'); return; }
    if (about.isPrivate) {
      const parts = [...(about.data ? [t('whatData')] : []), ...(about.files ? [t('whatFiles', { n: about.files })] : [])];
      more.textContent = t('shareWhat', { what: parts.join(t('and')) });
      agree.hidden = false;
    } else prepare();
    links.push(...about.links);
    stop.hidden = !links.length;
    sheet.refit?.();
  });
  agree.addEventListener('click', () => { withPrivate = !withPrivate; agree.setAttribute('aria-checked', String(withPrivate)); });
  stop.addEventListener('click', async () => {
    stop.disabled = true;
    const results = await Promise.all(links.map((link) => client.unshare(link.code)));
    stop.disabled = false;
    if (results.some((result) => !result.ok)) { notify(t('failed'), 'error'); return; }
    notify(t('shareStopped'), 'success');
    sheet.close();
  });
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = t('sharePreparing');
    if (made?.withPrivate !== withPrivate) prepare();
    let result = await made.work;
    if (!result.ok) { made = null; prepare(); result = await made.work; }
    button.disabled = false;
    button.textContent = t('shareLink');
    if (!result.ok) { made = null; notify(t(result.reason), 'error'); return; }
    used = true;
    const url = sharedSpaceUrl(result.code, win.location.origin);
    const copied = async () => { await win.navigator.clipboard.writeText(url); notify(t('copied'), 'success'); };
    try {
      if (win.navigator.share && win.matchMedia?.('(pointer: coarse)').matches) await win.navigator.share({ title: space.name, url }); else await copied();
      if (result.left) notify(t('shareLeft', { n: result.left }), 'warning');
      sheet.close();
    } catch (error) {
      // (The person closed the share sheet of the phone: nothing went wrong.)
      if (error?.name === 'AbortError') return;
      // (Copying the files took so long that the press does not count any more.)
      try { await copied(); sheet.close(); } catch { notify(t('shareReady'), 'info'); }
    }
  });
  sheet.refit?.();
  return sheet;
}
