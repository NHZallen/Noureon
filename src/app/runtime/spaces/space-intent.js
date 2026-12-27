// Whether a message asks for a space (「我想打造一個空間，主題是 …」, "make me an app for …"), or is written in a chat that has one: the model then needs its tools (docs/superpowers/specs/2026-12-27-spaces-design.md,
// §3). Needed only for a model whose own search cannot stand beside a tool. Pure.

const SPACE = [
  /(?:打造|建立|建|做|製作|制作|弄|設計|设计|開|开|寫|写|生成|產生|改|更新|修改)[^。！？\n]{0,24}(?:空間|空间|網頁|网页|小程式|小程序|應用|应用|app\b|儀表板|仪表板|看板|小遊戲|小游戏)/i,
  /\b(?:build|make|create|design|write|code|want|change|update)\b[^.!?\n]{0,60}\b(?:space|app|web ?page|dashboard|tracker|mini ?game)\b/i,
  /\b(?:cr[ée]er|crée|fais|faire|construis|concevoir|veux)\b[^.!?\n]{0,60}\b(?:espace|appli(?:cation)?|page web|tableau de bord|mini-jeu)\b/i,
  /(?:созда|сдела|построй|разработа|хочу)[^.!?\n]{0,60}(?:пространств|приложени|веб-страниц|дашборд|панель|мини-игр)/i,
  /(?:crea|crear|haz|hacer|construye|diseña|quiero)[^.!?\n]{0,60}\b(?:espacio|app|aplicación|página web|panel|minijuego)\b/i
];

/** @param {string} text @param {{ messages?: any[] } | null} [conversation] */
export function asksForSpace(text, conversation = null) {
  const value = String(text ?? '').slice(0, 2000);
  return SPACE.some((pattern) => pattern.test(value)) || (conversation?.messages || []).some((message) => message?.metadata?.spaceUpdates?.length);
}
