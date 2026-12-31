// The small judgements made while a message is sent, asked of OpenRouter's Decisions API (a model that does not write an answer: it
// answers typed questions about what it is given, here with a probability for each yes-or-no question). Four questions are put in one call:
//   search  does the message need facts of today from the web?
//   file    does the person want a file (or a change to the file just made)?
//   chart   would the answer be best shown with a chart?
//   tool    does the request need one of the command tools the model may use by itself?
//   url     (only when the message holds a web address) does what is asked need the page at that address to be opened and read?
//   exact   (only when the recall of past conversations is on) does the person want something from an earlier conversation back as it was?
//   verbatim (same) ... and copied back word for word?
//   app     (only when the person has chosen short answers) would something to use or to play with inside the answer serve them best?
//   browser (only when the browser agent could be switched on for the chat) does the person ask for a real web browser to be used for them (browser-agent-menu.js turns it on for the chat)?
//   space   (only when one could be made in the chat) does the person want a space: a page or small app of their own that stays, made or changed (runtime/spaces/space-intent.js)?
//   svg     does the person want a vector picture drawn (the model of the chat then writes it as an SVG, shown as a picture: images/svg-chat-route.js)?
// What each answer is used for is in decision-use.js. Nothing here may stop a message: a missing key, a slow or failed call, an unexpected
// reply all give `null`, and the page then does what it did before this existed (the word lists of auto-web-search.js and file-intent.js).
//
// The endpoint of OpenRouter is its alpha API (/api/alpha/decisions; Google's own is in decision-model-list.js): it may change, so everything about it is in this file and that one, and a call that fails twice
// in a row switches the judgements off for a while instead of making every message wait for a timeout.

import { DECISION_THRESHOLD, verdictOf } from './decision-store.js';
import { buildImageDecisionRequest, parseImageDecisionResponse } from './image-decisions.js';
import { DECISION_PROVIDERS, decisionModelOf } from './decision-model-list.js';

export { DECISION_THRESHOLD, verdictOf };

export const DECISION_URL = DECISION_PROVIDERS.openrouter.url;
export const DECISION_MODEL = 'typesafe/jev-1.16';
/** A call that takes longer is given up (the message goes on with the word lists). 1.5 s since 2026-12-25: at 1 s about half of the calls of a phone were given up a moment too soon. */
export const DECISION_TIMEOUT_MS = 1500;
/** After this many failures in a row no call is made for DECISION_PAUSE_MS. */
export const DECISION_FAILURES_BEFORE_PAUSE = 2;
export const DECISION_PAUSE_MS = 10 * 60 * 1000;

const MESSAGE_CHARS = 1500;
// The judge reads a few messages back, not only the last two: "use the browser" or "look at it on Twitter" is understood from what came before it (Allen, 2026-11-20).
const EARLIER_MESSAGES = 6;
const EARLIER_CHARS = 300;

