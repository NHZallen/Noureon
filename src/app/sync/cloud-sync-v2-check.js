// Whether the copy of the cloud this device keeps (cloud-sync-v2-copy.js) is what the cloud holds, told from a few numbers (the database's workspace_sync_summary) without fetching any chat.
// A change that was missed once was never called new again, and nothing noticed it (docs/superpowers/specs/2026-12-30-sync-plan.md §3.1 A, NOU-284). Pure: no page, no storage, no network.

const DAY_MS = 24 * 60 * 60 * 1000;

const number = value => BigInt(value ?? 0);
const least = values => values.reduce((low, value) => (value < low ? value : low));

function countRows(rows) {
  const numbers = (rows || []).map(row => number(row.sync_seq));
  return { many: numbers.length, total: numbers.reduce((sum, value) => sum + value, 0n), lowest: numbers.length ? least(numbers) : 0n };
}

/**
 * Null when the copy is what the cloud holds; else the watermark to read on from, so that everything after it comes again: just before the lowest number of what differs, or '0' (all of it) when the copy holds
 * something the cloud does not have, which no reading brings right.
 * `undefined`: it cannot be told now (the cloud was written in since the copy was read).
 */
export function watermarkToReadFrom({ head, shared }, summary) {
  if (!summary || !Array.isArray(summary.conversations) || String(summary.seq) !== String(head.watermark)) return undefined;
  const chats = new Map(Object.entries(head.chats));
  const differing = [];
  for (const [id, sequence, many, total, lowest] of summary.conversations) {
    const [row, here, , hereTotal] = chats.get(id) || ['0', 0, 0, '0'];
    chats.delete(id);
    if (number(row) === number(sequence) && here === Number(many) && number(hereTotal) === number(total)) continue;
    if (here > Number(many)) return '0';
    differing.push(number(lowest));
  }
  if (chats.size) return '0';
  for (const kind of ['folders', 'astras', 'tombstones']) {
    const here = countRows(shared[kind]);
    const [many, total, lowest] = summary.others?.[kind] || [0, 0, 0];
    if (here.many === Number(many) && here.total === number(total)) continue;
    if (here.many > Number(many)) return '0';
    differing.push(number(lowest));
  }
  if (!differing.length) return null;
  const from = least(differing) - 1n;
  return from > 0n ? String(from) : '0';
}

/** What is kept of the last check: { at, off }. `off`: reading all of it again did not make the two alike, so the numbers are not to be trusted, and it is left alone for a week. */
export function isCheckDue(raw, now = Date.now()) {
  let last = null;
  try { last = JSON.parse(raw); } catch { /* none, or not readable */ }
  const age = now - Number(last?.at || 0);
  return !(age >= 0 && age < (last?.off ? 7 * DAY_MS : DAY_MS));
}
