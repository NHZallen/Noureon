// How far a space that is being made is (docs/superpowers/specs/2026-12-27-spaces-design.md): from what really happens — it is thought about, its page is written (so long it is), it is checked — so the line
// never stands for more than is done, and it never goes back.

const grown = (much, scale) => 1 - Math.exp(-Math.max(0, much) / scale);

/** `entry` of spacesBeingMade() (space-events.js): a part of 1. */
export function makingProgress(entry, now = Date.now()) {
  if (entry.stage === 'checking') return 0.86 + 0.11 * grown(now - entry.checkedAt, 15_000);
  if (entry.stage === 'writing') return 0.2 + 0.64 * grown(entry.html.length, 14_000);
  return 0.04 + 0.14 * grown(now - entry.since, 20_000);
}

/** Where the spaces being made stand in the menu: `working`: by the id of a space that is there already, its entry; `pending`: those with no row of their own yet. */
export function spacesAtWork(entries, known) {
  const working = new Map();
  const pending = [];
  for (const entry of entries) {
    // (While it is thought about, a chat that has a space is most likely at that one.)
    const id = entry.spaceId || (entry.stage === 'thinking' ? known.find((one) => entry.conversationId && one.conversationId === entry.conversationId)?.id || '' : '');
    if (id && known.some((one) => one.id === id)) working.set(id, entry); else pending.push(entry);
  }
  return { working, pending };
}
