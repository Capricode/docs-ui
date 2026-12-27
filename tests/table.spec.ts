import { test, type Page } from "@playwright/test";
import { expect, mount, open } from "./helpers";

// A store in the page that logs every write (30 ms each) and can be changed
// "remotely" (window.remote(id, data)).
async function withStore(page: Page, records: [string, unknown][], attrs = 'collection="crew"'): Promise<void> {
  await mount(page, `<p id="before" tabindex="-1">Before</p><cdoc-text label="Notes" ${attrs}></cdoc-text>`);
  await page.evaluate(async (initial) => {
    const recs = new Map<string, unknown>(initial);
    const subs = new Set<(r: unknown[]) => void>();
    const all = () => [...recs].map(([id, data]) => ({ id, data }));
    const w = window as any;
    w.log = [];
    const write = async (op: () => void, entry: unknown) => { w.log.push(JSON.parse(JSON.stringify(entry))); await new Promise((r) => setTimeout(r, 30)); op(); subs.forEach((cb) => cb(all())); };
    w.store = {
      list: async () => all(),
      subscribe(cb: (r: unknown[]) => void) { subs.add(cb); return () => subs.delete(cb); },
      set: (id: string, data: unknown) => write(() => recs.set(id, data), ["set", id, data]),
      delete: (id: string) => write(() => recs.delete(id), ["delete", id]),
      all,
      get: (id: string) => recs.get(id),
    };
    w.remote = (id: string, data: unknown) => { recs.set(id, data); subs.forEach((cb) => cb(all())); };
    document.querySelector("cdoc-text")!.store = w.store;
  }, records);
  await expect(page.locator("cdoc-text .cdoc-blk").first()).toBeVisible();
}

const TABLE = {
  type: "table", order: 2048,
  rows: { r1: { order: 1 }, r2: { order: 2 } },
  cols: { c1: { order: 1 }, c2: { order: 2 } },
  cells: { "r1:c1": "Name", "r1:c2": "Role", "r2:c1": "Lea", "r2:c2": "Camera" },
};
const P = (text: string, order: number) => ({ type: "p", text, order, indent: 0 });

const cell = (page: Page, key: string) => page.locator(`cdoc-text .cdoc-text-cell[data-cell="${key}"]`);
const grid = (page: Page) => page.locator("cdoc-text .cdoc-text-table tr").evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll(".cdoc-text-cell")].map((c) => c.textContent)));
const stored = (page: Page, id: string) => page.evaluate((id) => (window as any).store.get(id), id);
const settle = (page: Page) => page.waitForFunction(() => {
  const el = document.querySelector("cdoc-text")!;
  return el.records.every((r) => JSON.stringify(r.data) === JSON.stringify((window as any).store.get(r.id)));
});
const orderedIds = (m: Record<string, { order: number }>) => Object.entries(m).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
const tableWrites = (page: Page) => page.evaluate(() => (window as any).log.filter((e: any) => e[0] === "set" && e[2].type === "table").map((e: any) => e[2]));

function expectShape(d: any): void {
  expect(d.type).toBe("table");
  expect(Object.keys(d).sort()).toEqual(expect.arrayContaining(["cells", "cols", "order", "rows", "type"]));
  for (const k of Object.keys(d)) expect(["type", "order", "rows", "cols", "cells", "header"]).toContain(k);
  for (const m of [d.rows, d.cols, d.cells]) { expect(Array.isArray(m)).toBe(false); expect(typeof m).toBe("object"); }
  for (const [id, r] of Object.entries<any>(d.rows)) { expect(id).toMatch(/^[a-z0-9]{1,12}$/); expect(typeof r.order).toBe("number"); }
  for (const [id, c] of Object.entries<any>(d.cols)) { expect(id).toMatch(/^[a-z0-9]{1,12}$/); expect(typeof c.order).toBe("number"); }
  for (const [k, v] of Object.entries<any>(d.cells)) { const [r, c] = k.split(":"); expect(d.rows[r]).toBeTruthy(); expect(d.cols[c]).toBeTruthy(); expect(typeof v).toBe("string"); }
  if ("header" in d) expect(d.header).toBe(true);
}

test.beforeEach(async ({ page }) => { await open(page); });

