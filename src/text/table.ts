// Table blocks in <cdoc-text>: the record, changes to rows and columns, the
// grid from a paste, and the DOM.
//
//   { type: "table", order, rows: { <rowId>: { order } },
//     cols: { <colId>: { order, width? } }, cells: { "<rowId>:<colId>": html },
//     header?: true }
//
// Rows and columns are maps with fractional orders, like blocks (never arrays:
// two people adding a row at once both keep theirs). A missing cell is empty.
// Cell HTML follows the text blocks' allow-list (sanitize).
import { escapeHtml, sanitize, type TextBlock } from "./html";

export interface TableData {
  rows: Record<string, { order: number }>;
  cols: Record<string, { order: number; width?: number }>;
  cells: Record<string, string>;
  header?: boolean;
}
export type TableBlock = TextBlock & TableData & { type: "table" };

/** Column width when none is stored, in px. */
export const COL_WIDTH = 160;
export const MIN_COL_WIDTH = 48;

/** A short random id (rows and columns; never contains ":"). */
export const shortId = (): string => {
  const a = "abcdefghijklmnopqrstuvwxyz";
  return a[Math.floor(Math.random() * 26)] + Math.random().toString(36).slice(2, 7).padEnd(5, "0");
};
export const cellKey = (row: string, col: string): string => `${row}:${col}`;

/** The ids of a row or column map, in order. */
export function sortedIds(map: Record<string, { order: number }> | undefined): string[] {
  return Object.entries(map || {}).sort(([a, x], [b, y]) => (x?.order ?? 0) - (y?.order ?? 0) || (a < b ? -1 : 1)).map(([id]) => id);
}

/** The table part of a block, normalized (maps always there). */
export function tableOf(d: TextBlock | null | undefined): TableData {
  const t = (d || {}) as Partial<TableData>;
  const obj = <T>(x: unknown): Record<string, T> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, T>) : {});
  return { rows: obj(t.rows), cols: obj(t.cols), cells: obj(t.cells), ...(t.header ? { header: true } : {}) };
}

/** An order to put an entry at `index` of `ids` (which are in order); renumbers the map when there is no room left. */
function orderAt<T extends { order: number }>(map: Record<string, T>, ids: string[], index: number): number {
  const a = index > 0 ? map[ids[index - 1]].order : null;
  const b = index < ids.length ? map[ids[index]].order : null;
  if (a == null && b == null) return 1024;
  if (a == null) return b! - 1024;
  if (b == null) return a + 1024;
  if (b - a > 1e-6) return (a + b) / 2;
  ids.forEach((id, i) => { map[id] = { ...map[id], order: (i + 1) * 1024 }; });
  return orderAt(map, ids, index);
}

const copy = (t: TableData): TableData => ({ rows: { ...t.rows }, cols: { ...t.cols }, cells: { ...t.cells }, ...(t.header ? { header: true } : {}) });

/** A new table: `grid` rows of HTML (padded to the widest row), or nRows × nCols empty cells. */
export function newTable(nRows: number, nCols: number, grid?: string[][], header = false): TableData {
  const t: TableData = { rows: {}, cols: {}, cells: {} };
  const w = grid ? Math.max(1, ...grid.map((r) => r.length)) : nCols;
  const h = grid ? Math.max(1, grid.length) : nRows;
  const cols = Array.from({ length: w }, (_, i) => { const id = shortId(); t.cols[id] = { order: (i + 1) * 1024 }; return id; });
  for (let i = 0; i < h; i++) {
    const r = shortId();
    t.rows[r] = { order: (i + 1) * 1024 };
    grid?.[i]?.forEach((html, j) => { const s = sanitize(html || ""); if (s) t.cells[cellKey(r, cols[j])] = s; });
  }
  if (header) t.header = true;
  return t;
}

export function insertRow(t0: TableData, index: number): { table: TableData; id: string } {
  const t = copy(t0), id = shortId();
  t.rows[id] = { order: orderAt(t.rows, sortedIds(t.rows), index) };
  return { table: t, id };
}
export function insertCol(t0: TableData, index: number): { table: TableData; id: string } {
  const t = copy(t0), id = shortId();
  t.cols[id] = { order: orderAt(t.cols, sortedIds(t.cols), index) };
  return { table: t, id };
}
export function deleteRow(t0: TableData, row: string): TableData {
  const t = copy(t0);
  delete t.rows[row];
  for (const k of Object.keys(t.cells)) if (k.split(":")[0] === row) delete t.cells[k];
  return t;
}
export function deleteCol(t0: TableData, col: string): TableData {
  const t = copy(t0);
  delete t.cols[col];
  for (const k of Object.keys(t.cells)) if (k.split(":")[1] === col) delete t.cells[k];
  return t;
}
function moveIn<T extends { order: number }>(map: Record<string, T>, id: string, delta: number): boolean {
  const ids = sortedIds(map), i = ids.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return false;
  const rest = ids.filter((x) => x !== id);
  map[id] = { ...map[id], order: orderAt(map, rest, j) };
  return true;
}
export function moveRow(t0: TableData, row: string, delta: number): TableData | null { const t = copy(t0); return moveIn(t.rows, row, delta) ? t : null; }
export function moveCol(t0: TableData, col: string, delta: number): TableData | null { const t = copy(t0); return moveIn(t.cols, col, delta) ? t : null; }

