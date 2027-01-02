import { untilStopped } from '../reply/until-stopped.js';
import { sendMarks } from '../reply/send-marks.js';
import { SERVICES, getService } from '../services.js';
import { shouldAutoEnableWebSearch } from './auto-web-search.js';
import { searchHeldBack } from './no-web-search-request.js';
import { asksForBrowserInWords } from '../browser-agent/browser-intent.js';
import { extractLinkedUrls } from '../reply/linked-pages.js';
import { clearCliSelection, getCliSelection } from '../cli/cli-bridge.js';
import { clearSkillSelection, getSkillSelection } from '../skill/skill-bridge.js';
import { cliIdsOfParts, connectorIdsOfParts, withCliSegments } from '../cli/cli-state.js';
import { BROWSER_FOR_SPACE_THRESHOLD, BROWSER_ON_THRESHOLD, SPACE_THRESHOLD, rememberDecisions, verdictOf } from '../decisions/decision-store.js';
import { sendAnchor } from './send-anchor.js';
import { videoRefusal } from '../messages/video-gate.js';
import { replySteering } from './reply-steering.js';
import { filesOfParts } from '../messages/files-of-parts.js';
import { promoteSharedView } from '../share/share-ref.js';
import { besidePageOf } from '../side-panel/beside-page.js';