export const DECISION_QUESTIONS = Object.freeze({
  search: 'The latest message needs up-to-date facts from the web: news, today\'s weather, prices, scores, recent events, anything that may have changed after a language model was trained. It does not if the model\'s own knowledge or the conversation is enough, if the person says not to search the web or the internet (in any language: 不要用連網搜尋, don\'t search the web, sans chercher sur le web), or if the person asks for a real web browser to be used, or for a named site or app to be opened (open Twitter and see what is new, 打開推特看看有什麼新聞): the browser does the looking.',
  file: 'The person wants a file made for them to download or keep (a document, spreadsheet, presentation, PDF, CSV, JSON, calendar or subtitle file, an image saved as a file...), or asks to change a file that was just made in the conversation.',
  chart: 'The answer would be best shown with a chart: the message asks for a chart or a graph, or it gives or asks for numbers that are compared, followed over time or split into shares.',
  tool: 'The request needs one of the command-line tools listed under "Tools available" to be run, for example to convert, process, download or inspect files. Ordinary questions, writing and explaining do not.',
  url: 'What the person asks needs the page at a web address in the message to be opened and read: to summarise it, answer from it, check it, translate it or compare it. It does not if the address is only an example, part of code or of a text being discussed, or something to copy, format or fix, or if the person says to use a browser or the browser agent (the browser opens the address and works the page itself, whatever else the message asks it to do there).',
  exact: 'The person asks to get something back from an earlier conversation as it was: the same recipe, document, answer, code or list again, in full or unchanged (not a new answer about the same topic).',
  verbatim: 'The person wants a text from an earlier conversation copied back word for word, in its original wording, with nothing rewritten.',
  browser: 'The person wants something done on a live website, the way a person does it in a browser: log in, look at a feed, timeline, profile or the posts of a person on a social network (X or Twitter, Instagram, Facebook, Threads, Reddit, YouTube), use a page that is behind a login, work a web app, fill in a form, book, buy, compare offers, or collect results from several sites. Looking at what a person or a site has posted lately normally needs the real page, because a search engine does not show the real feed. Read the whole conversation, not only the latest message: a short message such as "look at it on Twitter", "use the browser", "open it so I can watch", "do it", "try again" counts when the earlier messages show that they want a site opened and worked, for example they just asked to log in or to see a page on the screen, or the assistant only searched and they ask for it again. Opening a named site or app and looking at what is there always counts, also when what they want to see there is news (open Twitter and see what is new, 打開推特看看有啥新聞, 去 YouTube 看看). It always does when they say to use or open a browser or the browser agent (瀏覽器, 瀏覽器代理, navigateur, браузер, navegador), even if the message holds an address to open, and when they want a browser opened or kept open to use it by themselves (開著瀏覽器給我用, keep a browser open for me). It does not if they only mention or ask about a browser, ask something that needs no website, only want facts that a web search or one page at an address gives (news, prices, a definition) without naming a site to open, or want a page at an address read, summarised, translated or checked. It does not when they ask about what they have in this app itself: how much cloud storage, credit or quota is left, their files, chats, projects or settings. When they want a page, an app or a space of their own made (創一個空間讓我看…, make me a dashboard), it counts only if what it is to show can be had in no other way than by working a named website behind a login; public facts, prices, weather and what they have in this app do not need it.',
  app: 'The person wants, or would clearly be served best by, something to use inside the answer instead of text to read: a calculator, a timer, a quiz or flash cards, a game, a planner or tracker to fill in, a simulation or an interactive picture of how something works.',
  space: 'The person wants a page or a small app of their own made for them, one that stays and is opened again; here it is called a space (空間, 空间, espace, пространство, espacio): "make me a space / an app / a dashboard / a tracker / a page for ...", "創一個空間讓我看...", "一個...的空間". Or they want one that was made in this conversation changed, added to, put right or taken back. Or the latest message only says more about such a wish from just before that was not carried out yet. It does not when the word means room (a disk that is full, a flat, the universe), when they ask what spaces are, or when they want a file, a text or code to copy.',
  svg: 'The person asks for a vector picture to be drawn: an SVG, a vector graphic, an icon, a logo or an illustration drawn in scalable lines and shapes (向量圖, 矢量圖, SVG, une image vectorielle, векторная графика, un gráfico vectorial), or to redraw an attached picture as one. A chart, a diagram of code, or a question about SVG does not count.'
});

const HAS_ADDRESS = /https?:\/\/\S+/i;

const clip = (text, length) => {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > length ? `${value.slice(0, length)}…` : value;
};

const textOf = (message) => (message?.parts || [])
  .filter((part) => typeof part?.text === 'string' && part.text)
  .map((part) => part.text)
  .join(' ');

/**
 * The request for one message. `history` is the conversation so far (messages with parts); `tools` is the command tools the model may use by itself
 * ([{ name, description }]); the tool question is only asked when there are some, the address question only when the message holds an address, and the
 * two about earlier conversations only when `historyRecall` is on.
 */
export function buildDecisionRequest({ message, history = [], tools = [], hasAttachment = false, conversationHasFile = false, historyRecall = false, browserCandidate = false, appCandidate = false, spaceCandidate = false, spaces = [], model = DECISION_MODEL } = {}) {
  const latest = clip(message, MESSAGE_CHARS);
  if (!latest) return null;
  const state = [`Latest message: ${latest}`];
  const earlier = (Array.isArray(history) ? history : []).filter((entry) => textOf(entry)).slice(-EARLIER_MESSAGES);
  if (earlier.length) {
    state.push(`Earlier in the conversation:\n${earlier.map((entry) => `${entry.role === 'model' ? 'Assistant' : 'Person'}: ${clip(textOf(entry), EARLIER_CHARS)}`).join('\n')}`);
  }
  state.push(`Files attached to the latest message: ${hasAttachment ? 'yes' : 'no'}. Files already in the conversation: ${conversationHasFile ? 'yes' : 'no'}.`);
  const questions = {
    search: { type: 'noul', instructions: DECISION_QUESTIONS.search },
    file: { type: 'noul', instructions: DECISION_QUESTIONS.file },
    chart: { type: 'noul', instructions: DECISION_QUESTIONS.chart },
    svg: { type: 'noul', instructions: DECISION_QUESTIONS.svg }
  };
  if (spaceCandidate) {
    if (spaces.length) state.push(`Spaces made in this conversation: ${spaces.slice(-5).map((name) => `"${clip(name, 60)}"`).join(', ')}.`);
    questions.space = { type: 'noul', instructions: DECISION_QUESTIONS.space };
  }
  if (appCandidate) questions.app = { type: 'noul', instructions: DECISION_QUESTIONS.app };
  if (browserCandidate) questions.browser = { type: 'noul', instructions: DECISION_QUESTIONS.browser };
  if (HAS_ADDRESS.test(latest)) questions.url = { type: 'noul', instructions: DECISION_QUESTIONS.url };
  if (historyRecall) {
    questions.exact = { type: 'noul', instructions: DECISION_QUESTIONS.exact };
    questions.verbatim = { type: 'noul', instructions: DECISION_QUESTIONS.verbatim };
  }
  const toolList = (Array.isArray(tools) ? tools : []).filter((tool) => tool?.name);
  if (toolList.length) {
    state.push(`Tools available:\n${toolList.map((tool) => `- ${clip(tool.name, 60)}${tool.description ? `: ${clip(tool.description, 160)}` : ''}`).join('\n')}`);
    questions.tool = { type: 'noul', instructions: DECISION_QUESTIONS.tool };
  }
  return { model, state, questions };
}