test("“/table” inserts a 3×3 table, header off; the written record has the documented shape", async ({ page }) => {
  await withStore(page, [["a", P("Crew", 1024)]]);
  await page.locator("cdoc-text .cdoc-blk-content").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/table");
  await expect(page.locator(".cdoc-text-menu .cdoc-text-item.cdoc-text-active .cdoc-text-label")).toHaveText("Table");
  await page.keyboard.press("Enter");
  await expect(page.locator("cdoc-text .cdoc-blk[data-type=table] tr")).toHaveCount(3);
  await expect(page.locator("cdoc-text .cdoc-text-cell")).toHaveCount(9);
  await expect(page.locator("cdoc-text thead")).toHaveCount(0);
  // The caret is in the first cell; typing goes into the cell.
  await page.keyboard.type("Lea");
  await settle(page);
  const rec = await page.evaluate(() => document.querySelector("cdoc-text")!.records.find((r) => r.data.type === "table")!);
  expectShape(rec.data);
  const d: any = rec.data;
  expect(Object.keys(d.rows)).toHaveLength(3);
  expect(Object.keys(d.cols)).toHaveLength(3);
  expect(d.header).toBeUndefined();
  expect(d.cells[`${orderedIds(d.rows)[0]}:${orderedIds(d.cols)[0]}`]).toBe("Lea");
  expect(Object.keys(d.cells)).toHaveLength(1);
  for (const w of await tableWrites(page)) expectShape(w);
  // A paragraph follows the table, to go on writing.
  await expect(page.locator("cdoc-text .cdoc-blk").last()).toHaveAttribute("data-type", "p");
});

test("“|a|b|” and Enter turns the paragraph into a table with that row", async ({ page }) => {
  await withStore(page, [["a", P("", 1024)]]);
  await page.locator("cdoc-text .cdoc-blk-content").first().click();
  await page.keyboard.type("|Name|Role|");
  await page.keyboard.press("Enter");
  await expect(page.locator("cdoc-text .cdoc-blk").first()).toHaveAttribute("data-type", "table");
  expect(await grid(page)).toEqual([["Name", "Role"], ["", ""]]);
  // The caret is in the new row.
  await page.keyboard.type("Lea");
  expect(await grid(page)).toEqual([["Name", "Role"], ["Lea", ""]]);
  await settle(page);
  const d: any = await stored(page, "a");
  expectShape(d);
  expect(d.order).toBe(1024);
  expect(Object.values(d.cells).sort()).toEqual(["Lea", "Name", "Role"]);
});

test("Tab and Shift+Tab move cell to cell; Tab in the last cell adds a row; Enter is a line break", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await cell(page, "r1:c1").click();
  await page.keyboard.press("Tab");
  await expect(cell(page, "r1:c2")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cell(page, "r2:c1")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cell(page, "r1:c2")).toBeFocused();
  await cell(page, "r2:c2").click();
  await page.keyboard.press("Tab");
  await expect(page.locator("cdoc-text .cdoc-text-table tr")).toHaveCount(3);
  await page.keyboard.type("Tim");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Sound");
  await settle(page);
  const d: any = await stored(page, "t");
  expectShape(d);
  const rows = orderedIds(d.rows);
  expect(rows.slice(0, 2)).toEqual(["r1", "r2"]);
  expect(d.cells[`${rows[2]}:c1`]).toMatch(/^Tim(<br>|\n)Sound$/); // a line break, as Shift+Enter in text blocks
});

test("arrows move between rows and leave the table at its edges", async ({ page }) => {
  await withStore(page, [["a", P("Above", 1024)], ["t", TABLE], ["b", P("Below", 4096)]]);
  await page.locator('cdoc-text .cdoc-blk[data-id="a"] .cdoc-blk-content').click();
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, "r1:c1")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, "r2:c1")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator('cdoc-text .cdoc-blk[data-id="b"] .cdoc-blk-content')).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(cell(page, "r2:c1")).toBeFocused();
  await cell(page, "r1:c2").click();
  await page.keyboard.press("ArrowUp");
  await expect(page.locator('cdoc-text .cdoc-blk[data-id="a"] .cdoc-blk-content')).toBeFocused();
  // Left at the start of a cell goes to the previous cell's end.
  await cell(page, "r2:c1").click();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowLeft");
  await expect(cell(page, "r1:c2")).toBeFocused();
});

