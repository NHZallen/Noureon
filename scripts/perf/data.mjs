// Fixed, seeded inputs for the benchmarks: the same text every run, so that a number before a change and a number after it measure the same work.

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EN = 'the user prefers concise answers about travel plans budget flights hotels recipes cooking python code review database schema migration sync memory notes deadline project meeting weekly report'.split(' ');
const ZH = '使用者喜歡簡短的回答 旅行計畫 預算 航班 飯店 食譜 烹飪 程式碼 審查 資料庫 結構 同步 記憶 筆記 截止日期 專案 會議 每週 報告 台北 台中 日本 東京'.split(' ');
const FR = 'le chat mange la souris dans la maison avec un grand sourire pendant les vacances'.split(' ');

/** A text of about `count` words in a mix of English, Chinese and French. */
export function words(random, count) {
  const out = [];
  for (let index = 0; index < count; index += 1) {
    const pick = random();
    const list = pick < 0.6 ? EN : pick < 0.85 ? ZH : FR;
    out.push(list[Math.floor(random() * list.length)] + (random() < 0.08 ? String(Math.floor(random() * 1000)) : ''));
  }
  return out.join(' ');
}

/** Conversations as the page holds them: `count` chats of `messages` messages each, alternating user and model. */
export function conversations(count, messages = 20, seed = 7) {
  const random = seeded(seed);
  const start = Date.parse('2026-09-01T00:00:00Z');
  return Array.from({ length: count }, (_, index) => {
    const at = new Date(start + index * 3600e3).toISOString();
    return {
      id: `c${String(index).padStart(5, '0')}`,
      title: `chat ${index}`,
      model: 'gemini-4-hydrogen',
      createdAt: at,
      lastUpdatedAt: at,
      messages: Array.from({ length: messages }, (__, at20) => ({
        role: at20 % 2 ? 'model' : 'user',
        parts: [{ text: words(random, at20 % 2 ? 300 : 40) }],
        createdAt: new Date(start + index * 3600e3 + at20 * 1000).toISOString()
      }))
    };
  });
}
