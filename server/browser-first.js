// A message that is a task for the browser ("open Twitter and see what is new", with the browser agent switched on) begins with the browser (Allen, 2026-12-24). A model with a web search and Python beside the
// browser often took those instead, as they are quicker to call. It is told so in the instruction; and a search, or code that fetches from the web, is answered once or twice with "use the browser" instead of being
// done, as long as the browser was not even tried. Once it was tried (it may be busy, or not start), everything may be used again.

export const BROWSER_FIRST_NOTE = 'For this message the user asks for the browser: begin with browser_open on the site they mean, and get what they want from the pages you see there. Do not begin with a web search, with Python or with a command; those are for when the browser cannot be used.';
export const USE_THE_BROWSER = 'Not done: the user asked for this to be done in the browser. Call browser_open with the address of the site they mean. (If the browser cannot be used, you may do it this way after that.)';
const MOST_TIMES = 2;

const WEB_TOOLS = new Set(['web_search', 'open_page', 'find_in_page']);
const FETCHES = /https?:\/\/|\b(?:requests|urllib\d?|httpx|aiohttp|yt[-_]dlp|youtube|selenium|playwright|curl|wget|feedparser|snscrape|tweepy)\b/i;
/** Whether a call goes to the web by another way than the browser: a search, a page read, code that fetches. */
export const fetchesFromTheWeb = (call) => WEB_TOOLS.has(call?.name)
  || (call?.name === 'run_python' && FETCHES.test(String(call.args?.code || '')))
  || (call?.name === 'run_command' && FETCHES.test(String(call.args?.command || '')));

/** `first`: the message is a task for the browser; `isBrowserTool(name)`. */
export function createBrowserFirst({ first = false, isBrowserTool }) {
  let waiting = Boolean(first);
  let times = 0;
  return {
    /** The browser was called (or cannot be): nothing is held back any more. */
    tried() { waiting = false; },
    /** Of the calls of a round, those that are not done now: call -> what the model is told. */
    heldBack(calls) {
      if (!waiting || times >= MOST_TIMES || calls.some((call) => isBrowserTool(call.name))) return new Map();
      const held = new Map(calls.filter(fetchesFromTheWeb).map((call) => [call, USE_THE_BROWSER]));
      if (held.size) times += 1;
      return held;
    }
  };
}