test("rows and columns: insert, move and delete through the menus write orders, never arrays", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  const menu = page.locator(".cdoc-text-menu[role=menu]");
  const choose = (label: string) => menu.getByRole("menuitem", { name: label, exact: true }).click();
  // The focused cell's menu button (keyboard: Shift+F10).
  await cell(page, "r2:c1").click();
  await page.keyboard.press("Shift+F10");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await choose("Insert row above");
  await settle(page);
  let d: any = await stored(page, "t");
  expectShape(d);
  let rows = orderedIds(d.rows);
  expect(rows).toHaveLength(3);
  expect(rows[0]).toBe("r1");
  expect(rows[2]).toBe("r2");
  expect(d.rows[rows[1]].order).toBeGreaterThan(1);
  expect(d.rows[rows[1]].order).toBeLessThan(2);
  expect(await grid(page)).toEqual([["Name", "Role"], ["", ""], ["Lea", "Camera"]]);
  // Move a row up with the row handle.
  await page.locator('cdoc-text tr[data-row="r2"] .cdoc-text-table-rowh').click({ force: true });
  await choose("Move row up");
  await settle(page);
  expect(await grid(page)).toEqual([["Name", "Role"], ["Lea", "Camera"], ["", ""]]);
  // Columns through the column handle.
  await page.locator('cdoc-text .cdoc-text-table-colh[data-key="c1"]').click({ force: true });
  await choose("Insert column right");
  await settle(page);
  d = await stored(page, "t");
  const cols = orderedIds(d.cols);
  expect(cols).toHaveLength(3);
  expect([cols[0], cols[2]]).toEqual(["c1", "c2"]);
  await page.locator('cdoc-text .cdoc-text-table-colh[data-key="c2"]').click({ force: true });
  await choose("Move column left");
  await settle(page);
  expect(await grid(page)).toEqual([["Name", "Role", ""], ["Lea", "Camera", ""], ["", "", ""]]);
  await page.locator('cdoc-text .cdoc-text-table-colh[data-key="c2"]').click({ force: true });
  await choose("Delete column");
  await settle(page);
  expect(await grid(page)).toEqual([["Name", ""], ["Lea", ""], ["", ""]]);
  rows = orderedIds((await stored(page, "t")).rows);
  await page.locator(`cdoc-text tr[data-row="${rows[2]}"] .cdoc-text-table-rowh`).click({ force: true });
  await choose("Delete row");
  await settle(page);
  d = await stored(page, "t");
  expectShape(d);
  expect(d.cells).toEqual({ "r1:c1": "Name", "r2:c1": "Lea" });
  for (const w of await tableWrites(page)) expectShape(w);
});

test("the header row toggle puts the first row in a thead", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await cell(page, "r1:c1").click();
  await page.locator('cdoc-text .cdoc-text-td:has([data-cell="r1:c1"]) .cdoc-text-cell-menu').click();
  const item = page.locator(".cdoc-text-menu").getByRole("menuitemcheckbox", { name: "Header row" });
  await expect(item).toHaveAttribute("aria-checked", "false");
  await item.click();
  await expect(page.locator("cdoc-text thead th")).toHaveCount(2);
  await expect(page.locator("cdoc-text thead th").first()).toHaveText("Name");
  await expect(cell(page, "r1:c1")).toBeFocused();
  await settle(page);
  expect((await stored(page, "t")).header).toBe(true);
  // Off again: the key goes.
  await page.locator('cdoc-text .cdoc-text-td:has([data-cell="r1:c1"]) .cdoc-text-cell-menu').click();
  await page.locator(".cdoc-text-menu").getByRole("menuitemcheckbox", { name: "Header row" }).click();
  await expect(page.locator("cdoc-text thead")).toHaveCount(0);
  await settle(page);
  expect("header" in (await stored(page, "t"))).toBe(false);
});

test("dragging a column border stores its width; double-click resets it", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  const rz = page.locator('cdoc-text tr[data-row="r1"] .cdoc-text-col-resize[data-col="c1"]');
  const before = await page.locator('cdoc-text col[data-col="c1"]').evaluate((c) => c.getBoundingClientRect().width);
  const box = (await rz.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await settle(page);
  const w = (await stored(page, "t")).cols.c1.width;
  expect(Math.abs(w - (before + 60))).toBeLessThanOrEqual(2);
  await expect.poll(() => page.locator('cdoc-text col[data-col="c1"]').evaluate((c) => Math.round(c.getBoundingClientRect().width))).toBe(w);
  // Drawn again from the record (a reload) keeps it.
  await page.evaluate(() => { const el = document.querySelector("cdoc-text") as any; const s = el.store; el.store = null; el.store = s; });
  await expect.poll(() => page.locator('cdoc-text col[data-col="c1"]').evaluate((c) => Math.round(c.getBoundingClientRect().width))).toBe(w);
  await rz.dblclick();
  await settle(page);
  expect((await stored(page, "t")).cols.c1).toEqual({ order: 1 });
});

