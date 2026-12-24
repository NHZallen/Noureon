// Rows and columns. A tap on a heading puts the rows in order: up, down, and back to how they were given.

import { createTreeView } from '../app-view.js';
import { button, el, flag, pressable } from './dom.js';

const words = (cell) => {
  if (cell === null || cell === undefined || typeof cell === 'boolean') return '';
  if (typeof cell !== 'object') return String(cell);
  if (Array.isArray(cell)) return cell.map(words).join(' ');
  return [cell.p?.value, cell.p?.label, ...(cell.c || []).map(words)].filter((one) => one !== undefined && one !== '').join(' ');
};
/** The number in a cell ("390 元", "−1,200"), or null when it is not one. */
const amount = (text) => {
  const found = /^[^\d\u2212-]*([\u2212-]?[\d,]+(?:\.\d+)?)[^\d]*$/.exec(text.trim());
  return found ? Number(found[1].replace(/,/g, '').replace('\u2212', '-')) : null;
};

export function table(app) {
  const dom = el('div', 'aa-table');
  dom.setAttribute('role', 'table');
  let p = { rows: [], head: [] };
  let by = null;
  let down = false;
  const lines = []; // [{ row, cells: [{ dom, view }] }]

  const sorted = (rows, numeric) => {
    const order = rows.map((_row, i) => i);
    if (by === null) return order;
    return order.sort((one, other) => {
      const [x, y] = [words(rows[one][by]), words(rows[other][by])];
      const [m, n] = [amount(x), amount(y)];
      const difference = numeric[by] && m !== null && n !== null ? m - n : x.localeCompare(y, app.language, { numeric: true });
      return down ? -difference : difference;
    });
  };
  const turnBy = (column) => {
    if (by !== column) { by = column; down = false; } else if (!down) down = true; else { by = null; down = false; }
    paint();
  };
  const makeCell = (isHead) => {
    const cell = isHead ? button('aa-td') : el('div', 'aa-td');
    cell.setAttribute('role', isHead ? 'columnheader' : 'cell');
    return { dom: cell, view: isHead ? null : createTreeView(cell, app) };
  };
  const keepShape = (count, columns) => {
    while (lines.length > count) lines.pop().row.remove();
    while (lines.length < count) {
      const row = el('div', 'aa-tr');
      row.setAttribute('role', 'row');
      dom.append(row);
      lines.push({ row, cells: [] });
    }
    lines.forEach((line, i) => {
      while (line.cells.length > columns) line.cells.pop().dom.remove();
      while (line.cells.length < columns) { const cell = makeCell(i === 0); line.row.append(cell.dom); line.cells.push(cell); }
    });
  };
  function paint() {
    const { rows, head, total } = p;
    const columns = Math.max(head.length, ...rows.map((row) => row.length), 1);
    // A column of numbers stands on the right, its heading too.
    const numeric = Array.from({ length: columns }, (_, k) => {
      const cells = rows.map((row) => words(row[k])).filter(Boolean);
      return cells.length > 0 && cells.every((text) => amount(text) !== null);
    });
    const all = [head, ...rows, ...(total ? [total] : [])];
    keepShape(all.length, columns);
    dom.style.setProperty('--n', columns);
    const order = sorted(rows, numeric);
    all.forEach((values, i) => {
      const { row, cells } = lines[i];
      const isHead = i === 0;
      const isTotal = i > rows.length;
      row.className = `aa-tr${isHead ? ' aa-th' : isTotal ? ' aa-total' : ''}`;
      row.hidden = isHead && !head.length;
      row.style.order = isHead ? -1 : isTotal ? rows.length : order.indexOf(i - 1);
      if (!isHead) pressable(row, !isTotal && p.onRow ? () => app.press(p.onRow, i - 1) : null);
      cells.forEach((cell, k) => {
        flag(cell.dom, 'right', numeric[k]);
        if (!isHead) { cell.view.show([values[k]].flat(3).filter((one) => one !== null && one !== undefined && typeof one !== 'boolean' && one !== '').map((one) => (typeof one === 'object' ? one : String(one)))); return; }
        cell.dom.textContent = `${words(values[k])}${by === k ? (down ? ' ↓' : ' ↑') : ''}`;
        cell.dom.setAttribute('aria-sort', by === k ? (down ? 'descending' : 'ascending') : 'none');
        cell.dom.disabled = rows.length < 2;
        cell.dom.onclick = () => turnBy(k);
      });
    });
  }
  return {
    dom,
    set: (props) => {
      const list = (value) => (Array.isArray(value) ? value : []);
      p = { ...props, head: list(props.head), rows: list(props.rows).map((row) => (Array.isArray(row) ? row : Object.values(row || {}))), total: Array.isArray(props.total) ? props.total : null };
      if (by !== null && by >= p.head.length) by = null;
      paint();
    }
  };
}
