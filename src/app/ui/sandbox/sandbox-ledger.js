// What an Advanced mode reply shows while it works, as a step list in the
// message (see ledger.js): the model thinking, Python being prepared, each
// run with its code, what it prints as it prints, and the files it made
// (pictures as thumbnails), then the files being finished. Fed by the events
// runSandboxReply reports.

import { OWN_STEP_KINDS, sandboxText, skippedFileText } from '../../runtime/sandbox/sandbox-texts.js';
import { createLedger, formatElapsed } from '../ledger/ledger.js';
import { createCodeCard } from './run-code-card.js';
import { createCredentialAskCards } from './credential-ask-card.js';
import { createNetAskCards } from './net-ask-card.js';
import { createLiveGroups } from './step-groups.js';
import { createSourceChips, mergeSources, putFirstSiteIcon, sourcesRowLabel } from '../../../shared/run-record/run-sources.js';
import { keepEndInView } from '../motion/collapse-motion.js';
import { fillThinkingText } from '../thinking/thinking-text.js';
import { saysSomething } from '../../../shared/run-record/thought-trail.js';
import { createThinkingBlock } from '../thinking/thinking-block.js';
import { spaceStepBody } from './space-step.js';
import { appendMiniRefs, markUsed, referencesLine, viewBody } from './picture-steps-view.js';

