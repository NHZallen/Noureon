// The page's side of the interactive panels. What a person sets in them goes into the message, and with it into the workspace and the cloud (src/shared/apps/app-state.js); a panel that
// does not work goes back to its model (panel-repair.js). The panels themselves are loaded with the first of them (ui/apps/app-host.js) and know nothing of the workspace: they tell
// the page with an event. Their pictures from the web are looked for here too (answer-pictures.js), with the person's own search key. A page that only shows a conversation (a share, the conversation of someone else in a project) does not listen, so nothing is kept and nothing asked there.

import { findApps } from '../../../shared/apps/app-blocks.js';
import { withPanelState } from '../../../shared/apps/app-state.js';
import { messageIsCouncilTurn } from '../../../shared/council/council-record.js';
import { createAnswerPictures } from './answer-pictures.js';

/** The workspace is written after the hand has rested, not at every step of a slider. */
const SAVE_MS = 1000;

const wordsIn = (message) => (message?.parts || []).map((part) => part?.displayText ?? part?.text ?? '').join('\n').trim();

export function startPanels({ document, dataStore, getActiveConversation, saveAppData, streamApiCall, normalizeConversationModel, getConfig = () => ({}), getApiKeyForProvider = () => '', loadRepair = () => import('./panel-repair.js'), loadFinder, setTimer = setTimeout, clearTimer = clearTimeout, now = () => Date.now(), logger = console }) {
  let timer = 0;
  const saveSoon = () => {
    clearTimer(timer);
    timer = setTimer(() => { Promise.resolve(saveAppData()).catch((error) => logger.error?.('What was set in a panel could not be saved.', error)); }, SAVE_MS);
  };
  /** The message an element of the chat shows, in the open conversation first: the hand may have gone on to another one in the moment before this. */
  const find = (element) => {
    const id = element?.__astraRenderedMessage?.id;
    if (!id) return null;
    for (const conversation of [getActiveConversation(), ...(dataStore?.getConversations?.() || [])]) {
      const index = conversation?.messages?.findIndex?.((one) => one.id === id) ?? -1;
      if (index >= 0) return { conversation, message: conversation.messages[index], index };
    }
    return null;
  };
  const mark = (element, message, change) => {
    const codes = (message.parts || []).flatMap((part) => findApps(part?.text).map((app) => app.code));
    message.metadata = { ...(message.metadata || {}), uiState: withPanelState(message.metadata?.uiState, { ...change, codes: [change.code, ...codes] }, now()) };
    if (element.__astraRenderedMessage !== message) element.__astraRenderedMessage.metadata = message.metadata;
    saveSoon();
  };

  // `detail`: { element (of the message), code, kept, words }; `detail.done` tells the panel that it is in good hands.
  const keep = ({ detail }) => {
    const found = find(detail.element);
    if (!found) return;
    mark(detail.element, found.message, { code: detail.code, kept: detail.kept, words: detail.words });
    detail.done = true;
  };

  // `detail`: { element, code, why, asked (the person pressed "again") }. `detail.mending` is then a promise of { code, accept() }: `code` is '' when the
  // model wrote no program. It is a promise of null when the model could not be asked: that is no answer, and it may be asked another time.
  const mend = ({ detail }) => {
    const found = find(detail.element);
    if (!found) return;
    const { conversation, message, index } = found;
    // By itself only for the newest answer; for an older one the person says so.
    if (!detail.asked && conversation.messages.slice(index + 1).some((one) => one.role !== 'user')) return;
    const council = messageIsCouncilTurn(message) && conversation.council?.synthesizerModelId;
    const modelInfo = normalizeConversationModel(council ? { model: council } : { model: conversation.model });
    const question = wordsIn(conversation.messages.slice(0, index).findLast((one) => one.role === 'user'));
    detail.mending = loadRepair().then(async ({ askForRepair, withNewProgram }) => {
      const code = await askForRepair({ streamApiCall, modelInfo, question, code: detail.code, why: detail.why });
      if (!code) return { code: '' };
      return {
        code,
        /** It works: from now on it is the program of the message (looked for again: a sync may have put another one in its place while the model wrote). */
        accept: () => {
          for (const part of find(detail.element)?.message.parts || []) {
            const text = typeof part?.text === 'string' ? withNewProgram(part.text, detail.code, code) : null;
            if (text === null) continue;
            part.text = text;
            saveSoon();
            return;
          }
        }
      };
    }).catch((error) => { logger.warn?.('A panel could not be put right.', error); return null; });
  };
  /** It was tried and did not work: it is not tried by itself again each time the conversation is opened. */
  const giveUp = ({ detail }) => { const found = find(detail.element); if (found) mark(detail.element, found.message, { code: detail.code, kept: null, failed: true }); };

  // The model an answer is from as far as anybody knows (it may still be written, and has no message yet), and what was asked.
  const askedIn = (element) => {
    const { conversation, message, index = conversation?.messages?.length } = find(element) || { conversation: getActiveConversation() };
    const council = (message ? messageIsCouncilTurn(message) : conversation?.council?.enabled) && conversation.council.synthesizerModelId;
    return { modelInfo: conversation ? normalizeConversationModel(council ? { model: council } : { model: conversation.model }) : null, question: wordsIn((conversation?.messages || []).slice(0, index).findLast((one) => one.role === 'user')) };
  };
  const { picture, settled } = createAnswerPictures({ find, askedIn, saveSoon, getConfig, getApiKeyForProvider, streamApiCall, loadFinder, now, logger });

  const events = { 'noureon:panel-picture': picture, 'noureon:reply-settled': settled, 'noureon:panel-kept': keep, 'noureon:panel-broken': mend, 'noureon:panel-failed': giveUp };
  for (const [name, listen] of Object.entries(events)) document.addEventListener(name, listen);
  return () => { for (const [name, listen] of Object.entries(events)) document.removeEventListener(name, listen); };
}
