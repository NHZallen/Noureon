// Asking about a picture that is looked at by itself (ui/viewer/picture-viewer.js): the viewer tells the page that it opens, the page answers with what the model of the conversation can take
// and with how a question goes out. It goes out as a message of the person in the conversation that is open, and what is half written in the message box stays there. A model that sees
// pictures is given the picture; another one is told in words which one it is. Where there is no message box (a shared page, the conversation of someone else) nobody answers.

import { canAskInChat } from '../../ui/apps/ask-in-chat.js';
import { readForChat } from '../images/chat-upload.js';
import { MODELS, getCanonicalModelId, isCouncilEnabled, modelSupportsVision } from '../shell/model-registry.js';
import { modelCanUseVideo } from './video-gate.js';

/** What the model of a conversation (or, in a council, one of its members) can be shown. */
export function whatIsTaken(conversation) {
  const ids = isCouncilEnabled(conversation) ? conversation.council.participantModelIds || [] : [conversation?.model];
  const models = ids.map((id) => MODELS.find((model) => model.id === getCanonicalModelId(id))).filter(Boolean);
  return { pictures: models.some(modelSupportsVision), videos: models.some((model) => model.outputModality !== 'image' && modelCanUseVideo(model)) };
}

/** Which picture it is, for the model: the message only shows the picture. (Without the address of the page: an address in a message is a page to be read.) */
const aboutPicture = ({ words, title, from }) => [words && `“${words}”`, title && title !== words && `title: ${title}`, from && `from ${from}`].filter(Boolean).join(', ');

/** The message: `picture` is what the viewer shows, with its `file` ({ blob, name }) when the model sees pictures. */
export async function questionAbout({ text, files, picture }, read = readForChat) {
  const about = aboutPicture(picture);
  const shown = picture.file ? await read(picture.file.blob, { name: picture.file.name }).catch(() => null) : null;
  return {
    userMessage: text,
    uploadedFiles: [...(shown ? [shown] : []), ...files],
    quoteReference: shown ? null : { text: [picture.words || picture.title, picture.from].filter(Boolean).join(' · ') },
    context: shown ? `[The first attached picture is one from your earlier reply, which the person has opened and is asking about: ${about}]` : `[The person has opened a picture from your earlier reply and is asking about it. You cannot see it; this is what is known of it: ${about}]`
  };
}

export function startAskingAboutPictures({ document, getActiveConversation, read = readForChat }) {
  const answer = ({ detail }) => {
    const conversation = getActiveConversation();
    if (!conversation || conversation.archived || !canAskInChat(detail.place)) return;
    detail.asking = {
      takes: whatIsTaken(conversation),
      read: (file) => read(file),
      send: async (question) => { document.dispatchEvent(new CustomEvent('noureon:send-message', { detail: await questionAbout(question, read) })); }
    };
  };
  document.addEventListener('noureon:viewer-asks', answer);
  return () => document.removeEventListener('noureon:viewer-asks', answer);
}
