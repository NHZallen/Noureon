// The keywords a model gives for a natural-language search are text, not patterns: one may hold `(`, `+` or `?`, may be empty, or may come with a weight that is not a number.

/** The usable keywords of a model's answer: a non-empty text, a weight between 1 and 10 (1 when it is not a number), each keyword once (the heavier weight wins). */
export function normalizeKeywords(list) {
  const byKeyword = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    const keyword = typeof item?.keyword === 'string' ? item.keyword.trim() : '';
    if (!keyword) continue;
    const given = Number(item.weight);
    const weight = Number.isFinite(given) ? Math.min(10, Math.max(1, given)) : 1;
    const key = keyword.toLowerCase();
    if (!byKeyword.has(key) || byKeyword.get(key).weight < weight) byKeyword.set(key, { keyword, weight });
  }
  return [...byKeyword.values()];
}

/** How many times `needle` is found in `text` as plain text (not overlapping); 0 for an empty needle. */
export function countOccurrences(text, needle) {
  if (!needle || typeof text !== 'string') return 0;
  let count = 0;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) count += 1;
  return count;
}
