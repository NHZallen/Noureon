// Whether a message asks, in words, for a real browser ("open a browser for me", "幫我開瀏覽器"): the browser agent is then switched on for the conversation, as if the row of the "＋" menu had been
// pressed (docs/superpowers/specs/2026-11-16-browser-agent-design.md, §2.3). A short list of phrases in the five languages, kept narrow on purpose: a message that only talks about a browser ("it works
// in the browser", "which browser is faster") is not a request. Pure.

const PHRASES = [
  // zh-TW / zh-CN
  /(?:開|打開|開啟|啟動|幫我開|幫我用|使用|用)(?:一個|個|真的|真實的)?\s*(?:瀏覽器|浏览器)/,
  /(?:開|开|打开|启动|使用|用)(?:一个|个|真的)?\s*浏览器/,
  // (kept open for the person themselves: 「開著瀏覽器給我用」, 「瀏覽器借我用」, 「把瀏覽器開著」)
  /(?:開|开)(?:著|着)\s*(?:瀏覽器|浏览器)|(?:瀏覽器|浏览器)(?:先|就|一直)?(?:開|开)(?:著|着)|(?:瀏覽器|浏览器)\s*(?:借我|(?:給|给|讓|让)我(?:自己)?(?:用|操作|玩|看))/,
  /瀏覽器代理|浏览器代理/,
  // English
  /\b(?:open|launch|start|use|fire up|lend me|give me)\s+(?:up\s+)?(?:a|the|your|my)?\s*(?:real\s+|web\s+)?browser\b/i,
  /\b(?:keep|leave)\s+(?:a|the|your|my)?\s*browser\s+(?:open|running)\b/i,
  /\bbrowser agent\b/i,
  // French
  /\b(?:ouvre|ouvrir|lance|lancer|utilise|utiliser)\b[^.!?\n]{0,24}\bnavigateur\b/i,
  // Russian
  /(?:открой|открыть|запусти|запустить|используй|использовать)[^.!?\n]{0,24}браузер/i,
  // Spanish
  /\b(?:abre|abrir|usa|usar|lanza|inicia|iniciar)\b[^.!?\n]{0,24}\bnavegador\b/i
];

/** True when the text asks for a browser in words. */
export const asksForBrowser = (text) => {
  const value = String(text ?? '').slice(0, 2000);
  return value.length > 0 && PHRASES.some((pattern) => pattern.test(value));
};

// ---- With the browser agent already on: a message that names a site to open or look at is a task for it ("打開推特看看有啥新聞", "check my Gmail"), also when what is wanted there is news. The person switched
// the agent on, so this list may be wider than the one above. ----
const SITES = '(?:推特|twitter|x\\.com|instagram|\\big\\b|臉書|脸书|facebook|\\bfb\\b|youtube|\\byt\\b|油管|threads|脆|reddit|ptt|批踢踢|dcard|狄卡|蝦皮|虾皮|shopee|momo|pchome|露天|amazon|亞馬遜|亚马逊|淘寶|淘宝|京東|京东|linkedin|領英|领英|tiktok|抖音|小紅書|小红书|微博|bilibili|b站|嗶哩|哔哩|gmail|outlook|google\\s*(?:地圖|地图|maps|文件|docs|日曆|calendar|雲端|drive)|netflix|spotify|twitch|discord|telegram|whatsapp|medium|github|hacker\\s*news|booking|agoda|airbnb|trip\\.com|skyscanner|維基百科|维基百科|wikipedia|巴哈姆特|巴哈|知乎|豆瓣|vk|вконтакте|твиттер|ютуб|инстаграм|фейсбук|(?:[a-z0-9-]+\\.)+(?:com|net|org|io|tw|cn|jp|hk|fr|ru|es|ai|app|dev|gov|edu|co|me|tv)(?:\\.[a-z]{2})?)';
const OPENING = [
  `(?:打開|打开|開啟|开启|開|开|去|上|到|進|进|逛|刷|滑|登入|登录|看看|看一下|看|查看|瀏覽|浏览)(?:一下|看看|看)?\\s*(?:我的|那個|那个)?\\s*${SITES}`,
  `\\b(?:open|go\\s+(?:to|on)|visit|check|browse|look\\s+(?:at|on)|log\\s*in(?:to)?|sign\\s*in(?:to)?|see|scroll)\\s+(?:up\\s+|out\\s+)?(?:my\\s+|the\\s+)?${SITES}`,
  `(?:ouvre|ouvrir|va|aller|regarde|regarder|connecte-toi)\\s+(?:à\\s+|sur\\s+|mon\\s+|ma\\s+)*${SITES}`,
  `(?:открой|открыть|зайди|зайти|посмотри|посмотреть|войди)\\s+(?:на\\s+|в\\s+|мой\\s+)*${SITES}`,
  `(?:abre|abrir|ve|entra|entrar|mira|mirar|revisa)\\s+(?:a\\s+|en\\s+|mi\\s+)*${SITES}`
].map((pattern) => new RegExp(pattern, 'i'));
// "X" alone is too short a word for the list: only after a word that opens something, and as a capital.
const OPENS_X = /(?:打開|打开|開啟|开启|開|开|去|上|逛|滑|[Oo]pen|[Gg]o to|[Cc]heck|[Oo]uvre|[Vv]a sur|[Aa]bre|[Оо]ткрой)\s*X(?![A-Za-z0-9])/;
const NOT_THE_BROWSER = /(?:不要|不用|別|别|不需要|不必|勿)[^，,。.！!？?\n]{0,4}(?:瀏覽器|浏览器)|\b(?:don'?t|do not|without|no need to)\b[^.!?\n]{0,16}\bbrowser\b|\bsans\b[^.!?\n]{0,12}\bnavigateur\b|\bsin\b[^.!?\n]{0,12}\bnavegador\b|без\s+браузера/i;

/** True when the text says the browser is not to be used. */
export const refusesBrowser = (text) => NOT_THE_BROWSER.test(String(text ?? '').slice(0, 2000));

/** True when a message that may also ask for a space asks for the browser in words, and the decision model (`verdict`, null without one) does not say otherwise ("a game I can play in the browser"). */
export const asksForBrowserInWords = (text, verdict = null) => verdict !== false && asksForBrowser(text) && !refusesBrowser(text);

/** True when the text names a site to open or to look at. */
export const opensASite = (text) => {
  const value = String(text ?? '').slice(0, 2000);
  return value.length > 0 && (OPENING.some((pattern) => pattern.test(value)) || OPENS_X.test(value));
};
