// The "⋯" of a shared conversation and the report it opens, on the public page (share-page.js) and in the app (runtime/share/shared-view.js). Drawn with textContent.

const el = (document, tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

const DOTS = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';

/** The button with the menu under it. `items`: [{ id, label, run }]; `note`: the words under them. Returns { button, close, remove }. */
export function createShareMenu({ document, label, items, note = '' }) {
  const button = el(document, 'button', 'sm-more');
  button.type = 'button';
  button.innerHTML = DOTS;
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  let menu = null;
  const outside = (event) => { if (menu && !menu.contains(event.target) && !button.contains(event.target)) close(); };
  const onKey = (event) => { if (event.key === 'Escape') close(); };
  function close() {
    menu?.remove();
    menu = null;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey);
  }
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (menu) { close(); return; }
    menu = el(document, 'div', 'sm-menu');
    menu.setAttribute('role', 'menu');
    for (const item of items) {
      const row = el(document, 'button', 'sm-item', item.label);
      row.type = 'button';
      row.dataset.item = item.id;
      row.setAttribute('role', 'menuitem');
      row.addEventListener('click', (inner) => { inner.stopPropagation(); close(); item.run(); });
      menu.appendChild(row);
    }
    if (note) menu.appendChild(el(document, 'p', 'sm-note', note));
    document.body.appendChild(menu);
    const place = button.getBoundingClientRect();
    menu.style.top = `${Math.round(place.bottom + 4)}px`;
    menu.style.right = `${Math.max(8, Math.round(document.documentElement.clientWidth - place.right))}px`;
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', onKey);
  });
  return { button, close, remove: () => { close(); button.remove(); } };
}

/** The report of a share: a few words and two buttons. `send(reason)` throws when it did not arrive. */
export function openReportDialog({ document, text, send }) {
  const overlay = el(document, 'div', 'sm-overlay');
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  const form = el(document, 'form', 'sm-report');
  const area = el(document, 'textarea');
  area.maxLength = 500;
  area.rows = 3;
  area.placeholder = text('reportPlaceholder');
  area.setAttribute('aria-label', text('reportTitle'));
  const note = el(document, 'p', 'sm-report-note');
  const cancel = el(document, 'button', 'sm-btn', text('reportCancel'));
  cancel.type = 'button';
  const submit = el(document, 'button', 'sm-btn is-primary', text('reportSend'));
  submit.type = 'submit';
  const row = el(document, 'div', 'sm-report-row');
  row.append(cancel, submit);
  form.append(el(document, 'h2', 'sm-report-title', text('reportTitle')), area, note, row);
  overlay.appendChild(form);
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (event) => { if (event.key === 'Escape') close(); };
  cancel.addEventListener('click', close);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) close(); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await send(area.value.slice(0, 500));
      note.textContent = text('reportThanks');
      area.remove();
      submit.remove();
      cancel.textContent = 'OK';
    } catch {
      submit.disabled = false;
      note.textContent = text('reportFailed');
    }
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  area.focus();
  return close;
}
