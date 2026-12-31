// A search over a few hundred notes or some tens of thousands of pieces of conversation, in memory (docs/superpowers/specs/2026-10-30-memory-redesign-design.md, §4.4): BM25,
// the common way to rank texts by the words they share with a question, with a weight for the kind of term (a whole word counts more than a two-character piece of Chinese).
//
// Besides the score it gives `norm` (0 to 1): the score over the most the question could have scored out of the words that the texts hold at all (a word nobody holds says
// nothing about which text fits, and the many pieces of a long question would only pull it down), which says how much of the question the text covers. The prefetch of memory
// does not attach a note because its score is the highest, but because `norm` and the number of strong words it shares are high enough, so that a question with nothing to do
// with any note brings none. Shared by the page and the server: no window, no document, no browser storage.

import { heldOf, makeSegment } from './segment.js';
import { isStrongTerm } from './tokenize.js';

const K1 = 1.2;
const B = 0.75;
const BOOST = Object.freeze({ w: 1, b: 0.35 });
const LOOKED_UP = 500;
const boostOf = (term) => BOOST[term[0]] ?? 1;
const idf = (documents, containing) => Math.log(1 + (documents - containing + 0.5) / (containing + 0.5));

/**
 * `documents`: [{ id, terms: string[] }]. Returns { search(queryTerms, { limit, minNorm, minStrong }) -> [{ id, score, norm, strong, specific }], size }.
 * `strong` is the number of different strong words (see isStrongTerm) the text shares with the question, `specific` how many of those only this text (or at most `specificDf`
 * texts) holds: a word that names one thing in the notebook ("柴犬") is a surer sign than a word many notes have ("工作").
 */
export function createBm25Index(documents, options = {}) {
  const index = createSegmentSearch([makeSegment(documents.map((entry) => entry.terms))], options);
  return { size: index.size, search: (queryTerms, how) => index.search(queryTerms, how).map(({ at, ...hit }) => ({ id: documents[at].id, ...hit })) };
}

/** The same over the texts of several segments (segment.js) as if they were one: `at` is the place of a text, counted through all of them. Making it costs next to nothing, however much they hold. */
export function createSegmentSearch(segments, { k1 = K1, b = B, specificDf = 1 } = {}) {
  const starts = [];
  let total = 0;
  let words = 0;
  for (const segment of segments) {
    starts.push(total);
    total += segment.lengths.length;
    for (const length of segment.lengths) words += length;
  }
  const averageLength = total ? words / total || 1 : 1;
  // The work places of a search (a score, the number of strong words and of specific ones for each text, and which texts this question reached) are kept between searches and
  // told apart by a number for each search, so a search does not make a map for each text it reaches nor clear a place it does not use. A search runs from its start to its end at once.
  const mark = new Int32Array(total);
  const scoreOf = new Float64Array(total);
  const strongOf = new Int32Array(total);
  const specificOf = new Int32Array(total);
  const reached = new Int32Array(total);
  let generation = 0;

  // Which segments hold a term, with what, and how many texts that is. The last ones are kept: one message asks the same question several times.
  const looked = new Map();
  function lookUp(term) {
    const known = looked.get(term);
    if (known) return known;
    const found = [];
    let containing = 0;
    for (let at = 0; at < segments.length; at += 1) {
      const held = heldOf(segments[at], term);
      if (held === undefined) continue;
      found.push(at, held);
      containing += typeof held === 'number' ? 1 : held.length / 2;
    }
    if (looked.size >= LOOKED_UP) looked.clear();
    const answer = { found, containing };
    looked.set(term, answer);
    return answer;
  }

  function search(queryTerms, { limit = 5, minNorm = 0, minStrong = 0, accept = null } = {}) {
    const query = [...new Set(queryTerms)];
    if (!query.length || !total) return [];
    if (generation >= 2147483646) { mark.fill(0); generation = 0; }
    generation += 1;
    let bound = 0;
    let count = 0;
    for (const term of query) {
      const { found, containing } = lookUp(term);
      if (!containing) continue;
      const weight = idf(total, containing) * boostOf(term);
      bound += weight * (k1 + 1);
      // Each term is looked at once per question and holds a text once, so the number of strong words a text shares is a count.
      const strongTerm = isStrongTerm(term);
      const specificTerm = strongTerm && containing <= specificDf;
      const add = (index, occurrences, length) => {
        const part = weight * ((occurrences * (k1 + 1)) / (occurrences + k1 * (1 - b + b * (length / averageLength))));
        if (mark[index] !== generation) {
          mark[index] = generation;
          scoreOf[index] = part;
          strongOf[index] = 0;
          specificOf[index] = 0;
          reached[count] = index;
          count += 1;
        } else scoreOf[index] += part;
        if (strongTerm) {
          strongOf[index] += 1;
          if (specificTerm) specificOf[index] += 1;
        }
      };
      for (let next = 0; next < found.length; next += 2) {
        const start = starts[found[next]];
        const { lengths } = segments[found[next]];
        const held = found[next + 1];
        if (typeof held === 'number') add(start + held, 1, lengths[held]);
        else for (let at = 0; at < held.length; at += 2) add(start + held[at], held[at + 1], lengths[held[at]]);
      }
    }
    const hits = [];
    for (let at = 0; at < count; at += 1) {
      const index = reached[at];
      const score = scoreOf[index];
      const norm = bound > 0 ? Math.min(1, score / bound) : 0;
      if (norm < minNorm || strongOf[index] < minStrong) continue;
      const hit = { at: index, score, norm, strong: strongOf[index], specific: specificOf[index] };
      if (accept && !accept(hit)) continue;
      hits.push(hit);
    }
    return hits.sort((left, right) => right.score - left.score).slice(0, Math.max(0, limit));
  }

  return { search, size: total };
}
