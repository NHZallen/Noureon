// "Ask about this" in an app: what it says goes out as a message of the person, as if typed. Something half written in the box is never sent along: the words are put after it
// and the person sends them.

const box = () => document.getElementById('message-input');
const form = () => document.getElementById('chat-form');

/** Whether there is a chat here to say something to: a shared page has none, and what is asked in the conversation of someone else would end up in one's own. */
export const canAskInChat = (place) => Boolean(box() && form() && !place?.closest?.('.psh-viewer'));

export function askInChat(text) {
  const [input, chat] = [box(), form()];
  const words = String(text || '').trim();
  if (!input || !chat || !words) return;
  const draft = (input.textContent || '').trim();
  input.textContent = draft ? `${draft} ${words}` : words;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  if (draft) input.focus(); else chat.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}