/** Puts a grid of HTML into the table from (row, col) on, adding rows and columns as needed. */
export function putGrid(t0: TableData, row: string, col: string, grid: string[][]): TableData {
  let t = copy(t0);
  const rowIds = sortedIds(t.rows), colIds = sortedIds(t.cols);
  const r0 = Math.max(0, rowIds.indexOf(row)), c0 = Math.max(0, colIds.indexOf(col));
  const w = Math.max(...grid.map((r) => r.length));
  while (colIds.length < c0 + w) { const x = insertCol(t, colIds.length); t = x.table; colIds.push(x.id); }
  while (rowIds.length < r0 + grid.length) { const x = insertRow(t, rowIds.length); t = x.table; rowIds.push(x.id); }
  grid.forEach((cells, i) => cells.forEach((html, j) => {
    const k = cellKey(rowIds[r0 + i], colIds[c0 + j]);
    const s = sanitize(html || "");
    if (s) t.cells[k] = s; else delete t.cells[k];
  }));
  return t;
}

/** The record of a table block (exactly the documented fields). */
export function tableRecord(order: number | undefined, t: TableData): TableBlock {
  return { type: "table", order: order ?? 1024, rows: t.rows, cols: t.cols, cells: t.cells, ...(t.header ? { header: true } : {}) } as TableBlock;
}

export const isEmptyTable = (t: TableData): boolean => Object.values(t.cells).every((h) => !String(h || "").replace(/<[^>]+>/g, "").replace(/&nbsp;|\s/g, ""));

// ---------------------------------------------------------------- grids: paste and copy
/** The first table in `html` as rows of cell HTML (and whether its first row is a header), or null. */
export function gridFromHtml(html: string): { grid: string[][]; header: boolean } | null {
  if (!/<table/i.test(html)) return null;
  const t = document.createElement("template");
  t.innerHTML = html;
  const table = t.content.querySelector("table");
  return table ? gridFromTable(table) : null;
}
export function gridFromTable(table: HTMLTableElement): { grid: string[][]; header: boolean } | null {
  const rows = [...table.querySelectorAll("tr")].filter((tr) => tr.closest("table") === table);
  const grid = rows.map((tr) => [...tr.children].filter((c) => c.tagName === "TD" || c.tagName === "TH").map((c) => sanitize(c.innerHTML).trim()));
  const kept = grid.filter((r) => r.length);
  if (!kept.length) return null;
  const first = rows.find((tr) => tr.children.length);
  const header = !!first && (first.parentElement?.tagName === "THEAD" || [...first.children].every((c) => c.tagName === "TH"));
  return { grid: kept, header };
}
/** Tab-separated text with at least two columns as rows of cell HTML, or null. */
export function gridFromTsv(text: string): string[][] | null {
  if (!text.includes("\t")) return null;
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const grid = lines.map((l) => l.split("\t").map((c) => escapeHtml(c.trim())));
  return Math.max(...grid.map((r) => r.length)) >= 2 ? grid : null;
}
export function gridToHtml(grid: string[][], header: boolean): string {
  const row = (r: string[], tag: string) => `<tr>${r.map((c) => `<${tag}>${c}</${tag}>`).join("")}</tr>`;
  const [first, ...rest] = grid;
  return `<table>${header && first ? `<thead>${row(first, "th")}</thead>` : ""}<tbody>${(header ? rest : grid).map((r) => row(r, "td")).join("")}</tbody></table>`;
}
export function gridToTsv(grid: string[][]): string {
  const text = (h: string) => { const t = document.createElement("template"); t.innerHTML = h.replace(/<br>/g, " "); return (t.content.textContent || "").replace(/[\t\n]/g, " "); };
  return grid.map((r) => r.map(text).join("\t")).join("\n");
}

// ---------------------------------------------------------------- DOM
export interface TableView { editable: boolean; collection: string | null; id: string; label: string }

