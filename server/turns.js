// One thing at a time for each person: what looks whether there is room in their storage and then fills it (the files that go along with a share). Two at once would both find room for what only one
// of them has room for.

/** `inTurn(userId, work)`: does `work` once what the same person began before is over, well or not. Resolves what it resolves. */
export function createTurns() {
  const last = new Map();
  return (userId, work) => {
    const turn = (last.get(userId) || Promise.resolve()).then(work, work);
    last.set(userId, turn);
    const over = () => { if (last.get(userId) === turn) last.delete(userId); };
    turn.then(over, over);
    return turn;
  };
}