async function paste(page: Page, data: Record<string, string>): Promise<void> {
  await page.evaluate((data) => {
    const dt = new DataTransfer();
    for (const [k, v] of Object.entries(data)) dt.setData(k, v);
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, data);
}

test("pasting an HTML table (Google Sheets, Excel) or TSV makes a table block", async ({ page }) => {
  await withStore(page, [["a", P("Crew", 1024)], ["b", P("", 2048)]]);
  await page.locator('cdoc-text .cdoc-blk[data-id="b"] .cdoc-blk-content').click();
  await paste(page, {
    "text/html": '<meta charset="utf-8"><google-sheets-html-origin><style>td{}</style><table><thead><tr><th>Name</th><th>Role</th></tr></thead><tbody><tr><td style="color:red"><b>Lea</b></td><td>Camera</td></tr></tbody></table></google-sheets-html-origin>',
    "text/plain": "Name\tRole\nLea\tCamera",
  });
  const tables = page.locator("cdoc-text .cdoc-blk[data-type=table]");
  await expect(tables).toHaveCount(1);
  expect(await grid(page)).toEqual([["Name", "Role"], ["Lea", "Camera"]]);
  await expect(page.locator("cdoc-text thead th")).toHaveCount(2);
  await expect(tables.locator("b")).toHaveText("Lea");
  // TSV in a new paragraph.
  await page.locator("cdoc-text .cdoc-blk").last().locator(".cdoc-blk-content").click();
  await paste(page, { "text/plain": "Truck\t1\nVan\t2\nCar\t3\n" });
  await expect(tables).toHaveCount(2);
  expect(await tables.nth(1).locator("tr").evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll(".cdoc-text-cell")].map((c) => c.textContent)))).toEqual([["Truck", "1"], ["Van", "2"], ["Car", "3"]]);
  await settle(page);
  const recs = await page.evaluate(() => document.querySelector("cdoc-text")!.records.map((r) => r.data));
  expect(recs.map((r: any) => r.type)).toEqual(["p", "table", "table", "p"]);
  for (const r of recs.filter((r: any) => r.type === "table")) expectShape(r);
  expect((recs[1] as any).header).toBe(true);
  expect(Object.values((recs[1] as any).cells)).toContain("<b>Lea</b>");
});

test("pasting cells into a cell fills the grid from the caret on and grows it", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await cell(page, "r2:c2").click();
  await paste(page, { "text/plain": "Sound\tTruck\nLight\tVan" });
  expect(await grid(page)).toEqual([["Name", "Role", ""], ["Lea", "Sound", "Truck"], ["", "Light", "Van"]]);
  await settle(page);
  const d: any = await stored(page, "t");
  expectShape(d);
  expect(orderedIds(d.rows)).toHaveLength(3);
  expect(orderedIds(d.cols)).toHaveLength(3);
  // One cell of text: into the cell at the caret.
  await cell(page, "r1:c1").click();
  await page.keyboard.press("End");
  await paste(page, { "text/plain": " (crew)" });
  await expect(cell(page, "r1:c1")).toHaveText("Name (crew)");
});

test("copying chosen cells gives an HTML table and TSV", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await cell(page, "r1:c1").click();
  await cell(page, "r2:c2").click({ modifiers: ["Shift"] });
  await expect(page.locator("cdoc-text .cdoc-text-cell-sel")).toHaveCount(4);
  const out = await page.evaluate(() => {
    const dt = new DataTransfer();
    document.activeElement!.dispatchEvent(new ClipboardEvent("copy", { clipboardData: dt, bubbles: true, cancelable: true }));
    return { html: dt.getData("text/html"), text: dt.getData("text/plain") };
  });
  expect(out.text).toBe("Name\tRole\nLea\tCamera");
  expect(out.html).toContain("<table>");
  expect(out.html).toContain("<td>Camera</td>");
});