export function createSubmitInputPreparationLifecycle({
  elements,
  getAbortController,
  setAbortController,
  createAbortController,
  getUploadedFiles,
  setUploadedFiles,
  getActiveConversation,
  updateSubmitButtonState,
  getCouncilValidation,
  showNotification,
  renderCouncilControls,
  isCouncilEnabled,
  getCouncilRuntimeTexts,
  addMessageToUI,
  renderHistorySidebar,
  getAutoNaming,
  generateTitleAndSummary,
  saveAppData,
  getAutoWebSearchEnabled,
  // The Decisions model's judgements of a message ({ search, file, chart, tool }: probabilities), or null: see runtime/decisions/decision-client.js and decision-store.js.
  requestDecisions = async () => null,
  canAutoEnableWebSearch = () => true,
  // A model that searches by itself, when it judges that it needs to, is given the search with every message.
  canModelDecideWebSearch = () => false,
  getAutoSearchNotice,
  renderInputIndicators,
  adjustTextareaHeight,
  renderFilePreviews,
  requestFrame,
  isImageConversation = () => false,
  getQuoteReference = () => null,
  buildQuotedUserParts = ({ question }) => question ? [{ text: question }] : [],
  clearQuoteReference = () => {},
  beginFirstSubmit = () => false,
  // What can be begun while the judgements are asked for: the message on its way to the cloud, the look into the memory ({ conversation, userParts }).
  beginEarly = () => {},
  onConversationStarted = () => {}
}) {
  const buildUserParts = (userMessage, uploadedFiles) => {
    const userParts = [];
    if (userMessage) {
      userParts.push({ text: userMessage });
    }
    uploadedFiles.forEach(file => {
      const inlineData = {
        mimeType: file.type,
        data: file.base64.split(',')[1],
        size: file.size,
        name: file.name
      };
      if (file.targetedEdit) inlineData.targetedEdit = file.targetedEdit;
      userParts.push({
        inlineData
      });
    });
    return userParts;
  };

  /**
   * The message as the parts it goes out with: what is in the box, or what is given (`suppliedMessage` and the rest: a message written somewhere else). `text`: the words the person wrote.
   */
  const composeMessage = ({ userMessage: suppliedMessage, uploadedFiles: suppliedFiles, quoteReference: suppliedQuoteReference, context = '' } = {}) => {
    const text = String(suppliedMessage ?? elements.messageInput.value).trim();
    const displayText = suppliedMessage == null ? String(elements.messageInput.displayValue || text).trim() : text;
    const displaySegments = suppliedMessage == null ? elements.messageInput.displaySegments : null;
    const quoteReference = suppliedQuoteReference === undefined ? getQuoteReference() : suppliedQuoteReference;
    const hasQuoteReference = Boolean(String(quoteReference?.text || '').trim());
    const uploadedFiles = Array.isArray(suppliedFiles) ? suppliedFiles : getUploadedFiles();
    const parts = hasQuoteReference
      ? buildQuotedUserParts({ question: text, quoteReference })
      : buildUserParts(text, []);
    const textPart = parts.find(part => part?.text === text);
    if (textPart && displayText !== text) {
      textPart.displayText = displayText;
      if (Array.isArray(displaySegments)) textPart.displaySegments = displaySegments;
    }
    // The CLI tools chosen with "@" are in the message as chips (on a phone the chips are not in the box, so they are put in here).
    const cliTarget = textPart || parts.find((part) => typeof part?.text === 'string');
    // The skills chosen with "/" are chips in it in the same way.
    if (cliTarget) withCliSegments(cliTarget, [...getCliSelection(), ...getSkillSelection()]);
    parts.push(...buildUserParts('', uploadedFiles));
    if (context) parts.unshift({ text: context, quoteContext: true });
    return { text, parts, uploadedFiles, isEmpty: !text && !hasQuoteReference && uploadedFiles.length === 0 };
  };

  const prepareSubmitResponse = async ({
    userMessage: suppliedMessage,
    uploadedFiles: suppliedFiles,
    quoteReference: suppliedQuoteReference,
    // Something the model is told with the message and the person does not see in it (ask-about-picture.js).
    context = '',
    // The message was not written in the box: what is half written there stays the draft of the conversation.
    keepDraft = false,
    preserveComposer = false
  } = {}) => {
    if (getAbortController()) return { shouldContinue: false, reason: 'already-generating' };
    sendMarks.begin();
    const { parts: userParts, uploadedFiles, isEmpty } = composeMessage({ userMessage: suppliedMessage, uploadedFiles: suppliedFiles, quoteReference: suppliedQuoteReference, context });
    if (isEmpty) return { shouldContinue: false, reason: 'empty' };

    const conversation = getActiveConversation();
    if (conversation.archived) return { shouldContinue: false, reason: 'archived' };
    // A shared conversation that is being read becomes the reader's own before anything of theirs is sent in it.
    if (conversation.sharedView && !(await promoteSharedView(conversation))) return { shouldContinue: false, reason: 'shared-view' };
    // The model may have been changed after the video was attached: the message stays in the box.
    const refusal = videoRefusal(conversation, uploadedFiles, globalThis.document?.documentElement?.lang);
    if (refusal) {
      showNotification(refusal, 'warning');
      return { shouldContinue: false, reason: 'video-not-seen' };
    }
    const abortController = createAbortController();
    setAbortController(abortController);
    updateSubmitButtonState(true);

    const userMessage = userParts
      .filter(part => part?.text)
      .map(part => part.text)
      .join('\n');
    const councilValidation = getCouncilValidation(conversation, uploadedFiles);
    if (!councilValidation.ok) {
      showNotification(councilValidation.message, 'warning');
      setAbortController(null);
      updateSubmitButtonState(false);
      renderCouncilControls();
      return { shouldContinue: false, reason: 'council-validation' };
    }

    const responseUsesCouncil = isCouncilEnabled(conversation);
    // The judgements are asked for while the message is put on the screen, and waited for where they are first needed (the search below).
    const decisionsPromise = Promise.resolve(isImageConversation(conversation) ? null : requestDecisions({ conversation, userMessage, uploadedFiles, signal: abortController.signal })).catch(() => null);
    beginFirstSubmit();
    // (An id from the start: the message is known by it wherever it is, also when another one comes before it.)
    const beside = besidePageOf();
    const userMessageObject = { id: globalThis.crypto.randomUUID(), role: 'user', parts: userParts, createdAt: new Date().toISOString(), ...(responseUsesCouncil || beside ? { metadata: { ...beside, ...(responseUsesCouncil ? { councilTurn: { mode: conversation.council?.mode === 'deliberation' ? 'deliberation' : 'consensus' } } : {}) } } : {}) };
    const userMessageDiv = addMessageToUI(userMessageObject, conversation.messages.length, true);
    requestFrame(() => {
      sendAnchor.anchorTo(userMessageDiv);
    });
    conversation.lastUpdatedAt = new Date().toISOString();
    if (!keepDraft) conversation.unsentMessage = '';

    if (!preserveComposer) {
      clearCliSelection();
      clearSkillSelection();
      elements.messageInput.value = '';
      setUploadedFiles([]);
      clearQuoteReference();
      adjustTextareaHeight();
      renderFilePreviews();
    }

    // Keep the live response element with its conversation when navigation rebuilds the chat view.
    const pendingResponse = { loadingMessageDiv: null };
    Object.defineProperty(conversation, '__astraPendingResponse', {
      configurable: true,
      value: pendingResponse
    });
    let initialSave = null;
    const startedTemporaryConversation = Boolean(conversation.isTemporary);
    if (startedTemporaryConversation) {
      conversation.isTemporary = false;
      if (conversation.retentionMode === 'ephemeral') {
        conversation.isNaming = false;
      } else {
        conversation.isNaming = true;
        renderHistorySidebar();
        if (getAutoNaming()) {
          generateTitleAndSummary(conversation);
        } else {
          conversation.isNaming = false;
        }
        initialSave = saveAppData();
      }
    }

    const loadingParts = isImageConversation(conversation)
      ? [{
          imageGenerationLoading: true,
          imageAspectRatio: conversation.imageConfig?.aspectRatio || '1:1',
          imageStartedAt: Date.now()
        }]
      : [{ text: '...' }];
    const loadingMessageDiv = addMessageToUI(
      { role: 'model', parts: loadingParts, createdAt: new Date().toISOString() },
      conversation.messages.length,
      false,
      true,
      { conversation }
    );
    pendingResponse.loadingMessageDiv = loadingMessageDiv;
    const contentDiv = loadingMessageDiv.querySelector('[data-image-generation-stage]')
      || loadingMessageDiv.querySelector('.message-content')
      || loadingMessageDiv;
    // A message with a web address turns the search on whatever the settings say (where search can work at all): it is about
    // something on the web. Without one, only the automatic search does, and only for what needs current facts.
    // Except when the address is for a CLI tool the person chose with "@" and the model calls tools: the address is the tool's (a post to
    // download), reading it first is a wait for nothing, and the model has the search and the page reading at hand if the work needs them.
    beginEarly({ conversation, userParts });
    const intentsPromise = Promise.all([import('../schedule/schedule-intent.js'), import('../spaces/space-intent.js')]).catch(() => null);
    // The loading message is already on the screen, so the wait for the judgements (at most their time limit) is not a blank wait.
    // (Stop pressed meanwhile: it is not waited for, and what it would switch on stays as it is.)
    const decisions = await untilStopped(decisionsPromise, abortController.signal).catch((error) => { if (abortController.signal.aborted) return null; throw error; });
    const stopped = Boolean(abortController.signal?.aborted);
    sendMarks.mark('decisions');
    rememberDecisions(userMessage, decisions);
    // A message that asks for a space (a page of the person's own, or a change of one) is answered with one: the Decisions model's judgement, the word list when there is none. The reply begins with it
    // (server/spaces/space-first.js), and no search is switched on for it: the space reads what it needs by itself.
    const intents = await intentsPromise;
    const makesSpace = !stopped && Boolean(verdictOf(decisions, 'space', SPACE_THRESHOLD) ?? intents?.[1].wantsSpace(userMessage, conversation));
    pendingResponse.makesSpace = makesSpace;
    // A message that asks for a browser switches the browser agent on for this conversation: the Decisions model's judgement (the word list when there is none), ui/browser-agent/browser-agent-menu.js. For a space
    // only when a website plainly has to be worked for it: most of what one shows needs none.
    const spaceNeedsBrowser = makesSpace && (asksForBrowserInWords(userMessage, verdictOf(decisions, 'browser')) || verdictOf(decisions, 'browser', BROWSER_FOR_SPACE_THRESHOLD) === true);
    const browserSwitch = stopped || (makesSpace && !spaceNeedsBrowser) ? null : getService(SERVICES.browserAutoOn)?.(userMessage, conversation, decisions);
    if (browserSwitch) await browserSwitch.catch(() => {});
    // What needs current facts is the Decisions model's judgement when there is one, the word lists when there is not.
    const needsCurrentFacts = verdictOf(decisions, 'search') ?? shouldAutoEnableWebSearch(userMessage);
    const hasAddress = extractLinkedUrls(userMessage).urls.length > 0;
    const connectorChosen = connectorIdsOfParts(userParts).length > 0;
    const addressIsForTool = hasAddress && (connectorChosen || cliIdsOfParts(userParts).length > 0) && canModelDecideWebSearch(conversation);
    // An address the page does not have to be read from (an example, code being discussed) does not turn the search on: the Decisions model's judgement,
    // when there is one; without one, an address always does, as before.
    // A person who says not to search the web is not given a search, and a message for the browser agent (it opens the addresses and does the looking; when a model can work it) turns no search on either.
    const held = searchHeldBack(userMessage, conversation.id, verdictOf(decisions, 'browser', BROWSER_ON_THRESHOLD), (makesSpace && !spaceNeedsBrowser) || getService(SERVICES.browserReady)?.(conversation) === false ? { isOn: () => false } : {});
    // Gemini's own search cannot stand beside a tool: a message that asks for a scheduled task or a space goes without it, so that the model can make it (it searches when it runs).
    const toMake = conversation.provider === 'gemini' && Boolean(makesSpace || intents?.[0].asksToSchedule(userMessage) || intents?.[1].asksForSpace(userMessage, conversation));
    // (The request of the reply says so to the server: server-reply.js.)
    pendingResponse.browserFirst = held.browserDoesIt;
    const addressNeedsReading = hasAddress && !addressIsForTool && !held.browserDoesIt && (verdictOf(decisions, 'url') ?? true);
    // (A model that searches by its provider's own search cannot use a connector beside it: one that was chosen comes first.)
    const autoWebSearchEnabled = !stopped && !toMake && !(makesSpace && canModelDecideWebSearch(conversation)) && !conversation.isWebSearchEnabled
      && canAutoEnableWebSearch(conversation)
      && (!connectorChosen || canModelDecideWebSearch(conversation))
      && (addressNeedsReading
        || (getAutoWebSearchEnabled() && needsCurrentFacts && !held.refused && !held.browserDoesIt));
    if (autoWebSearchEnabled) {
      showNotification(getAutoSearchNotice(), 'warning');
    }
    // Smart search on, and a model that calls tools: it has the search at hand and decides for itself whether the question
    // needs it, so there is nothing to announce (the step list shows each search it makes). The words that need current
    // facts are only what turns the search on for the other models.
    const searchOfferedToModel = !conversation.isWebSearchEnabled
      && !autoWebSearchEnabled
      && !held.refused
      && (getAutoWebSearchEnabled() || addressIsForTool)
      && canModelDecideWebSearch(conversation);
    try {
      if (initialSave) await initialSave;
      sendMarks.mark('saved');
      if (startedTemporaryConversation) onConversationStarted(conversation);
    } catch (error) {
      delete conversation.__astraPendingResponse;
      loadingMessageDiv.remove?.();
      setAbortController(null);
      updateSubmitButtonState(false);
      throw error;
    }

    return {
      abortController,
      contentDiv,
      conversation,
      loadingMessageDiv,
      responseUsesCouncil,
      shouldContinue: true,
      webSearchEnabled: !toMake && Boolean(conversation.isWebSearchEnabled || autoWebSearchEnabled || searchOfferedToModel),
      userMessage,
      userMessageObject,
      userParts
    };
  };

  // What is written while a reply is being made goes into that reply (reply-steering.js), made up as any message.
  replySteering.composeWith({
    compose: (options) => composeMessage(options),
    take() {
      const conversation = getActiveConversation();
      const refusal = videoRefusal(conversation, getUploadedFiles(), globalThis.document?.documentElement?.lang);
      if (refusal) {
        showNotification(refusal, 'warning');
        return null;
      }
      const { text, parts, isEmpty } = composeMessage();
      if (isEmpty) return null;
      const quoteReference = getQuoteReference();
      elements.messageInput.value = '';
      setUploadedFiles([]);
      clearQuoteReference();
      adjustTextareaHeight();
      renderFilePreviews();
      return {
        text, parts, quoteReference,
        // The words stay the draft of the chat until the reply has them (they are there again when the page is closed or the chat is changed meanwhile).
        taken: () => { if (conversation?.unsentMessage?.trim() === text) conversation.unsentMessage = ''; },
        isOpen: () => getActiveConversation() === conversation
      };
    },
    putBack({ parts, quoteReference = (parts || []).find((part) => part?.quoteReference)?.quoteReference || null }) {
      const files = filesOfParts(parts);
      if (files.length) {
        setUploadedFiles([...files, ...getUploadedFiles()]);
        renderFilePreviews();
      }
      if (quoteReference) globalThis.document?.dispatchEvent(new CustomEvent('noureon:quote-back', { detail: quoteReference }));
    }
  });

  return {
    buildUserParts,
    prepareSubmitResponse
  };
}
