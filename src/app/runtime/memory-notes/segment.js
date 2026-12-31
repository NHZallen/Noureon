// The words of a few texts (the notes, or the pieces of one past conversation) made ready to be searched: which texts hold a term, and how many times. A search goes over any number of them at once (bm25.js), so
// one that changed is made again and the others stay as they are, and one can be kept on the device as text and be there again without cutting its words (NOU-284). The terms are in order and found by halving, so
// that taking one up is little more than reading it. No window, no document, no browser storage.

import { terms } from './tokenize.js';
import { textHash } from './vector-math.js';

// (`w:` and `b:`: the kind of a term, tokenize.js.)
const kindOf = (term) => (term[1] === ':' ? term.slice(0, 2) : '');

/** `lists`: the terms of each text. Gives { lengths, kinds: Map(kind -> { words (in order), held }) }; `held[i]`: the number of the text that holds the word once, or [text, times, text, times...]. */
export function makeSegment(lists) {
  const byKind = new Map();
  lists.forEach((list, text) => {
    for (const term of list) {
      const kind = kindOf(term);
      let words = byKind.get(kind);
      if (!words) byKind.set(kind, (words = new Map()));
      const word = term.slice(kind.length);
      const held = words.get(word);
      if (!held) words.set(word, [text, 1]);
      else if (held[held.length - 2] === text) held[held.length - 1] += 1;
      else held.push(text, 1);
    }
  });
  const kinds = new Map();
  for (const [kind, found] of byKind) {
    const words = [...found.keys()].sort();
    kinds.set(kind, { words, held: words.map((word) => { const held = found.get(word); return held.length === 2 && held[1] === 1 ? held[0] : held; }) });
  }
  return { lengths: lists.map((list) => list.length), kinds };
}

/** What `segment` holds of a term (see makeSegment), or undefined. */
export function heldOf(segment, term) {
  const kind = kindOf(term);
  const part = segment.kinds.get(kind);
  if (!part) return undefined;
  const word = term.slice(kind.length);
  const { words } = part;
  let low = 0;
  let high = words.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (words[middle] === word) return part.held[middle];
    if (words[middle] < word) low = middle + 1; else high = middle - 1;
  }
  return undefined;
}

// What is kept was made by this way of cutting; another number (or a browser that cuts words otherwise since its last update) and it is made again. Raise it when tokenize.js, the cutting into pieces or what is left out
// of a message (file-history-compaction.js) changes.
const MADE_BY = 1;
let maker = '';
const madeBy = () => (maker ||= `${MADE_BY}.${textHash(terms('今天的天氣很好，我想去台北市看展覽。 日本語の文章を分ける 한국어 문장 The quick brown foxes were running; l’été à Paris, вчера программисты').join(' '))}`);

/** The pieces of a conversation and their segment as a text to keep. `more`: what else is to be known of the conversation. */
export function keepPieces(pieces, segment, more = {}) {
  const prefix = pieces.length ? pieces[0].conversationId.length + 1 : 0;
  return JSON.stringify({
    by: madeBy(), ...more,
    pieces: pieces.map(({ id, at, role, text }) => [id.slice(prefix), at, role === 'user' ? 0 : 1, text]),
    lengths: segment.lengths,
    kinds: [...segment.kinds].map(([kind, { words, held }]) => [kind, words.join('\n'), held])
  });
}

/** { pieces, segment, more } of a text made by keepPieces for this conversation; null when it is of another making or cannot be read. */
export function takePieces(conversationId, text) {
  try {
    const { by, pieces, lengths, kinds, ...more } = JSON.parse(text);
    if (by !== madeBy() || lengths.length !== pieces.length) return null;
    return {
      more,
      pieces: pieces.map(([id, at, role, words]) => ({ id: `${conversationId}:${id}`, conversationId, at, role: role ? 'model' : 'user', text: words })),
      segment: { lengths, kinds: new Map(kinds.map(([kind, words, held]) => [kind, { words: words.split('\n'), held }])) }
    };
  } catch {
    return null;
  }
}
