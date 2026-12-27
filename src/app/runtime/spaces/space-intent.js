// Whether a message asks for a space (「我想打造一個空間，主題是 …」, "make me an app for …"): the word lists, for when the decision model gave no answer (docs/superpowers/specs/2026-12-27-spaces-design.md, §3), and
// whether a chat needs the tools of the spaces at all (`asksForSpace`: also one that has a space; only a model whose own search cannot stand beside a tool has to know). Pure.

// (Room, not a page: 「雲端空間還剩多少」, "disk space".)
const ROOM = /(?:儲存|储存|雲端|云端|硬碟|硬盘|磁碟|磁盘|剩餘|剩余|可用)(?:的)?空間|空間(?:不足|不夠|不够|還有多少|还有多少|還剩|还剩|大小)|\b(?:disk|storage|free|cloud|outer|hard drive)\s+space\b/gi;

const SPACE = [
  /(?:打造|建立|創建|创建|創造|创造|創|创|建|搞|做|製作|制作|弄|設計|设计|開發|开发|寫|写|生成|產生|来|來|要|想要|改|更新|修改)[^。！？\n]{0,24}(?:空間|空间|網頁|网页|小程式|小程序|應用|应用|app\b|儀表板|仪表板|看板|小遊戲|小游戏)/i,
  /\b(?:build|make|create|design|write|code|want|change|update)\b[^.!?\n]{0,60}\b(?:space|app|web ?page|dashboard|tracker|mini ?game)\b/i,
  /\b(?:cr[ée]er|crée|fais|faire|construis|concevoir|veux)\b[^.!?\n]{0,60}\b(?:espace|appli(?:cation)?|page web|tableau de bord|mini-jeu)\b/i,
  /(?:созда|сдела|построй|разработа|хочу)[^.!?\n]{0,60}(?:пространств|приложени|веб-страниц|дашборд|панель|мини-игр)/i,
  /(?:crea|crear|haz|hacer|construye|diseña|quiero)[^.!?\n]{0,60}\b(?:espacio|app|aplicación|página web|panel|minijuego)\b/i
];

const asks = (text) => {
  const value = String(text ?? '').slice(0, 2000).replace(ROOM, ' ');
  return SPACE.some((pattern) => pattern.test(value)) || /(?:一個|一个|個|个)[^。！？\n]{0,40}的(?:空間|空间)(?![裡里內内])/.test(value);
};
const textOf = (message) => (message?.parts || []).map((part) => (typeof part?.text === 'string' ? part.text : '')).join(' ');
const CHANGES = /改|換|换|調|调|加|刪|删|移|放大|縮小|缩小|修|壞|坏|變|变|還原|还原|回到|\b(?:change|make|add|remove|move|fix|bigger|smaller|back|undo|instead)\b|chang|ajout|enlev|corrig|измен|добав|убер|исправ|верни|cambia|añad|quita|arregl/i;

/** The message asks for a space to be made, or for one of this chat to be changed. @param {string} text @param {{ messages?: any[] } | null} [conversation] */
export function wantsSpace(text, conversation = null) {
  if (asks(text)) return true;
  const messages = conversation?.messages || [];
  if (messages.some((message) => message?.metadata?.spaceUpdates?.length)) return CHANGES.test(String(text ?? '').slice(0, 2000));
  // One was asked for just before and there is none yet: a short message says more about it (「我是說 Noureon 的」).
  const before = messages.filter((message) => message?.role === 'user' && textOf(message).trim() && textOf(message).trim() !== String(text ?? '').trim()).at(-1);
  return String(text ?? '').trim().length <= 60 && Boolean(before) && asks(textOf(before));
}

/** The chat needs the tools of the spaces for this message. @param {string} text @param {{ messages?: any[] } | null} [conversation] */
export const asksForSpace = (text, conversation = null) => wantsSpace(text, conversation) || (conversation?.messages || []).some((message) => message?.metadata?.spaceUpdates?.length);
