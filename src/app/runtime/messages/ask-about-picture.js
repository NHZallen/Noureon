// Asking about a picture that is looked at by itself (ui/viewer/picture-viewer.js): the viewer tells the page that it opens, the page answers with what the model of the conversation can take
// and with how a question goes out. It goes out as a message of the person in the conversation that is open, and what is half written in the message box stays there; while a reply is being
// made it does what the person chose for that (steer, queue, send now: features/reply-steering.js). A model that sees
// pictures is given the picture; another one is told in words which one it is. Where there is no message box (a shared page, the conversation of someone else) nobody answers.

import { canAskInChat } from '../../ui/apps/ask-in-chat.js';
import { cameraAvailable } from '../../ui/projects/camera-available.js';
import { readForChat } from '../images/chat-upload.js';
import { MODELS, getCanonicalModelId, isCouncilEnabled, modelSupportsVision } from '../shell/model-registry.js';
import { replySteering } from '../features/reply-steering.js';
import { modelCanUseVideo } from './video-gate.js';

/** What the model of a conversation (or, in a council, one of its members) can be shown. */
export function whatIsTaken(conversation) {
  const ids = isCouncilEnabled(conversation) ? conversation.council.participantModelIds || [] : [conversation?.model];
  const models = ids.map((id) => MODELS.find((model) => model.id === getCanonicalModelId(id))).filter(Boolean);
  return { pictures: models.some(modelSupportsVision), videos: models.some((model) => model.outputModality !== 'image' && modelCanUseVideo(model)) };
}

/** Which picture it is, for the model: the message only shows the picture. (Without the address of the page: an address in a message is a page to be read.) */
const aboutPicture = ({ words, title, from }) => [words && `“${words}”`, title && title !== words && `title: ${title}`, from && `from ${from}`].filter(Boolean).join(', ');

const nameOf = ({ words, title, from }) => [words || title, from].filter(Boolean).join(' · ');

/** The message: `picture` is what the viewer shows, with its `file` ({ blob, name }) when the model sees pictures. */
export async function questionAbout({ text, files, picture }, read = readForChat) {
  const about = aboutPicture(picture);
  const shown = picture.file ? await read(picture.file.blob, { name: picture.file.name }).catch(() => null) : null;
  return {
    userMessage: text,
    keepDraft: true,
    uploadedFiles: [...(shown ? [shown] : []), ...files],
    quoteReference: shown ? null : { text: nameOf(picture) },
    context: shown ? `[The first attached picture is one from your earlier reply, which the person has opened and is asking about: ${about}]` : `[The person has opened a picture from your earlier reply and is asking about it. You cannot see it; this is what is known of it: ${about}]`
  };
}

/** The camera of a computer, in the dialog the projects have for it, over the viewer: `take(file)` is given the photo (or the video), `fail(words)` says why there is none. */
async function openCamera({ document, getText, videos, take, fail }) {
  // A dialog of its own: only that lies over the one of the viewer.
  const host = document.createElement('dialog');
  host.className = 'pv-camera';
  try {
    const [{ openCameraDialog }] = await Promise.all([import('../../ui/projects/project-camera.js'), import('../../../styles/projects.css')]);
    document.body.append(host);
    host.showModal();
    const { close } = openCameraDialog({ document, root: host, text: getText, videos, onCapture: take, onError: () => fail(getText('pjCameraFailed')), onClose: () => host.remove() });
    host.oncancel = (event) => { event.preventDefault(); close(); };
  } catch { host.remove(); fail(getText('pjCameraFailed')); }
}

export function startAskingAboutPictures({ document, getActiveConversation, getText = (key) => key, read = readForChat }) {
  // A computer without a camera is not offered one. (Asking which devices there are asks the person nothing.)
  let hasCamera = false;
  const devices = cameraAvailable(document) ? document.defaultView.navigator.mediaDevices : null;
  const lookForCamera = () => { void Promise.resolve(devices?.enumerateDevices?.()).then((list) => { hasCamera = Boolean(list?.some(({ kind }) => kind === 'videoinput')); }).catch(() => {}); };
  lookForCamera();
  devices?.addEventListener?.('devicechange', lookForCamera);
  const answer = ({ detail }) => {
    const conversation = getActiveConversation();
    if (!conversation || conversation.archived || !canAskInChat(detail.place)) return;
    const takes = whatIsTaken(conversation);
    detail.asking = {
      takes,
      read: (file) => read(file),
      camera: hasCamera ? ({ take, fail }) => openCamera({ document, getText, videos: takes.videos, take, fail }) : null,
      send: async (question) => {
        const message = await questionAbout(question, read);
        // Into a reply that is being made only words can go: they say which picture is meant.
        const text = [nameOf(question.picture), question.text].filter(Boolean).join('\n');
        await replySteering.offer({
          text,
          whole: !question.files.length,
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
  return () => { document.removeEventListener('noureon:viewer-asks', answer); devices?.removeEventListener?.('devicechange', lookForCamera); };
}
