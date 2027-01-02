// The steps of a reply the model talked between: what it said, then what it did after that, folded into one line that says how much it was
// (docs/superpowers/specs/2026-12-28-step-groups-design.md). The live list (sandbox-ledger.js) and the saved reply (sandbox-run-view.js) make the
// same groups, so a reply looks the same before and after the page is loaded again.

import { sandboxText } from '../../runtime/sandbox/sandbox-texts.js';
import { sourcesLabel, putFirstSiteIcon } from '../../../shared/run-record/run-sources.js';
import { animateDetails } from '../motion/collapse-motion.js';
import { fillThinkingText } from '../thinking/thinking-text.js';

// More different kinds of things than this in one group and the line only says how many steps there are.
const MAX_PARTS = 3;

// Loaded with the first line a model says: most replies have none.
let styles = null;
const ensureStyles = () => (styles ||= import('./step-groups.css').catch(() => {}));

const element = (document, tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const isRow = (node) => node?.classList?.contains('ledger-row');
// (A stretch of thinking of the live list has no kind of its own.)
const isThought = (row) => !row.dataset.kind || row.dataset.kind === 'thought';

/** Takes the thinking at the end off `rows`: what was thought just before it spoke belongs to what it goes on to do. */
const takeThoughts = (rows) => {
  let at = rows.length;
  while (at && isThought(rows[at - 1])) at -= 1;
  return rows.splice(at);
};

/** What the model said between its calls, as ordinary text among the grey lines. */
export function noteElement(document, text) {
  ensureStyles();
  const node = element(document, 'div', 'step-note');
  fillThinkingText(document, node, text);
  return node;
}

const sitesOf = (rows) => [...new Set(rows.flatMap((row) => [...row.querySelectorAll('.run-source-chip')].map((chip) => chip.dataset.host)).filter(Boolean))];

// "Searched 12 sites, Ran code 2 times": the sites looked at, the runs of code, then the other things done, each said once.
function groupLabel(document, rows, language) {
  const sites = sitesOf(rows);
  const runs = rows.filter((row) => row.dataset.kind === 'code').length;
  const others = [...new Set(rows
    .filter((row) => !isThought(row) && !['code', 'search', 'file'].includes(row.dataset.kind))
    .map((row) => row.querySelector('.ledger-label')?.textContent || ''))].filter(Boolean);
  const parts = [
    sites.length ? sourcesLabel(language, sites.length) : '',
    runs ? sandboxText(language, 'sandboxDone', { n: runs }) : '',
    ...others
  ].filter(Boolean);
  if (parts.length && parts.length <= MAX_PARTS) return parts.join(sandboxText(language, 'listJoin'));
  const steps = rows.filter((row) => !isThought(row)).length;
  return steps ? sandboxText(language, 'groupSteps', { n: steps }) : sandboxText(language, 'ledgerThought');
}

/** One line for these rows, opening to them. */
export function groupElement(document, rows, language) {
  ensureStyles();
  const group = element(document, 'details', 'ledger-row step-group is-done');
  group.dataset.kind = rows.find((row) => !isThought(row))?.dataset.kind || 'thought';
  const head = element(document, 'summary', 'ledger-row-head is-expandable');
  head.append(element(document, 'span', 'ledger-mark run-icon'), element(document, 'span', 'ledger-label', groupLabel(document, rows, language)));
  const body = element(document, 'div', 'ledger-body step-group-rows');
  body.append(...rows);
  group.append(head, body);
  const sites = sitesOf(rows);
  if (sites.length) putFirstSiteIcon(document, group, sites.map((host) => ({ url: `https://${host}/` })));
  return animateDetails(group);
}

/**
 * For a saved reply: `items` are rows and the words said among them ({ note }), in the order they came. The rows between two lines of words are one group
 * (a single row stays as it is).
 */
export function groupedElements(document, items, language) {
  const out = [];
  let rows = [];
  const close = () => {
    if (rows.length > 1) out.push(groupElement(document, rows, language));
    else out.push(...rows);
    rows = [];
  };
  for (const item of items) {
    if (!item) continue;
    if (typeof item.note !== 'string') {
      rows.push(item);
      continue;
    }
    const thoughts = takeThoughts(rows);
    close();
    out.push(noteElement(document, item.note));
    rows = thoughts;
  }
  close();
  return out;
}

/**
 * The groups of the list while the reply is made (`ledger`: ledger.js). The rows after the last words are under way: only the one the work is at shows.
 * `note(text)` closes them into a group and puts the words under it; the rows that follow are the next ones under way.
 */
export function createLiveGroups(document, ledger, language) {
  ensureStyles();
  // Where the rows under way are (null: none yet, the rows are still in the list itself).
  let current = null;

  // (A row that is put somewhere else is not a new one: it does not come in again.)
  const kept = (rows) => { rows.forEach((row) => row.classList.add('is-kept')); return rows; };
  // The rows of a finished stretch become one line, where the first of them stood.
  const close = (holder, rows) => {
    kept(rows);
    if (rows.length > 1) {
      const place = element(document, 'div');
      holder.insertBefore(place, rows[0]);
      // (It stands where its rows stood: it does not come in.)
      const group = groupElement(document, rows, language);
      kept([group]);
      place.replaceWith(group);
    }
    if (holder !== ledger.list) holder.replaceWith(...holder.childNodes);
  };

  return {
    /** Before anything was said: the rows so far are under way. */
    begin() {
      if (current) return;
      const rows = kept([...ledger.list.children].filter(isRow));
      current = element(document, 'div', 'step-group-live');
      ledger.list.append(current);
      current.append(...rows);
      ledger.into(current);
    },
    note(text) {
      const holder = current || ledger.list;
      const rows = [...holder.children].filter(isRow);
      const thoughts = kept(takeThoughts(rows));
      thoughts.forEach((row) => row.remove());
      close(holder, rows);
      current = element(document, 'div', 'step-group-live');
      ledger.list.append(noteElement(document, text), current);
      current.append(...thoughts);
      ledger.into(current);
      this.sync();
    },
    /** The words were the answer after all (nothing came after them). */
    noteBack() {
      [...ledger.list.querySelectorAll('.step-note')].at(-1)?.remove();
    },
    /** Of the rows under way, the one that runs (else the last) is shown. */
    sync() {
      if (!current) return;
      const rows = [...current.children].filter(isRow);
      const shown = rows.findLast((row) => row.classList.contains('is-running')) || rows.at(-1);
      for (const row of rows) row.classList.toggle('is-earlier', row !== shown);
    },
    /** The reply is over: the last rows are folded like the others. */
    end() {
      if (!current) return;
      const holder = current;
      current = null;
      ledger.into(null);
      for (const row of holder.children) row.classList.remove('is-earlier');
      close(holder, [...holder.children].filter(isRow));
    }
  };
}
