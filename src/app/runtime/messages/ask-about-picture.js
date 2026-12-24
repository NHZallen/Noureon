// Asking about a picture that is looked at by itself (ui/viewer/picture-viewer.js): the viewer tells the page that it opens, the page answers with what the model of the conversation can take
// and with how a question goes out. It goes out as a message of the person in the conversation that is open, and what is half written in the message box stays there; while a reply is being
// made it does what the person chose for that (steer, queue, send now: features/reply-steering.js). A model that sees
// pictures is given the picture; another one is told in words which one it is. Where there is no message box (a shared page, the conversation of someone else) nobody answers.

import { canAskInChat } from '../../ui/apps/ask-in-chat.js';
import { computerHasCamera, openComputerCamera } from '../features/computer-camera.js';
import { readForChat } from '../images/chat-upload.js';
import { MODELS, getCanonicalModelId, isCouncilEnabled } from '../shell/model-registry.js';
import { replySteering } from '../features/reply-steering.js';
import { whatIsTaken } from './video-gate.js';

/** The model of the conversation draws: what is said about a picture is how it should change. */
const makesPictures = (conversation) => !isCouncilEnabled(conversation) && MODELS.find((model) => model.id === getCanonicalModelId(conversation?.model))?.outputModality === 'image';

/** Which one it is, for the model: the message only shows the picture. (Without the address of the page: an address in a message is a page to be read.) */
const aboutPicture = ({ words, title, from, name }) => [words && `“${words}”`, title && title !== words && `title: ${title}`, from && `from ${from}`, name && `file “${name}”`].filter(Boolean).join(', ');
const nameOf = ({ words, title, from, name }) => [words || title || name, from].filter(Boolean).join(' · ');

/** The message: `picture` is what the viewer shows, with its `file` ({ blob, name }) when the model sees pictures. `changes`: the model draws, so the words are the whole order for it. */
export async function questionAbout({ text, files, picture }, read = readForChat, changes = false) {
  const about = aboutPicture(picture);
  const kind = picture.video ? 'video' : 'picture';
  const shown = picture.file ? await read(picture.file.blob, { name: picture.file.name }).catch(() => null) : null;
  const message = { userMessage: text, keepDraft: true, uploadedFiles: [...(shown ? [shown] : []), ...files], quoteReference: null };
  if (changes) return message;
  return {
    ...message,
    quoteReference: shown ? null : { text: nameOf(picture) },
    context: shown ? `[The first attached picture is one that is already in this conversation; the person has opened it and is asking about it: ${about}]` : `[The person has opened a ${kind} that is already in this conversation and is asking about it: ${about}. ${picture.video ? 'It is not attached again: look at it where it was sent.' : 'It is not attached here; if you cannot see it, go by what is known of it.'}]`
  };
}

export function startAskingAboutPictures({ document, getActiveConversation, getText = (key) => key, read = readForChat }) {
  const answer = ({ detail }) => {
    const conversation = getActiveConversation();
    // (Only of what stands in the conversation: not of a file that is not sent yet, of a project, or of a conversation that was deleted.)
    if (!conversation || conversation.archived || !canAskInChat(detail.place) || !detail.place?.closest?.('#message-list')) return;
    const takes = whatIsTaken(conversation);
    detail.asking = {
      takes,
      changes: makesPictures(conversation),
      read: (file) => read(file),
      camera: computerHasCamera() ? ({ take, fail }) => openComputerCamera({ document, getText, videos: takes.videos, take, fail }) : null,
      send: async (question) => {
        const message = await questionAbout(question, read, detail.asking.changes);
        // In words alone (when it goes back to the box), they say which picture is meant.
        const text = [nameOf(question.picture), question.text].filter(Boolean).join('\n');
        await replySteering.offer({
          text,
          message: () => replySteering.compose(message),
          send: () => {
            if (getActiveConversation()?.id === conversation.id) document.dispatchEvent(new CustomEvent('noureon:send-message', { detail: message }));
            // It waited, and the person has gone on to another conversation: it stays in this one, not sent.
            else conversation.unsentMessage = [conversation.unsentMessage, text].filter(Boolean).join('\n\n');
          }
        });
      }
    };
  };
  document.addEventListener('noureon:viewer-asks', answer);
  return () => document.removeEventListener('noureon:viewer-asks', answer);
}