test("a remote change draws again without losing the focused cell's typing or caret", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await cell(page, "r2:c2").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" A");
  await settle(page);
  // Someone else changes another cell, then adds a row.
  await page.evaluate(() => { const w = window as any; const d = w.store.get("t"); w.remote("t", { ...d, cells: { ...d.cells, "r1:c1": "Person" } }); });
  await expect(cell(page, "r1:c1")).toHaveText("Person");
  await expect(cell(page, "r2:c2")).toBeFocused();
  await page.evaluate(() => { const w = window as any; const d = w.store.get("t"); w.remote("t", { ...d, rows: { ...d.rows, r3: { order: 3 } }, cells: { ...d.cells, "r3:c1": "Tim" } }); });
  await expect(page.locator("cdoc-text .cdoc-text-table tr")).toHaveCount(3);
  await expect(cell(page, "r2:c2")).toBeFocused();
  await page.keyboard.type("B");
  await expect(cell(page, "r2:c2")).toHaveText("Camera AB");
  await settle(page);
  const d: any = await stored(page, "t");
  expect(d.cells).toMatchObject({ "r1:c1": "Person", "r2:c2": "Camera AB", "r3:c1": "Tim" });
});

test("presence: our caret in a cell goes out with the cell; theirs draws inside the cell", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await page.evaluate(() => {
    const w = window as any;
    const subs = new Set<(l: unknown[]) => void>();
    w.sets = [];
    w.fake = { set(p: unknown) { w.sets.push(JSON.parse(JSON.stringify(p))); }, subscribe(cb: (l: unknown[]) => void) { subs.add(cb); return () => subs.delete(cb); }, emit(l: unknown[]) { subs.forEach((cb) => cb(l)); } };
    (document.querySelector("cdoc-text") as any).presence = w.fake;
  });
  await cell(page, "r2:c2").click();
  await page.keyboard.press("End");
  await expect.poll(() => page.evaluate(() => (window as any).sets.at(-1)?.cdocText)).toEqual({ collection: "crew", block: "t", cell: "r2:c2", anchor: 6, focus: 6 });
  await page.evaluate(() => (window as any).fake.emit([{ id: "ana", name: "Ana", color: "#0f766e", state: { cdocText: { collection: "crew", block: "t", cell: "r2:c1", anchor: 0, focus: 3 } } }]));
  await expect(page.locator("cdoc-text .cdoc-text-who")).toHaveCount(1);
  const { bar, sel, c } = await page.evaluate(() => ({
    bar: document.querySelector("cdoc-text .cdoc-text-who-bar")!.getBoundingClientRect().toJSON(),
    sel: document.querySelector("cdoc-text .cdoc-text-who-sel")!.getBoundingClientRect().toJSON(),
    c: document.querySelector('cdoc-text [data-cell="r2:c1"]')!.getBoundingClientRect().toJSON(),
  }));
  for (const r of [bar, sel]) { expect(r.left).toBeGreaterThanOrEqual(c.left - 1); expect(r.right).toBeLessThanOrEqual(c.right + 1); expect(r.top).toBeGreaterThanOrEqual(c.top - 1); expect(r.bottom).toBeLessThanOrEqual(c.bottom + 1); }
});

test("comments: each cell is marked as the field cells/<row>:<col>", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await expect(cell(page, "r2:c2")).toHaveAttribute("data-lm-comment", "crew/t/cells/r2:c2");
  await page.evaluate(() => { (window as any).opened = []; (window as any).lm = { comments: { open: (p: unknown) => (window as any).opened.push(p) } }; });
  await cell(page, "r2:c2").click();
  await page.keyboard.press("Shift+F10");
  await page.locator(".cdoc-text-menu").getByRole("menuitem", { name: "Comment" }).click();
  expect(await page.evaluate(() => (window as any).opened)).toEqual([{ record: ["crew", "t", "cells/r2:c2"], quote: "Camera" }]);
  await page.evaluate(() => { delete (window as any).lm; });
});