/** The cell elements, by key. */
export const cellsOf = (wrap: Element): HTMLElement[] => [...wrap.querySelectorAll<HTMLElement>(".cdoc-text-cell")];

/** Draws a table block into its wrapper: the structure again when rows, columns or the header changed, otherwise only what changed (never the focused cell). */
export function drawTable(wrap: HTMLElement, data: TextBlock, v: TableView): void {
  const t = tableOf(data);
  const rows = sortedIds(t.rows), cols = sortedIds(t.cols);
  const sig = JSON.stringify([rows, cols, !!t.header, v.editable, v.collection]);
  let table = wrap.querySelector("table") as HTMLTableElement | null;
  if (!table || wrap.dataset.sig !== sig) {
    wrap.dataset.sig = sig;
    table = document.createElement("table");
    table.className = "cdoc-text-table";
    const cg = document.createElement("colgroup");
    for (const c of cols) { const col = document.createElement("col"); col.dataset.col = c; cg.append(col); }
    table.append(cg);
    const head = t.header && rows.length ? document.createElement("thead") : null;
    const body = document.createElement("tbody");
    if (head) table.append(head);
    table.append(body);
    rows.forEach((r, i) => {
      const tr = document.createElement("tr");
      tr.dataset.row = r;
      const th = !!head && i === 0;
      cols.forEach((c, j) => {
        const td = document.createElement(th ? "th" : "td");
        if (th) td.setAttribute("scope", "col");
        td.className = "cdoc-text-td";
        td.dataset.col = c;
        const cell = document.createElement("div");
        cell.className = "cdoc-text-cell";
        cell.dataset.cell = cellKey(r, c);
        if (v.editable) {
          cell.contentEditable = "true";
          cell.setAttribute("role", "textbox");
          cell.setAttribute("aria-multiline", "true");
          cell.setAttribute("aria-label", `${v.label}: table, ${th ? "header" : "row " + (head ? i : i + 1)}, column ${j + 1}`);
          cell.setAttribute("aria-keyshortcuts", "Shift+F10");
        }
        if (v.collection) cell.dataset.lmComment = `${v.collection}/${v.id}/cells/${cellKey(r, c)}`;
        td.append(cell);
        if (v.editable) {
          if (i === 0) td.append(button("cdoc-text-table-colh", `Column ${j + 1}`, c, "col"));
          if (j === 0) td.append(button("cdoc-text-table-rowh", `Row ${i + 1}`, r, "row"));
          const m = button("cdoc-text-cell-menu", "Table menu", cellKey(r, c), "cell");
          m.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 6.5 3.5 3.5 3.5-3.5"/></svg>`;
          td.append(m);
          const rz = document.createElement("span");
          rz.className = "cdoc-text-col-resize";
          rz.dataset.col = c;
          rz.title = "Drag to resize, double-click to reset";
          rz.setAttribute("aria-hidden", "true");
          td.append(rz);
        }
        tr.append(td);
      });
      (th ? head! : body).append(tr);
    });
    wrap.replaceChildren(table);
  }
  // Widths.
  let total = 0;
  for (const col of table.querySelectorAll<HTMLTableColElement>("col")) {
    const w = Math.max(MIN_COL_WIDTH, Number(t.cols[col.dataset.col!]?.width) || COL_WIDTH);
    total += w;
    const px = `${w}px`;
    if (col.style.width !== px) col.style.width = px;
  }
  table.style.width = `${total}px`;
  // Cells.
  const active = document.activeElement;
  for (const cell of cellsOf(table)) {
    if (cell === active) continue;
    const want = sanitize(t.cells[cell.dataset.cell!] || "");
    if (sanitize(cell.innerHTML) !== want) cell.innerHTML = want;
  }
}

function button(cls: string, label: string, key: string, kind: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.tabIndex = -1;
  b.dataset.key = key;
  b.dataset.kind = kind;
  b.setAttribute("aria-label", kind === "cell" ? label : `${label} menu`);
  b.setAttribute("aria-haspopup", "menu");
  if (kind === "col") b.innerHTML = `<svg viewBox="0 0 16 8" aria-hidden="true"><circle cx="4" cy="4" r="1.2"/><circle cx="8" cy="4" r="1.2"/><circle cx="12" cy="4" r="1.2"/></svg>`;
  if (kind === "row") b.innerHTML = `<svg viewBox="0 0 8 16" aria-hidden="true"><circle cx="4" cy="4" r="1.2"/><circle cx="4" cy="8" r="1.2"/><circle cx="4" cy="12" r="1.2"/></svg>`;
  return b;
}
