// A message the person added while a reply is made and the reply has not yet taken (features/reply-steering.js): a bubble like the person's own, a little faded, under the reply
// it was put into. When the reply takes it, the server cuts the reply there and the message becomes a message of the conversation (reply/reply-cut.js), and the bubble goes.

const escapeHTML = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');

const bubbleHTML = (text) => `<div class="message-stack message-stack-user"><div class="p-3 md:p-4 rounded-lg shadow-sm max-w-full md:max-w-xl message-bubble relative"><div class="prose prose-sm max-w-none text-[var(--text-primary)] message-content"><div>${escapeHTML(text)}</div></div></div></div>`;

/**
 * `place()`: the element the first bubble goes after (the message the reply is written in); it can be changed with `setPlace`. `draw({ id, parts })` draws a message with files or a quote as the chat draws it
 * (the bubble of one that is only words is made here).
 */
export function createPendingSteers({ document, place = () => null, draw = () => null, words = () => ({ sendNow: 'Send now' }), onSendNow = null }) {
  const pending = [];
  // A message the reply took without being cut (the browser at work): its bubble stays where it is, as a message of the person, until the reply is over (`takeSettled`).
  const settled = [];
  let where = place;
  // Under the last bubble that waits: the button that sends now what waits (the reply is stopped for it).
  let row = null;
  const standRow = () => {
    const last = pending.at(-1)?.element;
    // (`words()` gives null where nothing can be sent at once.)
    const told = last && onSendNow ? words() : null;
    if (!told) { row?.remove(); return; }
    if (!row) {
      row = document.createElement('div');
      row.className = 'steer-wait';
      row.innerHTML = '<button type="button" class="steer-now"></button>';
      row.firstElementChild.addEventListener('click', () => onSendNow(pending.map(({ id, text, parts }) => ({ id, text, parts }))));
    }
    row.firstElementChild.textContent = told.sendNow;
    last.append(row);
  };
  return {
    setPlace(next) {
      where = typeof next === 'function' ? next : () => null;
    },
    add({ id, text, parts = null }) {
      const anchor = pending.at(-1)?.element || where();
      if (!anchor?.parentElement) return null;
      let element = parts?.some((part) => part?.inlineData || part?.quoteContext) ? draw({ id, parts }) : null;
      if (element) element.classList.add('steer-message', 'is-pending');
      else {
        element = document.createElement('div');
        element.className = 'message-item flex items-start gap-2 md:gap-4 justify-end user-message steer-message is-pending';
        element.innerHTML = bubbleHTML(text);
      }
      element.dataset.steerId = id;
      anchor.after(element);
      pending.push({ id, text, parts, element });
      standRow();
      return element;
    },
    /** What the message with this id is made of, when it was written on this page (its files have their bytes); null when it is not known here. */
    partsOf: (id) => [...pending, ...settled].find((item) => item.id === id)?.parts || null,
    /** Takes the bubbles of these ids away (they are messages now); with no ids, all of them. Returns the texts taken away. */
    remove(ids = null) {
      const gone = [];
      for (let index = pending.length - 1; index >= 0; index -= 1) {
        if (ids && !ids.includes(pending[index].id)) continue;
        gone.unshift(pending[index].text);
        pending[index].element.remove();
        pending.splice(index, 1);
      }
      // (Those the reply took while its browser worked: it is cut for them when its answer begins.)
      for (let index = settled.length - 1; ids && index >= 0; index -= 1) {
        if (!ids.includes(settled[index].id)) continue;
        gone.unshift(settled[index].text);
        settled[index].element.remove();
        settled.splice(index, 1);
      }
      standRow();
      return gone;
    },
    /** The reply took these messages and went on in the same message: the bubbles stay, no longer faded. */
    settle(ids) {
      for (let index = 0; index < pending.length; index += 1) {
        if (!ids.includes(pending[index].id)) continue;
        const [item] = pending.splice(index, 1);
        index -= 1;
        item.element.classList.remove('is-pending');
        settled.push(item);
      }
      standRow();
    },
    /** The reply is over: the settled bubbles are taken off (the messages that stand for them are made by the caller). Returns [{ id, text, parts }]. */
    takeSettled() {
      const items = settled.splice(0);
      items.forEach((item) => item.element.remove());
      return items.map(({ id, text, parts }) => ({ id, text, parts }));
    },
    /** Takes all the bubbles away but keeps what they said: [{ id, text, parts }], to be added again under the message the reply goes on in. */
    detach() {
      const waiting = pending.map(({ id, text, parts }) => ({ id, text, parts }));
      pending.forEach((item) => item.element.remove());
      pending.length = 0;
      standRow();
      return waiting;
    },
    has: (id) => pending.some((item) => item.id === id),
    size: () => pending.length
  };
}
