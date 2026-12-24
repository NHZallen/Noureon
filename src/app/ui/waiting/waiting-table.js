// A table that is still being written: its head and every row that is whole, each new row fading in at its place. The rows that are there stay the same nodes, so a table that was
// slid sideways stays where it is. Words that it is being made stand there only before the head.

import { createWaitingLine } from './waiting-line.js';

export function createWaitingTable(document, label) {
  const table = document.createElement('div');
  table.className = 'waiting-table';
  table.append(createWaitingLine(document, label));
  return table;
}

/** The part of the text of a table that is whole: every line that has ended. */
export const wholeRows = (source) => source.slice(0, source.lastIndexOf('\n') + 1);

const fadeIn = (node) => { node.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out' }); };
/** `html`: the rows there are, drawn as in a finished answer. */
export function tellTable(node, html) {
  const next = node.ownerDocument.createElement('div');
  next.innerHTML = html;
  const box = next.querySelector('.table-scroll-container');
  if (!box) return;
  const there = node.querySelector('.table-scroll-container');
  if (!there) { node.replaceChildren(box); fadeIn(box); return; }
  const [before, after] = [there, box].map((one) => [...one.querySelectorAll('tr')]);
  if (!before.length || !there.querySelector('tbody')) { there.replaceWith(box); return; }
  after.forEach((row, i) => {
    if (!before[i]) {
      there.querySelector('tbody').append(row);
      fadeIn(row);
    } else if (before[i].outerHTML !== row.outerHTML) before[i].replaceWith(row); // a column that turned out to be numbers is lined up at the right
  });
}