const MAX_OUTPUT_CHARS = 4000;
const MAX_CODE_CHARS = 6000;
const MAX_THOUGHT_CHARS = 12_000;
const IMAGE_TYPES = Object.freeze({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' });

const extensionOf = (name) => String(name || '').split('.').pop().toLowerCase();
const sizeText = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * `summary` puts all the steps under one line, "Working · Reading page: github.com ›  24s", which says what the work is at and
 * opens to the steps (`open`: it starts open). The steps are folded either way, newest too. Without it the steps are the list
 * itself (where this is inside a row of another list, such as the visual check's).
 */
export function createSandboxLedger({ document, host, before = null, language = 'zh-TW', summary = false, open = false, startedAt: workStartedAt = null, madeHere = false, onNetAnswer = null, onCredentialAnswer = null, onConnectorAnswer = null, onImageAnswer = null, onBrowserCancel = null, onBrowserLive = null, onBrowserAnswer = null, clock = () => Date.now() }) {
  const text = (key, values) => sandboxText(language, key, values);
  const outer = summary ? createLedger({ document, host, before }) : null;
  const line = outer ? outer.addRow(text('processWorking')) : null;
  line?.enableBody(open);
  // The line counts the time since the work began, not since it was drawn (a page that joined a reply under way draws it late).
  if (Number.isFinite(workStartedAt)) line?.setStartedAt(workStartedAt);
  const list = line ? createLedger({ document, host: line.body }) : createLedger({ document, host, before });
  // When the work began (a reply the server makes: when the server began it, the same on every page).
  let startedAt = Number.isFinite(workStartedAt) ? workStartedAt : Date.now();
  // The time an event happened at, when it is told later (`event.at`, in the clock of Date.now()).
  let eventAt = null;
  const now = () => eventAt ?? Date.now();
  // The line says which step the work is at, so the steps can stay folded.
  // What the work is at when no step of the list is running (the model thinking, with no step yet): set by the caller.
  let activityLabel = '';
  // What the work waits for (the person's answer, in a window): the line says it above everything else while it lasts.
  let waitingLabel = '';
  // The groups of a reply the model talks between (step-groups.js), once it has said something.
  let groups = null;
  // "Processed for 12s" for a reply with words among its steps (it did more than think), "Thought for 12s" for the others.
  const workedText = () => text(groups ? 'processedIn' : 'workedFor', { t: formatElapsed(now() - startedAt, { always: true }) });
  const syncLine = () => {
    groups?.sync();
    if (!line || line.state !== 'running') return;
    // With words between the steps, the step under way shows under them: the line only says that the work goes on.
    const doing = waitingLabel || (groups ? '' : list.current?.label || activityLabel);
    line.setLabel(doing ? `${text('processWorking')} · ${doing}` : text('processWorking'));
  };
  // The questions to the person (a site a tool reaches for, a login a tool needs, a tool of a connector): cards in the conversation, right under the line of the steps and
  // outside them (the steps are folded, and a question that waits for the person must be seen without opening anything). Without a line the steps are open, and the cards go in the list.
  let askHost = null;
  const askCardHost = () => {
    if (!outer) return list.list;
    if (!askHost) {
      askHost = document.createElement('div');
      askHost.className = 'ask-host';
      outer.element.after(askHost);
    }
    return askHost;
  };
  const urls = [];
  const steps = new Map();
  // The question about a site a CLI tool reaches for (only a reply with tools has one): the card is in the list, answered from the page.
  let currentStep = 0;
  let netCards = null;
  const askAboutSite = (event) => {
    netCards ||= createNetAskCards({ document, host: askCardHost(), language, onAnswer: onNetAnswer || (async () => ({ ok: false })), commandOf: () => steps.get(currentStep)?.command || '' });
    netCards.handle(event);
  };
  // The window that asks for the login a CLI tool needs (a reply with tools only): the card is in the list too.
  let credentialCards = null;
  const askForCredentials = (event) => {
    credentialCards ||= createCredentialAskCards({ document, host: askCardHost(), language, onAnswer: onCredentialAnswer || (async () => ({ ok: false })) });
    credentialCards.handle(event);
  };
  // The card is a file of its own (loaded when the first question comes); the events wait for it in the order they came.
  let connectorCards = null;
  const askAboutConnector = (event) => {
    connectorCards = (connectorCards || import('./connector-ask-card.js').then(({ createConnectorAskCards }) => createConnectorAskCards({ document, host: askCardHost(), language, onAnswer: onConnectorAnswer || (async () => ({ ok: false })) })))
      .then((cards) => {
        cards.handle(event);
        // While the question waits, the line of the list says so (above everything else).
        waitingLabel = event.event === 'ask' ? cards.waitingText(event) : '';
        syncLine();
        return cards;
      });
    connectorCards.catch(() => {});
  };
  // The browser the model works: one card in the conversation under the line of the steps (browser-card.js), loaded when the first event comes.
  let browserCard = null;
  let liveConnection = null;
  let liveSession = '';
  let apart = false;
  // The browser was ended (the cross of the card): the card lets go of its screen at once, the host counts the viewers.
  const stopLive = () => {
    const before = liveConnection;
    liveConnection = null;
    before?.then((connection) => connection?.stop?.()).catch(() => {});
  };
  // The person's own browser (the extension): its steps are rows like any other, and only its questions come here.
  let ownAsks = null;
  const ownBrowserAsk = (event) => {
    ownAsks ||= import('./own-browser-asks.js').then(({ createOwnBrowserAsks }) => createOwnBrowserAsks({ document, host: askCardHost(), language, onAnswer: onBrowserAnswer }));
    ownAsks.then((asks) => asks.handle(event)).catch(() => {});
  };
  const browserEvent = (event) => {
    if (event.own) { ownBrowserAsk(event); return; }
    if (event.event === 'ended') stopLive();
    browserCard = (browserCard || import('./browser-card.js').then(({ createBrowserCard }) => createBrowserCard({ document, host: askCardHost(), language, onCancel: () => { stopLive(); onBrowserCancel?.(); }, onAnswer: onBrowserAnswer, enter: true })));
    // The browser is worked by another model beside the talk: the card follows that work from here (its screen, when it is joined already, goes with it).
    if (event.event === 'apart') {
      apart = true;
      const screen = liveConnection && { sessionId: liveSession, connection: liveConnection };
      void Promise.all([browserCard, import('./browser-keep.js')]).then(([card, { followInCard }]) => followInCard({ card, runId: event.run, document, conversationId: event.conversationId, tasks: event.tasks, screen })).catch(() => {});
      return;
    }
    // The live screen is not a step: the page connects to it (what the connector does is up to the owner of the reply).
    // The same screen may be told again (the page joined the reply again, or a step failed and the next one says where the screen is): the card has one connection to it, and the one before is let go
    // first. (Each one the host counts: three at once, and the next are refused.)
    if (event.event === 'live' || event.event === 'warm') {
      // (The work tells where its screen is: a browser that got ready after the work was given away was joined twice, and the end of this reply took the picture off the card.)
      if (apart) return;
      // (What an earlier message still showed as the person's own browser is over: the model works it again.)
      void import('./browser-keep.js').then(({ letGoOfKept }) => letGoOfKept()).catch(() => {});
      const before = liveConnection;
      liveSession = event.sessionId;
      liveConnection = browserCard.then(async (card) => {
        // `warm`: the browser is ready before the model uses it: the screen is joined out of sight, and the card shows with the first step.
        if (event.event === 'warm') card.prepare?.();
        await before?.then((connection) => connection?.stop?.()).catch(() => {});
        return onBrowserLive?.(card, event.sessionId);
      }).catch(() => null);
      return;
    }
    browserCard.then((card) => card.handle(event)).catch(() => {});
  };
  // The picture the text model draws (generate_image): a row that runs while the picture is made, and the card that asks first when the person has not allowed it for good.
  let imageCards = null;
  let pickCards = null;
  let imageRow = null;
  // The rows of looking, so that the pictures used afterwards can be outlined in them.
  const lookBodies = [];
  const usePictures = (refs) => lookBodies.forEach((body) => markUsed(body, refs, language));
  const askAboutImage = (event) => {
    imageCards = (imageCards || import('./image-ask-card.js').then(({ createImageAskCards }) => createImageAskCards({ document, host: askCardHost(), language, onAnswer: onImageAnswer || (async () => ({ ok: false })) })))
      .then((cards) => {
        cards.handle(event);
        waitingLabel = event.event === 'ask' ? cards.waitingText(event) : '';
        syncLine();
        return cards;
      });
    imageCards.catch(() => {});
  };
  // The small card that asks which picture is meant (the model is not sure): a file of its own, like the card above.
  const askWhichPicture = (event) => {
    pickCards = (pickCards || import('./image-pick-card.js').then(({ createImagePickCards }) => createImagePickCards({ document, host: askCardHost(), language, onAnswer: onImageAnswer || (async () => ({ ok: false })), onPicked: (ref) => usePictures([ref]) })))
      .then((cards) => {
        cards.handle(event);
        waitingLabel = event.event === 'ask' ? cards.waitingText(event) : '';
        syncLine();
        return cards;
      });
    pickCards.catch(() => {});
  };
  const imageEvent = (event) => {
    if (event.kind === 'pick' && (event.event === 'ask' || event.event === 'answer')) {
      askWhichPicture(event);
      return;
    }
    // The picture model is being asked: the wait for the picture is the reply's own (draw-stage.js); the row goes on running.
    if (event.event === 'drawing') return;
    if (event.event === 'refs') {
      // The pictures the drawing starts from, each with "not this one", under the row while the question waits and the picture is drawn.
      const running = imageRow && list.rows.includes(imageRow) && imageRow.state === 'running' ? imageRow : null;
      if (!running || !event.references?.length) return;
      running.refsLine?.remove();
      running.refsLine = referencesLine(document, event.references, language, async (index, button) => {
        let sent = { ok: false };
        try {
          sent = await (onImageAnswer || (async () => ({ ok: false })))({ id: event.id, decision: `not:${index}` });
        } catch {
          sent = { ok: false };
        }
        // Too late (the picture is made, or the question was answered): there is nothing to say any more.
        if (!sent?.ok || sent.answered === false) button.remove();
      });
      running.node.after(running.refsLine);
      return;
    }
    if (event.event === 'start') {
      imageRow = begin(event.label, { kind: 'image' });
      // What it is drawn from was looked at before: those pictures are the ones used.
      if (Array.isArray(event.references) && event.references.length) usePictures(event.references);
      return;
    }
    if (event.event === 'ask') {
      askAboutImage(event);
      return;
    }
    const row = imageRow && list.rows.includes(imageRow) && imageRow.state === 'running' ? imageRow : null;
    if (event.event === 'answer') {
      askAboutImage(event);
      // A refusal (or no answer) ends the drawing: the row says so.
      if (row && event.answer !== 'once' && event.answer !== 'always') {
        row.refsLine?.remove();
        row.setLabel(text(String(event.answer).startsWith('not:') ? 'imageNotThisDone' : event.answer === 'timeout' ? 'imageTimedOut' : event.answer === 'cancel' ? 'imageStopped' : 'imageRefused'));
        row.finish('done');
      }
      return;
    }
    if (!row) return;
    // The picture is made, or it will not be: it is too late to say "not this one".
    row.refsLine?.remove();
    row.setLabel(event.label || row.label);
    if (event.event === 'done' && event.kind === 'view' && event.shown?.length) {
      // The row opens to what the model thought and the pictures it saw.
      const body = viewBody(document, { reason: event.reason || '', shown: event.shown, used: [] }, language);
      row.body.append(body);
      row.enableBody(false);
      lookBodies.push(body);
    } else if (event.event === 'done' && Array.isArray(event.references)) {
      appendMiniRefs(document, row.node.querySelector('.ledger-label'), event.references);
    }
    row.finish(event.event === 'failed' ? 'failed' : 'done');
  };
  const create = (name, className, content) => {
    const node = document.createElement(name);
    node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };

  // Ends the row in progress; rows that name what they did say so in the past.
  const endCurrent = (state = 'done') => {
    const row = list.current;
    if (!row) return;
    // A stretch of thinking says how long it was.
    if (row === stretch?.row) {
      stretch.collapse(null, { keepOpen: true });
      return;
    }
    // A row that only said the model was writing (and no step or answer came of it) goes.
    if (row.draft) {
      row.discard();
      return;
    }
    // A round the model gave no thinking for has nothing to open: a row that says "finished thinking" and does not open is no use, so it goes.
    if (row.round && !row.thought) {
      row.discard();
      return;
    }
    if (row.doneLabel) row.setLabel(row.doneLabel);
    row.finish(state);
  };
  const begin = (label, options) => {
    endCurrent();
    list.foldFinished();
    return list.addRow(label, options);
  };
  // The model is writing what it will call and no row is running (words it wrote before ended the thinking's): a row says so, and
  // shows the code as it comes. It goes when the step it was for starts.
  const beginDraft = (label, kind = '') => {
    const row = begin(label, kind ? { kind } : { body: true, kind: 'thought' });
    row.draft = true;
    return row;
  };

  // A stretch of thinking between two things the model did (a reply without Python): a line of its own, in its place among the rows.
  let stretch = null;
  const thinking = () => (stretch && stretch.row === list.current ? stretch : null);
  const addStretch = ({ text: chunk, kind, label }) => {
    if (!chunk) return;
    if (!thinking()) {
      endCurrent();
      list.foldFinished();
      stretch = createThinkingBlock({ document, list, language, now: () => eventAt ?? clock(), ...(label ? { label } : {}) });
    }
    stretch.add(chunk, kind);
  };

  // The model's thinking, as it streams, in the row of the round it belongs to.
  const addThought = ({ text: chunk }) => {
    const row = list.current;
    if (!row || !chunk) return;
    row.thoughtText = ((row.thoughtText || '') + chunk).slice(-MAX_THOUGHT_CHARS);
    // (Nothing to read yet, a quote mark or blanks: no body for the row, so it goes if that is all there ever is.)
    if (!row.thought && !saysSomething(row.thoughtText)) return;
    if (!row.thought) {
      row.thought = create('div', 'ledger-thought');
      row.body.append(row.thought);
      // The thinking is there to open when wanted, not opened for the reader while it streams.
      row.enableBody(false);
    }
    // Reading further up is never pulled down to the newest line.
    keepEndInView(row.thought, () => fillThinkingText(document, row.thought, row.thoughtText));
  };

  // The code as the model writes it (before it runs).
  const addCode = ({ text: source }) => {
    if (!source) return;
    const row = list.current || beginDraft(text('sandboxWriting'));
    if (!row.writing) {
      row.writing = create('pre', 'ledger-code');
      row.body.append(row.writing);
      row.enableBody(false);
    }
    keepEndInView(row.writing, () => { row.writing.textContent = source.length > MAX_CODE_CHARS ? `${source.slice(0, MAX_CODE_CHARS)}\n…` : source; });
  };

  const startStep = ({ n, title, code, command }) => {
    // The run shows the code itself; the draft in the thinking row goes.
    list.current?.writing?.remove();
    const running = title ? text('sandboxRunning', { n, title }) : text('sandboxRunningUntitled', { n });
    const row = begin(running, { body: true, kind: 'code' });
    row.doneLabel = title ? text('ledgerRan', { n, title }) : text('ledgerRanUntitled', { n });
    row.enableBody(false);
    const source = code.length > MAX_CODE_CHARS ? `${code.slice(0, MAX_CODE_CHARS)}\n…` : code;
    const output = create('pre', 'ledger-output');
    output.hidden = true;
    const files = create('div', 'ledger-files');
    files.hidden = true;
    row.body.append(createCodeCard(document, source, language, { shell: Boolean(command) }), output, files);
    steps.set(n, { row, output, files, written: '', command: command ? code : '' });
    currentStep = n;
  };

  const addOutput = ({ n, stream, text: chunk }) => {
    const step = steps.get(n);
    if (!step) return;
    step.row.setDetail('');
    step.written = (step.written + chunk).slice(-MAX_OUTPUT_CHARS);
    step.output.hidden = false;
    step.output.classList.toggle('is-error', stream === 'stderr');
    keepEndInView(step.output, () => { step.output.textContent = step.written; });
  };

  const addFile = (step, file) => {
    const kind = IMAGE_TYPES[extensionOf(file.name)];
    const view = document.defaultView;
    if (kind && file.bytes?.length) {
      const url = view.URL.createObjectURL(new view.Blob([file.bytes], { type: kind }));
      urls.push(url);
      const figure = create('figure', 'ledger-file ledger-file-image');
      const image = document.createElement('img');
      image.src = url;
      image.alt = file.name;
      figure.append(image, create('figcaption', 'ledger-file-name', file.name));
      step.files.append(figure);
    } else {
      const chip = create('div', 'ledger-file ledger-file-chip');
      chip.append(
        create('span', 'ledger-file-type', extensionOf(file.name).toUpperCase().slice(0, 5) || 'FILE'),
        create('span', 'ledger-file-name', file.name),
        create('span', 'ledger-file-size', sizeText(file.size || file.bytes?.length || 0))
      );
      step.files.append(chip);
    }
    step.files.hidden = false;
  };

  const endStep = ({ n, ok, error, files, skipped = [] }) => {
    const step = steps.get(n);
    if (!step) return;
    if (error) {
      step.output.hidden = false;
      step.output.classList.add('is-error');
      step.output.textContent = `${step.written ? `${step.written}\n` : ''}${String(error).slice(-1200)}`;
    }
    files.forEach((file) => addFile(step, file));
    // A file that was made but is not offered (too large, no room in the cloud space) is said, so it does not look like a file that went missing.
    for (const file of skipped) step.row.body.append(create('p', 'sandbox-run-note is-skipped', skippedFileText(language, file)));
    step.row.setDetail('');
    step.row.setLabel(step.row.doneLabel);
    step.row.finish(ok ? 'done' : 'failed');
  };

  // A web search that runs before the model: a row in progress, which becomes the finished, folded row that opens
  // to the pages it found (or goes, if it found none).
  const startSearch = ({ label, doneLabel }) => {
    const row = begin(label, { body: !doneLabel, kind: 'search' });
    row.searching = true;
    // A search or a page the model asked for by itself stays as a row of its own, with the pages it gave back (searchOnce below); the ones before the model do not.
    if (doneLabel) row.callLabel = doneLabel;
  };
  // The sites a reply looked at are one row however many searches and pages that took: the row of the first grows, and the
  // rows of the calls after it are only there while they run.
  let webRow = null;
  let webSources = [];
  const addSources = ({ sources }) => {
    const searching = list.current?.searching ? list.current : null;
    if (searching?.callLabel) {
      // The call's own row: its words in the past, and the pages it gave back to open (a call that found none says so by having nothing to open).
      const found = mergeSources(sources || []);
      searching.setLabel(searching.callLabel);
      searching.searching = false;
      if (found.length) {
        searching.body.append(createSourceChips(document, found));
        putFirstSiteIcon(document, searching.node, found);
        searching.enableBody(false);
      }
      searching.finish('done');
      webSources = mergeSources(webSources, sources || []);
      return;
    }
    const all = mergeSources(webSources, sources || []);
    if (!all.length) {
      searching?.discard();
      return;
    }
    const label = sourcesRowLabel(language, all);
    if (webRow) {
      searching?.discard();
      webRow.setLabel(label);
      webRow.body.replaceChildren(createSourceChips(document, all));
    } else {
      const row = searching || begin(label, { body: true, kind: 'search' });
      if (searching) row.setLabel(label);
      row.body.append(createSourceChips(document, all));
      putFirstSiteIcon(document, row.node, all);
      row.enableBody(false);
      row.searching = false;
      row.finish('done');
      webRow = row;
    }
    webSources = all;
  };

  // A connector is one row however many calls the reply makes to it ("Using connector: GitHub"): the first call makes the row, the next ones make it run again.
  const connectorRows = new Map();
  const connectorCall = ({ connector, label }) => {
    const key = String(connector || label);
    const row = connectorRows.get(key);
    if (row && list.rows.includes(row)) {
      if (list.current === row) return;
      if (row.node.closest('.step-group')) {
        // Its row is folded among earlier steps: this call shows while it runs (the saved reply keeps one row for the connector).
        begin(label, { kind: 'connector' }).draft = true;
        return;
      }
      endCurrent();
      row.resume({ own: true });
      return;
    }
    connectorRows.set(key, begin(label, { kind: 'connector' }));
  };

  // Words the model wrote before a call (it was asked to put that in the call's note) were taken for the answer, and the
  // line said the work was over. When more work follows, the line goes back to running.
  let answered = false;
  // The line was folded because the answer is being written. Words that turn out to have been a line between steps (the model wrote them as text, not in its
  // call) open it again, and it is then left open until the reply ends: a list that opens and shuts at every step is worse than one that stays open.
  let foldedForAnswer = false;
  let wroteBetween = false;
  // The work is in the person's own browser (the side panel of the extension): the steps are what is looked at there, and the models say as text what they go on to do. So the list folds only when the words are
  // more than such a line (`long`): folded at the first word it was gone and back again at every line (Allen's recording of 2027-01-02).
  let ownWork = false;
  const handle = (event) => {
      if (event.type === 'answer-words') {
        if (!wroteBetween && (!ownWork || event.long) && line && line.state === 'running' && line.isOpen) {
          line.setOpen(false);
          foldedForAnswer = true;
        }
        return;
      }
      // (A line said in a call has no letters to take out of the answer.)
      if (event.type === 'note' && event.chars > 0 && foldedForAnswer) {
        foldedForAnswer = false;
        wroteBetween = true;
        line?.setOpen(true);
      }
      if (answered && ['round', 'searching', 'step', 'skill', 'connector', 'browser', 'image', 'memory'].includes(event.type)) {
        answered = false;
        if (line && line.state !== 'running') {
          line.resume();
          line.node.classList.remove('is-quiet');
        }
      }
      if (event.type === 'tool-end') {
        // The skill or memory call has its answer: its row is over now, not when the next thing begins (the model's thinking after it is not the call's time).
        if (['skill', 'memory-recall', 'memory-review', 'memory-write'].includes(list.current?.node?.dataset?.kind)) {
          // A memory search says what it found once it is answered.
          const row = list.current;
          if (event.label) row.doneLabel = event.label;
          const shown = event.detail ? spaceStepBody(document, event.detail, language) : [];
          if (shown.length) { row.body.append(...shown); row.enableBody(false); }
          endCurrent();
        }
      } else if (event.type === 'skill' || event.type === 'memory') {
        // The model loads a skill, or looks up or writes the memory: a row of its own (its own icon), over when the call has its answer.
        // (The steps in the person's own browser are to be seen as they are done: the list stands open.)
        // Of the steps since the last words the one that runs is seen, as after words.
        if (OWN_STEP_KINDS[event.key] && !ownWork) {
          ownWork = true;
          groups ||= createLiveGroups(document, list, language);
          groups.begin();
          if (line && !line.node.classList.contains('is-grouped')) { line.node.classList.add('is-grouped'); line.setOpen(true); }
        }
        // (The row that said the model was writing this very call goes on as its row: one clock for the whole of it.)
        if (list.current?.draft && list.current.label === event.label) list.current.draft = false; else begin(event.label, { kind: { memorySearching: 'memory-recall', memoryReviewing: 'memory-review', memoryWriting: 'memory-write' }[event.key] || OWN_STEP_KINDS[event.key] || 'skill' });
      } else if (event.type === 'step-shot') {
        // What the person's own page looked like after the step: the name of the picture, which the side panel of their computer has (ui/side-panel/step-pages.js).
        const row = list.current?.node;
        if (row?.dataset.kind?.startsWith('own-') && /^[0-9a-f-]{36}$/.test(event.shot)) row.dataset.shot = event.shot;
      } else if (event.type === 'connector') {
        // The model uses a connector: a row of its own (the call), and the card that asks when the person set the tool to ask.
        if (event.event === 'call') connectorCall(event);
        else askAboutConnector(event);
      } else if (event.type === 'browser') {
        browserEvent(event);
      } else if (event.type === 'image') {
        imageEvent(event);
      } else if (event.type === 'searching') {
        startSearch(event);
      } else if (event.type === 'sources') {
        addSources(event);
      } else if (event.type === 'note') {
        // What the model said before it goes on: the words stand here, and what was done since the words before is one line.
        endCurrent();
        list.foldFinished();
        const first = !line?.node.classList.contains('is-grouped');
        groups ||= createLiveGroups(document, list, language);
        groups.note(event.text);
        // The words are to be read, so the list opens (once: a reader who shuts it again is left be).
        if (first) {
          line?.node.classList.add('is-grouped');
          line?.setOpen(true);
        }
      } else if (event.type === 'note-back') {
        groups?.noteBack();
      } else if (event.type === 'round') {
        const row = begin(event.label, { kind: 'thought' });
        row.doneLabel = event.doneLabel;
        row.round = true;
      } else if (event.type === 'stopped') {
        // The person pressed Stop: the row that ran and the line are over; nothing folds, nothing jumps.
        endCurrent();
        answered = true;
        if (line) {
          line.setLabel(workedText());
          line.finish('done');
          line.node.classList.add('is-quiet');
        }
      } else if (event.type === 'answering' || event.type === 'answered') {
        // Writing the answer is not thinking: that row is over and folds.
        if (event.type === 'answering') {
          endCurrent();
          list.foldFinished();
          // The words of the answer have begun: the whole list folds into its line (with the ease of a row, the page held still), also one the
          // reader opened. The line says what is being done, and a tap opens it again. (Words said between steps may be on screen: then only the
          // words known to be the last fold it.)
          if (!groups || !event.more) {
            groups?.end();
            line?.setOpen(false);
          }
        } else {
          // The answer was the last words: a row that said the model was writing a call (it was only quiet a while) goes.
          if (list.current?.draft) list.current.discard();
          if (groups) {
            groups.end();
            line?.setOpen(false);
          }
        }
        // A round that could still call a tool may be followed by more work: the line says it is over only when the answer is known to be
        // the last (`answered`), not while the model may yet write the code of its next step.
        if (!event.more) {
          answered = true;
          browserCard?.then((card) => card.complete()).catch(() => {});
        }
        if (line && !event.more) {
          // The line becomes what the saved reply shows once the answer is written: "Thought for 12s · Searched 5 sites".
          line.setLabel([
            workedText(),
            webSources.length ? sourcesRowLabel(language, webSources) : '',
            madeHere ? text('madeHere') : ''
          ].filter(Boolean).join(' · '));
          line.finish('done');
          line.node.classList.add('is-quiet');
        }
      } else if (event.type === 'stretch') {
        addStretch(event);
      } else if (event.type === 'thought-end') {
        thinking()?.collapse(event.ms ?? null, { keepOpen: true });
      } else if (event.type === 'aim') {
        thinking()?.setLabel(event.label);
      } else if (event.type === 'writing') {
        // The thinking is over and the model is writing what it will call: the line says so.
        if (thinking()) endCurrent();
        if (list.current) list.current.setLabel(event.label);
        else beginDraft(event.label, event.kind);
      } else if (event.type === 'prepare') {
        list.current?.setDetail(event.text);
      } else if (event.type === 'finishing') {
        begin(event.label, { kind: 'file' });
      } else if (event.type === 'thinking') {
        addThought(event);
      } else if (event.type === 'code') {
        addCode(event);
      } else if (event.type === 'step') {
        startStep(event);
      } else if (event.type === 'output') {
        addOutput(event);
      } else if (event.type === 'step-end') {
        endStep(event);
      } else if (event.type === 'net') {
        askAboutSite(event);
      } else if (event.type === 'credential') {
        waitingLabel = event.event === 'ask' ? text('sandboxCredentialWaiting', { tool: event.tool?.name || '' }) : '';
        askForCredentials(event);
      }
  };

  return {
    /** The words of the answer have begun (the server's reply): the work in the browser is over, so its card says "done" now and not when the last word is written. */
    browserDone() { browserCard?.then((card) => card.complete()).catch(() => {}); },
    /** The reply's clock was set back (time spent waiting for the person is not counted): the time shown at the end follows. */
    setStartedAt(ms) {
      if (!Number.isFinite(ms)) return;
      // The clock moved forward: the work waited for the person, and the rows that are running did not run meanwhile (a small move is only the clocks differing).
      if (ms - startedAt > 1000) list.shiftRunning(ms - startedAt);
      startedAt = ms;
      // The line that is running says the same time as the one at the end.
      line?.setStartedAt(ms);
    },
    event(event) {
      eventAt = Number.isFinite(event?.at) ? event.at : null;
      list.happenedAt(eventAt);
      outer?.happenedAt(eventAt);
      try {
        handle(event);
      } finally {
        eventAt = null;
        list.happenedAt(null);
        outer?.happenedAt(null);
      }
      syncLine();
    },
    // Where something else can put its own rows under the line (the model's thinking), above the steps; null without a line.
    get body() { return line ? line.body : null; },
    get stepsElement() { return list.element; },
    // What the work is at while no step runs, "" when it is at nothing in particular.
    activity(label) {
      if (activityLabel === label) return;
      activityLabel = label;
      syncLine();
    },
    // The status line for callers that only have text (the visual check's redo).
    detail(status) { list.current?.setDetail(status); },
    remove() {
      // Each list has its own clock: both are stopped.
      list.remove();
      outer?.remove();
      // The live screen of the browser card is let go with it (a card made afterwards, when the page joins the reply again, connects to it afresh).
      // The person holds the browser: the card goes on in the saved message (browser-keep.js).
      const connection = liveConnection;
      browserCard?.then(async (card) => {
        if (card.held) return (await import('./browser-keep.js')).keepCard({ card, connection, startedAt });
        card.dispose?.();
        return connection?.then((live) => live?.stop?.());
      }).catch(() => {});
      askHost?.remove();
      urls.forEach((url) => document.defaultView.URL.revokeObjectURL(url));
    }
  };
}