test("comments: no Comment where the viewer can't comment (lm.comments.available false)", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await page.evaluate(() => { (window as any).lm = { comments: { open: () => {}, available: false } }; });
  await cell(page, "r2:c2").click();
  await page.keyboard.press("Shift+F10");
  const menu = page.locator(".cdoc-text-menu");
  await expect(menu.getByRole("menuitem", { name: "Delete table" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Comment" })).toHaveCount(0);
  await page.evaluate(() => { delete (window as any).lm; });
});

test("Backspace in the first cell of an empty table turns it into a paragraph", async ({ page }) => {
  await withStore(page, [["t", { ...TABLE, cells: {} }]]);
  await cell(page, "r1:c1").click();
  await page.keyboard.press("Backspace");
  await expect(page.locator("cdoc-text .cdoc-blk").first()).toHaveAttribute("data-type", "p");
  await expect(page.locator("cdoc-text .cdoc-blk-content").first()).toBeFocused();
  await settle(page);
  expect(await stored(page, "t")).toEqual({ type: "p", text: "", indent: 0, order: 2048 });
});

test("read-only renders the table without editing or handles; print shows borders and repeats the header", async ({ page }) => {
  await withStore(page, [["t", { ...TABLE, header: true }]], 'collection="crew" readonly');
  await expect(page.locator("cdoc-text thead th")).toHaveCount(2);
  await expect(page.locator("cdoc-text .cdoc-text-cell[contenteditable]")).toHaveCount(0);
  await expect(page.locator("cdoc-text .cdoc-text-cell-menu, cdoc-text .cdoc-text-table-rowh, cdoc-text .cdoc-text-col-resize")).toHaveCount(0);
  expect(await grid(page)).toEqual([["Name", "Role"], ["Lea", "Camera"]]);
  await mount(page, "");
  await withStore(page, [["t", { ...TABLE, header: true }]]);
  await page.emulateMedia({ media: "print" });
  const s = await page.evaluate(() => {
    const td = document.querySelector("cdoc-text td")!, thead = document.querySelector("cdoc-text thead")!;
    const vis = [...document.querySelectorAll("cdoc-text .cdoc-text-cell-menu, cdoc-text .cdoc-text-table-rowh, cdoc-text .cdoc-text-table-colh, cdoc-text .cdoc-text-col-resize")].filter((e) => getComputedStyle(e).display !== "none").length;
    return { border: getComputedStyle(td).borderTopStyle, thead: getComputedStyle(thead).display, vis };
  });
  expect(s).toEqual({ border: "solid", thead: "table-header-group", vis: 0 });
  await page.emulateMedia({ media: "screen" });
});

test("on a phone the table scrolls sideways inside its block, never the page; the menu button opens by tap", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const wide = { ...TABLE, cols: { c1: { order: 1, width: 260 }, c2: { order: 2, width: 260 } } };
  await withStore(page, [["t", wide]]);
  const page_ = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(page_.sw).toBeLessThanOrEqual(page_.cw);
  const wrap = page.locator("cdoc-text .cdoc-text-table-wrap");
  const w = await wrap.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, ox: getComputedStyle(el).overflowX }));
  expect(w.ox).toBe("auto");
  expect(w.sw).toBeGreaterThan(w.cw);
  await cell(page, "r1:c1").click();
  const btn = page.locator('cdoc-text .cdoc-text-td:has([data-cell="r1:c1"]) .cdoc-text-cell-menu');
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(page.locator(".cdoc-text-menu").getByRole("menuitem", { name: "Insert row below" })).toBeVisible();
});

test.describe("touch", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
  test("on a touch screen the handles give way to the focused cell's menu button, opened by a tap", async ({ page }) => {
    await open(page);
    await withStore(page, [["t", TABLE]]);
    await cell(page, "r2:c1").tap();
    await expect(cell(page, "r2:c1")).toBeFocused();
    await expect(page.locator("cdoc-text .cdoc-text-table-rowh").first()).toBeHidden();
    const btn = page.locator('cdoc-text .cdoc-text-td:has([data-cell="r2:c1"]) .cdoc-text-cell-menu');
    await expect(btn).toBeVisible();
    expect((await btn.boundingBox())!.width).toBeGreaterThanOrEqual(28);
    await btn.tap();
    await page.locator(".cdoc-text-menu").getByRole("menuitem", { name: "Insert row below" }).tap();
    await expect(page.locator("cdoc-text .cdoc-text-table tr")).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
});

test("inline formatting and the bubble work in cells", async ({ page }) => {
  await withStore(page, [["t", TABLE]]);
  await cell(page, "r2:c2").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Home");
  await expect(page.locator(".cdoc-text-bubble")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+b");
  await settle(page);
  expect((await stored(page, "t")).cells["r2:c2"]).toBe("<b>Camera</b>");
  await page.locator('.cdoc-text-bubble [data-cmd="italic"]').click();
  await settle(page);
  expect((await stored(page, "t")).cells["r2:c2"]).toMatch(/^<(b|i)><(b|i)>Camera<\/(b|i)><\/(b|i)>$/);
});