const probability = (answer) => {
  const value = Number(answer?.noul);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
};

/** The answers of a reply as { search, file, chart, tool, url, exact, verbatim, svg, app, browser, space } (a number from 0 to 1, or null for a question not asked or not answered), or null when there are none. */
export function parseDecisionResponse(body) {
  const answers = body?.answers;
  if (!answers || typeof answers !== 'object') return null;
  const result = {
    search: probability(answers.search), file: probability(answers.file), chart: probability(answers.chart), tool: probability(answers.tool),
    url: probability(answers.url), exact: probability(answers.exact), verbatim: probability(answers.verbatim), svg: probability(answers.svg), app: probability(answers.app), browser: probability(answers.browser), space: probability(answers.space)
  };
  return Object.values(result).some((value) => value !== null) ? result : null;
}

export function createDecisionService({
  fetchImpl = (...args) => globalThis.fetch(...args),
  getApiKey = () => '',
  // The decision model chosen in the settings (decision-models.js); the key asked for is the one of its provider.
  getModel = () => DECISION_MODEL,
  now = () => Date.now(),
  setTimer = (callback, ms) => setTimeout(callback, ms),
  clearTimer = (id) => clearTimeout(id),
  logger = null
} = {}) {
  let failures = 0;
  let pausedUntil = 0;

  const fail = (reason) => {
    failures += 1;
    if (failures >= DECISION_FAILURES_BEFORE_PAUSE) {
      pausedUntil = now() + DECISION_PAUSE_MS;
      failures = 0;
      logger?.warn?.('The judgements of the Decisions API are paused for a while after repeated failures.', reason);
    }
    return null;
  };

  /** The answers for one request (built by `build`, read by `parse`), or null. Never rejects. */
  const ask = async (build, parse, input = {}, { signal, timeoutMs = DECISION_TIMEOUT_MS } = {}) => {
    try {
      const chosen = decisionModelOf(getModel());
      const apiKey = String(getApiKey(chosen.provider) || '').trim();
      if (!apiKey || now() < pausedUntil) return null;
      const request = build({ ...input, model: chosen.id });
      if (!request) return null;
      const provider = DECISION_PROVIDERS[chosen.provider];
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (signal?.aborted) return null;
      signal?.addEventListener?.('abort', abort, { once: true });
      const timer = setTimer(abort, timeoutMs);
      try {
        const response = await fetchImpl(provider.url, {
          method: 'POST',
          headers: { ...provider.headers(apiKey), 'Content-Type': 'application/json' },
          body: JSON.stringify(provider.body(request)),
          signal: controller.signal
        });
        if (!response?.ok) return fail(`HTTP ${response?.status ?? '?'}`);
        const decisions = parse(await response.json());
        if (!decisions) return fail('no answers');
        failures = 0;
        return decisions;
      } finally {
        clearTimer(timer);
        signal?.removeEventListener?.('abort', abort);
      }
    } catch (error) {
      return fail(error?.name || String(error));
    }
  };

  /** The decisions for one message, or null. Never rejects. */
  const decide = (input, options) => ask(buildDecisionRequest, parseDecisionResponse, input, options);
  /** The answers about a picture request (image-decisions.js), or null. The same pause after failures as for the messages. */
  const decideImage = (input, options) => ask(buildImageDecisionRequest, parseImageDecisionResponse, input, options);

  /** Any other typed question: `build` gives the request ({ model, state, questions }) or null, `parse` reads the answer. */
  return { decide, decideImage, ask, isPaused: () => now() < pausedUntil };
}
