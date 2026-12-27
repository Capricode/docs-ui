// <cdoc-text>: rich text in blocks, the Note template's model and editor
// (Capricode Docs examples/docs/note/app.js, made to mount several times on a
// page as in livemotion/shared/blocks.js). One record per block:
//   { type, text, order, indent?, checked?, ref? }
// `text` is inline HTML (b, i, u, s, code, a, br, mark) for text blocks and
// plain text for code blocks.
//
// The element doesn't talk to a database. It takes a store:
//   el.store = { list(), subscribe(cb), set(id, data), delete(id) }
// (lm.js's recordStore(collection) makes one from lm.db). Everything it uses
// from the page runtime (`lm.ui`, `lm.comments`) is optional.
//
// Same block types, "/" menu, Markdown shortcuts, formatting bubble, block
// menu, drag to move, paste, write mode on touch screens, comments on a block
// or a selection, other people's carets (presence), tables (table.ts).
import { upgradeProperties } from "../upgrade";
import { TextPresence, type TextPresenceAdapter } from "./presence";
import { checkAttributes, typeOf, warn } from "../debug";
import {
  INLINE_MD, MAX_INDENT, SHORTCUTS, TYPES, caretOffset, caretRect, collapsed, editableOfNode, escapeHtml, extractAfter, htmlBlocks, htmlToText,
  newId, onEdgeLine, rangeOf, safeHref, sanitize, setCaret, textBlocks, textToHtml, type TextBlock,
} from "./html";
import {
  MIN_COL_WIDTH, cellKey, deleteCol, deleteRow, drawTable, gridFromHtml, gridFromTsv, gridToHtml, gridToTsv, insertCol, insertRow,
  isEmptyTable, moveCol, moveRow, newTable, putGrid, sortedIds, tableOf, tableRecord, type TableData,
} from "./table";

export type { TextBlock };
export interface TextRecord { id: string; data: TextBlock }
export interface TextStore {
  list(): Promise<TextRecord[]> | TextRecord[];
  subscribe(cb: (records: TextRecord[]) => void): (() => void) | void;
  set(id: string, data: TextBlock): Promise<unknown>;
  delete(id: string): Promise<unknown>;
}
export interface TextChangeDetail { records: TextRecord[]; empty: boolean }

// Public properties, in the order to apply ones set before the upgrade.
const PROPS = ["readOnly", "placeholder", "label", "collection", "pickImage", "imageUrl", "store", "presence"] as const;
const ATTRS = ["placeholder", "label", "empty", "readonly", "collection"] as const;

// The page runtime, when there is one (feature-detected, never required).
type Lm = {
  ui?: { toast?: (msg: string, o?: object) => void; writing?: (on: boolean) => void; viewport?: { top: number; bottom: number }; onViewport?: (cb: () => void) => void };
  comments?: { open?: (place: object) => void; ui?: (o: object) => void };
};
const lm = (): Lm | undefined => (globalThis as { lm?: Lm }).lm;

// ---------------------------------------------------------------- shared menus, made on first use
interface UI {
  slashEl: HTMLDivElement;
  blockMenuEl: HTMLDivElement;
  bubble: HTMLDivElement;
  writebar: HTMLDivElement;
  slash: { inst: CdocText; id: string; start: number; end: number; index: number; items: [string, (typeof TYPES)[string]][] } | null;
  menuFor: { inst: CdocText; id: string; cell?: string } | null;
  writing: boolean;
  writingInst: CdocText | null;
  writingId: string | null;
  markFades: () => void;
}
let ui: UI | null = null;
const instances = new Set<CdocText>();
const instOf = (node: Node | null | undefined): CdocText | null => { for (const i of instances) if (node && i.contains(node)) return i; return null; };
const activeInst = () => instOf(document.activeElement);
const TOUCH = typeof matchMedia === "function" ? matchMedia("(hover: none) and (pointer: coarse)") : ({ matches: false } as MediaQueryList);

function makeUI(): UI {
  if (ui) return ui;
  const el = (html: string) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild as HTMLDivElement; };
  const slashEl = el('<div class="cdoc-text-menu" role="listbox" aria-label="Blocks" hidden></div>');
  const blockMenuEl = el('<div class="cdoc-text-menu" role="menu" aria-label="Block" hidden></div>');
  const bubble = el(`<div class="cdoc-text-bubble" role="toolbar" aria-label="Format" hidden>
    <button type="button" data-cmd="bold" class="cdoc-text-fmt" title="Bold (⌘B)" aria-label="Bold"><b>B</b></button>
    <button type="button" data-cmd="italic" class="cdoc-text-fmt" title="Italic (⌘I)" aria-label="Italic"><i>I</i></button>
    <button type="button" data-cmd="underline" class="cdoc-text-fmt" title="Underline (⌘U)" aria-label="Underline"><u>U</u></button>
    <button type="button" data-cmd="strikeThrough" class="cdoc-text-fmt" title="Strikethrough (⌘⇧S)" aria-label="Strikethrough"><s>S</s></button>
    <button type="button" data-cmd="code" class="cdoc-text-fmt" title="Code (⌘E)" aria-label="Code"><code>&lt;/&gt;</code></button>
    <button type="button" data-cmd="link" class="cdoc-text-fmt" title="Link (⌘K)" aria-label="Link">Link</button>
    <span class="cdoc-text-sep" aria-hidden="true"></span>
    <button type="button" data-cmd="comment" class="cdoc-text-comment" title="Comment (⌘⌥M)" aria-label="Comment"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3.5h10v7H7l-3 2.5v-2.5H3z"/></svg>Comment</button>
  </div>`);
  const ic = (d: string) => `<svg class="cdoc-text-i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const writebar = el(`<div class="cdoc-text-writebar" role="toolbar" aria-label="Format" hidden><div class="cdoc-text-wb-panel"><div class="cdoc-text-wb-tools">
    <button type="button" data-cmd="comment" class="cdoc-text-wb-comment" tabindex="-1" aria-label="Comment">${ic('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/>')}</button>
    <button type="button" data-act="type" tabindex="-1" aria-label="Turn into">${ic('<path d="M4 7V4h16v3M9 20h6M12 4v16"/>')}</button>
    <span class="cdoc-text-sep" aria-hidden="true"></span>
    <button type="button" data-cmd="bold" class="cdoc-text-fmt" tabindex="-1" aria-label="Bold">${ic('<path d="M7 5h6.5a3.5 3.5 0 0 1 0 7H7zM7 12h7.5a3.5 3.5 0 0 1 0 7H7z"/>')}</button>
    <button type="button" data-cmd="italic" class="cdoc-text-fmt" tabindex="-1" aria-label="Italic">${ic('<path d="M19 4h-9M14 20H5M15 4 9 20"/>')}</button>
    <button type="button" data-cmd="underline" class="cdoc-text-fmt" tabindex="-1" aria-label="Underline">${ic('<path d="M6 4v6a6 6 0 0 0 12 0V4M4 20h16"/>')}</button>
    <button type="button" data-cmd="strikeThrough" class="cdoc-text-fmt" tabindex="-1" aria-label="Strikethrough">${ic('<path d="M16 4H9a3 3 0 0 0-2.8 4M14 12a4 4 0 0 1 0 8H6M4 12h16"/>')}</button>
    <button type="button" data-cmd="code" class="cdoc-text-fmt" tabindex="-1" aria-label="Code">${ic('<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>')}</button>
    <button type="button" data-cmd="link" class="cdoc-text-fmt" tabindex="-1" aria-label="Link">${ic('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>')}</button>
    <span class="cdoc-text-sep cdoc-text-fmt-sep" aria-hidden="true"></span>
    <button type="button" data-act="bullet" class="cdoc-text-wb-blk" tabindex="-1" aria-label="Bulleted list">${ic('<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>')}</button>
    <button type="button" data-act="todo" class="cdoc-text-wb-blk" tabindex="-1" aria-label="To-do">${ic('<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="m8.5 12 2.5 2.5 4.5-5"/>')}</button>
    <button type="button" data-act="outdent" class="cdoc-text-wb-blk" tabindex="-1" aria-label="Outdent">${ic('<path d="M21 6H11M21 12H11M21 18H11M7 8l-4 4 4 4"/>')}</button>
    <button type="button" data-act="indent" class="cdoc-text-wb-blk" tabindex="-1" aria-label="Indent">${ic('<path d="M21 6H11M21 12H11M21 18H11M3 8l4 4-4 4"/>')}</button>
  </div><button type="button" data-act="done" class="cdoc-text-wb-done" tabindex="-1" aria-label="Done">${ic('<path d="M20 6 9 17l-5-5"/>')}</button></div></div>`);
  document.body.append(slashEl, blockMenuEl, bubble, writebar);
  const u: UI = { slashEl, blockMenuEl, bubble, writebar, slash: null, menuFor: null, writing: false, writingInst: null, writingId: null, markFades: () => {} };
  ui = u;

  bubble.addEventListener("mousedown", (e) => e.preventDefault());
  bubble.addEventListener("click", (e) => { const b = (e.target as Element).closest("button") as HTMLButtonElement | null; if (b) format(b.dataset.cmd!); });
  window.addEventListener("blur", () => { bubble.hidden = true; });
  document.addEventListener("selectionchange", () => requestAnimationFrame(showBubble));
  blockMenuEl.addEventListener("mousedown", (e) => { if (u.writing) e.preventDefault(); });
  blockMenuEl.addEventListener("keydown", (e) => {
    const items = [...blockMenuEl.querySelectorAll<HTMLElement>(".cdoc-text-item")];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    if (e.key === "Escape") { const m = u.menuFor; closeBlockMenu(); if (m?.cell) m.inst.focusCell(m.id, m.cell); else if (m) m.inst.focusBlock(m.id); }
  });
  document.addEventListener("mousedown", (e) => {
    const t = e.target as Element;
    if (!blockMenuEl.hidden && !blockMenuEl.contains(t) && !t.closest?.('.cdoc-blk-handle, .cdoc-text-table-colh, .cdoc-text-table-rowh, .cdoc-text-cell-menu, .cdoc-text-writebar [data-act="type"]')) closeBlockMenu();
    if (!slashEl.hidden && !slashEl.contains(t)) closeSlash();
  });
  window.addEventListener("scroll", () => { if (u.slash) place(slashEl, caretRect()); if (!bubble.hidden) showBubble(); }, { passive: true });
  window.addEventListener("pagehide", () => instances.forEach((i) => i.flush()));
  document.addEventListener("visibilitychange", () => { if (document.hidden) instances.forEach((i) => i.flush()); });
  writebar.addEventListener("mousedown", (e) => e.preventDefault());
  writebar.addEventListener("click", onWritebar);
  const tools = writebar.querySelector(".cdoc-text-wb-tools") as HTMLElement;
  const mark = () => { tools.classList.toggle("cdoc-text-more-l", tools.scrollLeft > 2); tools.classList.toggle("cdoc-text-more-r", tools.scrollLeft + tools.clientWidth < tools.scrollWidth - 2); };
  tools.addEventListener("scroll", mark, { passive: true });
  new ResizeObserver(mark).observe(tools);
  u.markFades = mark;
  lm()?.ui?.onViewport?.(() => { if (u.writing) requestAnimationFrame(keepCaretVisible); });
  return u;
}

function toast(e: unknown, inst?: CdocText | null): void {
  const msg = (e as { message?: string })?.message || String(e);
  inst?.dispatchEvent(new CustomEvent("cdoc-error", { bubbles: true, detail: { error: e, message: msg } }));
  const t = lm()?.ui?.toast;
  if (t) t(msg, { type: "error" }); else console.error("cdoc-text:", e);
}

// ---------------------------------------------------------------- inline formatting, bubble, comments
function inCode(node: Node | null | undefined): Element | null { const el = node?.nodeType === 1 ? (node as Element) : node?.parentElement; return el?.closest(".cdoc-blk-content code, .cdoc-text-cell code") ?? null; }
function selectedContent(): HTMLElement | null {
  const s = document.getSelection();
  if (!s || !s.rangeCount || s.isCollapsed) return null;
  const c = editableOfNode(s.anchorNode);
  return c && s.focusNode && c.contains(s.focusNode) && instOf(c) ? c : null;
}
function format(cmd: string): void {
  const s = document.getSelection();
  if (!s || !s.rangeCount) return;
  if (cmd === "comment") return commentOnSelection();
  if (cmd === "link") {
    const a = (s.anchorNode?.nodeType === 1 ? (s.anchorNode as Element) : s.anchorNode?.parentElement)?.closest("a");
    const url = prompt("Link", a?.getAttribute("href") || "https://");
    if (url === null) return;
    if (a) s.selectAllChildren(a);
    if (!url.trim() || url.trim() === "https://") document.execCommand("unlink");
    else { const h = safeHref(url); if (!h) { toast(new Error("Links start with https://, http://, mailto: or tel:"), instOf(s.anchorNode)); return; } document.execCommand("createLink", false, h); }
  } else if (cmd === "code") {
    const code = inCode(s.anchorNode);
    if (code) code.replaceWith(...code.childNodes);
    else if (!s.isCollapsed) {
      const r = s.getRangeAt(0);
      const el = document.createElement("code");
      el.textContent = r.toString();
      r.deleteContents();
      r.insertNode(el);
      s.selectAllChildren(el);
    }
  } else document.execCommand(cmd);
  const c = editableOfNode(s.anchorNode);
  const inst = instOf(c);
  if (inst && c) inst.commit(c, { later: true });
  showBubble();
}
function commentOnSelection(): void {
  const c = selectedContent();
  if (!c || !ui) return;
  const inst = instOf(c);
  if (!inst?.canComment()) return;
  const quote = document.getSelection()!.toString().replace(/\s+/g, " ").trim().slice(0, 200);
  document.getSelection()!.removeAllRanges();
  ui.bubble.hidden = true;
  inst.comment((c.closest(".cdoc-blk") as HTMLElement).dataset.id!, quote, c.dataset.cell);
}
function showBubble(): void {
  if (!ui) return;
  if (ui.writing) { ui.bubble.hidden = true; updateWritebar(); return; }
  const s = document.getSelection();
  const c = selectedContent();
  if (!s || !c || !s.toString().trim() || !document.hasFocus()) { ui.bubble.hidden = true; return; }
  const rect = s.getRangeAt(0).getBoundingClientRect();
  if (!rect.width && !rect.height) { ui.bubble.hidden = true; return; }
  const inst = instOf(c)!;
  const formats = inst.canEdit() && c.isContentEditable && !TYPES[inst.current((c.closest(".cdoc-blk") as HTMLElement).dataset.id!)?.type ?? "p"]?.plain;
  const comments = inst.canComment();
  if (!formats && !comments) { ui.bubble.hidden = true; return; }
  ui.bubble.classList.toggle("cdoc-text-read", !formats);
  ui.bubble.classList.toggle("cdoc-text-no-comment", !comments);
  ui.bubble.hidden = false;
  if (formats) for (const b of ui.bubble.querySelectorAll<HTMLButtonElement>("button.cdoc-text-fmt")) b.classList.toggle("cdoc-text-on", commandOn(b.dataset.cmd!, s));
  const w = ui.bubble.offsetWidth, h = ui.bubble.offsetHeight;
  const top = rect.top - h - 8 < 4 ? rect.bottom + 8 : rect.top - h - 8;
  ui.bubble.style.top = `${top}px`;
  ui.bubble.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2))}px`;
}
function commandOn(cmd: string, s: Selection): boolean {
  try { return cmd === "code" ? !!inCode(s.anchorNode) : cmd === "link" ? !!s.anchorNode?.parentElement?.closest("a") : document.queryCommandState(cmd); } catch { return false; }
}

// ---------------------------------------------------------------- write mode (touch)
function setWriting(on: boolean, inst?: CdocText | null): void {
  if (!ui) return;
  if (on === ui.writing) { if (on) ui.writingInst = inst || ui.writingInst; return; }
  ui.writing = on;
  document.body.classList.toggle("cdoc-text-writing", on);
  ui.writebar.hidden = !on;
  lm()?.ui?.writing?.(on);
  lm()?.comments?.ui?.({ select: !on, hover: !on });
  if (on) { ui.writingInst = inst ?? null; ui.bubble.hidden = true; updateWritebar(); ui.markFades(); } else { ui.writingInst = null; ui.writingId = null; closeBlockMenu(); }
}
function writingTarget(): { inst: CdocText | null; id: string | null } {
  const inst = activeInst() || ui!.writingInst;
  const id = (inst && inst.activeId()) || ui!.writingId;
  return { inst, id: id ?? null };
}
function updateWritebar(): void {
  if (!ui?.writing) return;
  const { inst, id } = writingTarget();
  if (inst?.activeId()) ui.writingId = id;
  const d = inst && id ? inst.current(id) : null;
  if (!inst || !d) return;
  const s = document.getSelection()!;
  const wb = ui.writebar;
  wb.classList.toggle("cdoc-text-plain", !!TYPES[d.type]?.plain);
  for (const b of wb.querySelectorAll<HTMLButtonElement>("button.cdoc-text-fmt")) b.classList.toggle("cdoc-text-on", commandOn(b.dataset.cmd!, s));
  wb.querySelector('[data-act="bullet"]')!.classList.toggle("cdoc-text-on", d.type === "bullet");
  wb.querySelector('[data-act="todo"]')!.classList.toggle("cdoc-text-on", d.type === "todo");
  (wb.querySelector('[data-act="outdent"]') as HTMLButtonElement).disabled = !((d.indent ?? 0) > 0);
  (wb.querySelector(".cdoc-text-wb-comment") as HTMLElement).hidden = !(inst.canComment() && selectedContent() && s.toString().trim());
  keepCaretVisible();
}
function keepCaretVisible(): void {
  if (!ui) return;
  const r = caretRect();
  if (!r || (!r.width && !r.height && !r.top)) return;
  const v = lm()?.ui?.viewport || { top: 0, bottom: 0 };
  const top = ui.writebar.getBoundingClientRect().bottom + 12, bottom = innerHeight - v.bottom - 12;
  if (r.bottom > bottom) scrollBy(0, r.bottom - bottom);
  else if (r.top < top) scrollBy(0, r.top - top);
}
function finishWriting(): void {
  const { inst, id } = writingTarget();
  if (inst && id && inst.current(id) && inst.hasTimer(id)) inst.commitBlock(id);
  instances.forEach((i) => i.flush());
  (document.activeElement as HTMLElement | null)?.blur?.();
  document.getSelection()?.removeAllRanges();
  setWriting(false);
}
function onWritebar(e: MouseEvent): void {
  const b = (e.target as Element).closest("button") as HTMLButtonElement | null;
  if (!b || b.disabled || !ui) return;
  const { inst, id } = writingTarget();
  if (b.dataset.cmd === "comment") { commentOnSelection(); finishWriting(); return; }
  if (b.dataset.cmd) { if (inst && !inst.activeId() && id) inst.focusBlock(id); format(b.dataset.cmd); return; }
  if (!inst || !id) { if (b.dataset.act === "done") finishWriting(); return; }
  const toggle = (type: string) => { const d = inst.current(id); if (!d || TYPES[d.type].void || TYPES[d.type].table) return; inst.setType(id, d.type === type ? "p" : type); if (inst.activeId() !== id) inst.focusBlock(id); updateWritebar(); };
  switch (b.dataset.act) {
    case "done": finishWriting(); break;
    case "type": {
      if (!ui.blockMenuEl.hidden) { closeBlockMenu(); break; }
      openBlockMenu(inst, id, b, { keepFocus: true });
      const bar = ui.writebar.getBoundingClientRect();
      const v = lm()?.ui?.viewport || { top: 0, bottom: 0 };
      ui.blockMenuEl.style.maxHeight = `${Math.max(120, innerHeight - v.bottom - bar.bottom - 16)}px`;
      ui.blockMenuEl.style.top = `${bar.bottom + 8}px`;
      ui.blockMenuEl.style.left = `${Math.max(8, Math.min(innerWidth - ui.blockMenuEl.offsetWidth - 8, b.getBoundingClientRect().left))}px`;
      break;
    }
    case "bullet": toggle("bullet"); break;
    case "todo": toggle("todo"); break;
    case "indent": inst.indentBy(id, 1); updateWritebar(); break;
    case "outdent": inst.indentBy(id, -1); updateWritebar(); break;
  }
}

// ---------------------------------------------------------------- "/" menu and block menu
function matches(q: string, inst: CdocText): [string, (typeof TYPES)[string]][] {
  q = q.toLowerCase();
  return Object.entries(TYPES).filter(([k, t]) => (k !== "image" || inst.hasImages()) && (!q || t.label.toLowerCase().includes(q) || t.keys.split(" ").some((w) => w.startsWith(q)) || k.startsWith(q)));
}
function updateSlash(inst: CdocText, c: HTMLElement, id: string): void {
  if (!ui) return;
  const at = caretOffset(c);
  const before = (c.textContent || "").slice(0, at).replace(/\u00a0/g, " ");
  const m = TYPES[inst.current(id)!.type].plain ? null : before.match(/(?:^|\s)\/([^\s/]{0,24})$/);
  if (!m) return closeSlash();
  const items = matches(m[1], inst);
  if (!items.length && m[1].length > 3) return closeSlash();
  const prev = ui.slash;
  ui.slash = { inst, id, start: at - m[1].length - 1, end: at, index: prev?.id === id ? Math.min(prev.index, Math.max(0, items.length - 1)) : 0, items };
  drawSlash();
}
function drawSlash(): void {
  if (!ui?.slash) return;
  const { slashEl } = ui, slash = ui.slash;
  slashEl.replaceChildren();
  slashEl.append(Object.assign(document.createElement("div"), slash.items.length ? { className: "cdoc-text-section", textContent: "Blocks" } : { className: "cdoc-text-nomatch", textContent: "No blocks match" }));
  slash.items.forEach(([, t], i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cdoc-text-item" + (i === slash.index ? " cdoc-text-active" : "");
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", String(i === slash.index));
    b.tabIndex = -1;
    b.innerHTML = `<span class="cdoc-text-icon"></span><span><span class="cdoc-text-label"></span><span class="cdoc-text-hint"></span></span>`;
    b.querySelector(".cdoc-text-icon")!.textContent = t.icon;
    b.querySelector(".cdoc-text-label")!.textContent = t.label;
    b.querySelector(".cdoc-text-hint")!.textContent = t.hint;
    b.addEventListener("mousedown", (e) => { e.preventDefault(); slash.index = i; chooseSlash(); });
    slashEl.append(b);
  });
  slashEl.hidden = false;
  place(slashEl, caretRect());
  slashEl.querySelector(".cdoc-text-active")?.scrollIntoView({ block: "nearest" });
}
function closeSlash(): void { if (!ui) return; ui.slash = null; ui.slashEl.hidden = true; }
function slashKey(e: KeyboardEvent): boolean {
  const slash = ui!.slash!;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const n = slash.items.length;
    if (n) slash.index = (slash.index + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
    drawSlash();
    return true;
  }
  if ((e.key === "Enter" || e.key === "Tab") && slash.items.length) { e.preventDefault(); chooseSlash(); return true; }
  if (e.key === "Escape") { e.preventDefault(); closeSlash(); return true; }
  return false;
}
function chooseSlash(): void {
  const { inst, id, start, end, items, index } = ui!.slash!;
  const [type] = items[index];
  closeSlash();
  const c = inst.contentEl(id)!;
  rangeOf(c, start, end).deleteContents();
  const empty = !(c.textContent || "").trim();
  if (empty) c.innerHTML = "";
  inst.change(id, { text: inst.contentOf(id) });
  if (type === "image") { void inst.addImage(id, empty); return; }
  if (type === "table") { inst.addTable(id, empty, newTable(3, 3)); return; }
  if (type === "divider") {
    if (empty) { inst.setType(id, "divider"); inst.focusBlock(inst.insertAfter(id, { type: "p" }), 0); }
    else { const did = inst.insertAfter(id, { type: "divider" }); inst.focusBlock(inst.insertAfter(did, { type: "p" }), 0); }
    return;
  }
  if (empty) { inst.setType(id, type); inst.focusBlock(id, 0); }
  else inst.focusBlock(inst.insertAfter(id, { type, indent: TYPES[type].list ? inst.current(id)!.indent || 0 : 0 }), 0);
}
function place(menu: HTMLElement, rect: DOMRect | null): void {
  if (!rect) return;
  const w = menu.offsetWidth, h = menu.offsetHeight;
  const below = rect.bottom + 6 + h < innerHeight || rect.top < h + 12;
  menu.style.top = `${below ? rect.bottom + 6 : rect.top - h - 6}px`;
  menu.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, rect.left))}px`;
}
function openBlockMenu(inst: CdocText, id: string, anchor: Element, { keepFocus = false } = {}): void {
  const { blockMenuEl } = makeUI();
  ui!.menuFor = { inst, id };
  const d = inst.current(id)!;
  blockMenuEl.replaceChildren();
  const item = (label: string, run: () => void, cls = "") => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cdoc-text-item" + (cls ? " cdoc-text-" + cls : "");
    b.setAttribute("role", "menuitem");
    b.textContent = label;
    b.addEventListener("click", () => { closeBlockMenu(); run(); });
    blockMenuEl.append(b);
  };
  if (TYPES[d.type].table) {
    headerItem(inst, id, blockMenuEl);
    blockMenuEl.append(document.createElement("hr"));
  } else if (!TYPES[d.type].void) {
    blockMenuEl.append(Object.assign(document.createElement("div"), { className: "cdoc-text-section", textContent: "Turn into" }));
    for (const [k, t] of Object.entries(TYPES)) {
      if (t.void || t.table) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cdoc-text-item" + (k === d.type ? " cdoc-text-active" : "");
      b.setAttribute("role", "menuitem");
      b.innerHTML = `<span class="cdoc-text-icon"></span><span class="cdoc-text-label"></span>`;
      b.querySelector(".cdoc-text-icon")!.textContent = t.icon;
      b.querySelector(".cdoc-text-label")!.textContent = t.label;
      b.addEventListener("click", () => { closeBlockMenu(); inst.setType(id, k); inst.focusBlock(id); });
      blockMenuEl.append(b);
    }
    blockMenuEl.append(document.createElement("hr"));
  }
  if (d.type === "image" && inst.hasImages()) item("Replace image…", () => void inst.addImage(id, true));
  if (!TYPES[d.type].void && !TYPES[d.type].table && inst.canComment()) item("Comment", () => inst.comment(id, htmlToText(inst.contentOf(id)).slice(0, 200)));
  item("Duplicate", () => inst.duplicate(id));
  item("Move up", () => inst.move(id, -1));
  item("Move down", () => inst.move(id, 1));
  item("Delete", () => inst.removeBlock(id), "danger");
  blockMenuEl.hidden = false;
  blockMenuEl.style.maxHeight = "";
  place(blockMenuEl, anchor.getBoundingClientRect());
  if (!keepFocus) (blockMenuEl.querySelector(".cdoc-text-item") as HTMLElement | null)?.focus();
}
function closeBlockMenu(): void { if (!ui) return; ui.blockMenuEl.hidden = true; ui.menuFor = null; }
function menuItem(menu: HTMLElement, label: string, run: () => void, cls = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "cdoc-text-item" + (cls ? " cdoc-text-" + cls : "");
  b.setAttribute("role", "menuitem");
  b.textContent = label;
  b.addEventListener("click", () => { closeBlockMenu(); run(); });
  menu.append(b);
  return b;
}
function headerItem(inst: CdocText, id: string, menu: HTMLElement, after?: () => void): void {
  const on = !!tableOf(inst.current(id)).header;
  const b = menuItem(menu, "Header row", () => { inst.toggleHeader(id); after?.(); });
  b.setAttribute("role", "menuitemcheckbox");
  b.setAttribute("aria-checked", String(on));
  b.classList.add("cdoc-text-check");
}
/** The menu of a table's row, column or cell (the handles and the focused cell's menu button). */
function openTableMenu(inst: CdocText, id: string, kind: "row" | "col" | "cell", key: string, anchor: Element, { keepFocus = false } = {}): void {
  const { blockMenuEl } = makeUI();
  closeSlash();
  const t = tableOf(inst.current(id));
  const rows = sortedIds(t.rows), cols = sortedIds(t.cols);
  const [row, col] = kind === "cell" ? key.split(":") : kind === "row" ? [key, cols[0]] : [rows[0], key];
  const back = kind === "cell" ? key : cellKey(row, col);
  ui!.menuFor = { inst, id, cell: back };
  blockMenuEl.replaceChildren();
  const section = (label: string) => blockMenuEl.append(Object.assign(document.createElement("div"), { className: "cdoc-text-section", textContent: label }));
  const ri = rows.indexOf(row), ci = cols.indexOf(col);
  if (kind !== "col") {
    if (kind === "cell") section("Row");
    menuItem(blockMenuEl, "Insert row above", () => inst.tableOp(id, "row-insert", row, 0));
    menuItem(blockMenuEl, "Insert row below", () => inst.tableOp(id, "row-insert", row, 1));
    if (ri > 0) menuItem(blockMenuEl, "Move row up", () => inst.tableOp(id, "row-move", row, -1));
    if (ri < rows.length - 1) menuItem(blockMenuEl, "Move row down", () => inst.tableOp(id, "row-move", row, 1));
    menuItem(blockMenuEl, "Delete row", () => inst.tableOp(id, "row-delete", row, 0), "danger");
  }
  if (kind === "cell") blockMenuEl.append(document.createElement("hr"));
  if (kind !== "row") {
    if (kind === "cell") section("Column");
    menuItem(blockMenuEl, "Insert column left", () => inst.tableOp(id, "col-insert", col, 0));
    menuItem(blockMenuEl, "Insert column right", () => inst.tableOp(id, "col-insert", col, 1));
    if (ci > 0) menuItem(blockMenuEl, "Move column left", () => inst.tableOp(id, "col-move", col, -1));
    if (ci < cols.length - 1) menuItem(blockMenuEl, "Move column right", () => inst.tableOp(id, "col-move", col, 1));
    menuItem(blockMenuEl, "Delete column", () => inst.tableOp(id, "col-delete", col, 0), "danger");
  }
  if (kind === "cell") {
    blockMenuEl.append(document.createElement("hr"));
    headerItem(inst, id, blockMenuEl, () => inst.focusCell(id, back));
    if (inst.canComment()) menuItem(blockMenuEl, "Comment", () => inst.comment(id, htmlToText(t.cells[key] || "").slice(0, 200), key));
    menuItem(blockMenuEl, "Delete table", () => inst.removeBlock(id), "danger");
  }
  blockMenuEl.hidden = false;
  blockMenuEl.style.maxHeight = "";
  place(blockMenuEl, anchor.getBoundingClientRect());
  if (!keepFocus) (blockMenuEl.querySelector(".cdoc-text-item") as HTMLElement | null)?.focus();
}

// ---------------------------------------------------------------- the element
export class CdocText extends HTMLElement {
  static observedAttributes = [...ATTRS];

  #store: TextStore | null = null;
  #unsubscribe: (() => void) | null = null;
  #loadSeq = 0;
  #editor!: HTMLDivElement;
  #emptyEl!: HTMLParagraphElement;
  #tail!: HTMLDivElement;
  #built = false;
  #remote = new Map<string, TextBlock>();
  #pending = new Map<string, TextBlock | null>();
  #timers = new Map<string, number>();
  #els = new Map<string, HTMLElement>();
  #ready = false;
  #editable = false;
  // One write per block at a time: two writes of the same block in flight
  // could land in either order (a "- " shortcut, then the text, came back
  // empty when typed fast).
  #inflight = new Set<string>();
  #again = new Set<string>();
  #dragId: string | null = null;
  #dropLine!: HTMLDivElement;
  #changeQueued = false;
  /** Cells chosen by dragging across them or Shift+click (to copy, cut or clear). */
  #cellSel: { id: string; a: string; b: string } | null = null;

  #presence: TextPresenceAdapter | null = null;
  #presenceView: TextPresence | null = null;
  #pickImage: (() => Promise<{ key: string } | null | undefined>) | null = null;
  #imageUrl: ((ref: string) => string | null | undefined) | null = null;

  /** Optional: lets the user choose a picture; resolves with its reference ({ key }) or null. Without it there are no image blocks to add. */
  get pickImage(): (() => Promise<{ key: string } | null | undefined>) | null { return this.#pickImage; }
  set pickImage(fn: (() => Promise<{ key: string } | null | undefined>) | null) {
    if (fn != null && typeof fn !== "function") { warn("cdoc-text:pickImage", `cdoc-text: pickImage must be a function () => Promise<{ key } | null> (got ${typeOf(fn)}).`, true); return; }
    this.#pickImage = fn ?? null;
  }
  /** Optional: the URL of a picture's reference (null when it is missing). */
  get imageUrl(): ((ref: string) => string | null | undefined) | null { return this.#imageUrl; }
  set imageUrl(fn: ((ref: string) => string | null | undefined) | null) {
    if (fn != null && typeof fn !== "function") { warn("cdoc-text:imageUrl", `cdoc-text: imageUrl must be a function (ref) => url (got ${typeOf(fn)}).`, true); return; }
    this.#imageUrl = fn ?? null;
    if (this.#built && this.#ready) this.refresh();
  }

  get store(): TextStore | null { return this.#store; }
  set store(s: TextStore | null) {
    if (s != null && (typeof s !== "object" || typeof s.list !== "function" || typeof s.subscribe !== "function" || typeof s.set !== "function" || typeof s.delete !== "function")) {
      warn("cdoc-text:store", `cdoc-text: store must be { list(), subscribe(cb), set(id, data), delete(id) } (got ${typeOf(s)}${s && typeof s === "object" ? " without " + ["list", "subscribe", "set", "delete"].filter((k) => typeof (s as unknown as Record<string, unknown>)[k] !== "function").join(", ") : ""}).`, true);
      return;
    }
    if (s === this.#store) return;
    this.flush();
    this.#detach();
    this.#store = s;
    this.#remote = new Map();
    this.#pending = new Map();
    for (const el of this.#els.values()) el.remove();
    this.#els.clear();
    this.#ready = false;
    if (this.isConnected && s) void this.#attach();
  }

  /**
   * Optional: other people's carets and selections, and ours to them.
   * { set(patch), subscribe(cb), onFollow?(cb) } like lm.presence; the element
   * only sets its own key ({ cdocText: { collection, block, anchor, focus } | null }).
   * Needs the collection attribute (the editors that show the same records).
   */
  get presence(): TextPresenceAdapter | null { return this.#presence; }
  set presence(a: TextPresenceAdapter | null) {
    if (a != null && (typeof a !== "object" || typeof a.set !== "function" || typeof a.subscribe !== "function")) {
      warn("cdoc-text:presence", `cdoc-text: presence must be { set(state), subscribe(cb), onFollow?(cb) } like lm.presence (got ${typeOf(a)}).`, true);
      return;
    }
    if (a === this.#presence) return;
    this.#presence = a ?? null;
    this.#restartPresence();
  }
  #restartPresence(): void {
    this.#presenceView?.stop();
    this.#presenceView = null;
    if (!this.#presence || !this.isConnected || !this.#built) return;
    if (!this.collection) {
      warn("cdoc-text:presence-collection", "cdoc-text: presence needs the collection attribute (it tells which editors show the same records); no carets until it is set.", true);
      return;
    }
    this.#presenceView = new TextPresence(this, this.#presence);
    this.#presenceView.start();
    this.#presenceView.schedule();
  }

  get readOnly(): boolean { return this.hasAttribute("readonly"); }
  set readOnly(v: boolean) { this.toggleAttribute("readonly", !!v); }
  get placeholder(): string { return this.getAttribute("placeholder") || ""; }
  set placeholder(v: string) { this.setAttribute("placeholder", v); }
  get label(): string { return this.getAttribute("label") || "Text"; }
  set label(v: string) { this.setAttribute("label", v); }
  get collection(): string | null { return this.getAttribute("collection"); }
  set collection(v: string | null) { if (v) this.setAttribute("collection", v); else this.removeAttribute("collection"); }
  /** True when there is no text (only empty blocks): for a page that shows a heading only when there is something. */
  get isEmpty(): boolean { return !this.list().some(({ data }) => TYPES[data.type]?.void || TYPES[data.type]?.table || (data.text || "").replace(/<[^>]+>/g, "").trim()); }
  /** The blocks in order, with what is typed but not yet stored. */
  get records(): TextRecord[] { return this.list().map(({ id, data }) => ({ id, data: { ...data } })); }

  connectedCallback(): void {
    upgradeProperties(this, PROPS);
    instances.add(this);
    this.#build();
    checkAttributes(this, ATTRS);
    if (this.#store && !this.#unsubscribe) void this.#attach();
    else this.render();
    if (this.#presence && !this.#presenceView) this.#restartPresence();
  }

  disconnectedCallback(): void {
    instances.delete(this);
    this.flush();
    // Moved, not removed (a page that draws again puts the same element back): keep listening.
    queueMicrotask(() => { if (!this.isConnected) { this.#detach(); this.#presenceView?.stop(); this.#presenceView = null; } });
  }

  attributeChangedCallback(name: string, old: string | null, val: string | null): void {
    if (old === val || !this.#built) return;
    if (name === "readonly") this.refresh();
    else if (name === "label") this.setAttribute("aria-label", this.label);
    else if (name === "collection") this.#restartPresence();
    else this.render();
  }

  /** Focuses the end of the first block. */
  override focus(): void { const f = this.list()[0]; if (f) this.focusBlock(f.id, Infinity); }
  /** Draws again (after `readonly`, `imageUrl` or the pictures changed). */
  refresh(): void {
    const now = this.canEdit();
    if (now !== this.#editable) {
      this.#editable = now;
      for (const el of this.#els.values()) el.remove();
      this.#els.clear();
      if (!this.#editable) for (const [id, d] of this.#pending) if (d && !this.#remote.has(id) && !d.text) this.#pending.delete(id);
    }
    this.render();
    this.ensureOne();
  }
  /** Sends what is typed but not yet stored now. */
  flush(): void { for (const id of [...this.#timers.keys()]) this.#send(id); }

  // ------------------------------------------------------------ store
  async #attach(): Promise<void> {
    const store = this.#store;
    if (!store) return;
    const seq = ++this.#loadSeq;
    const take = (recs: TextRecord[]) => {
      if (!Array.isArray(recs)) { warn("cdoc-text:records", `cdoc-text: the store must give an array of { id, data } (got ${typeOf(recs)}).`, true); return; }
      this.#remote = new Map(recs.filter((r) => r && r.id != null && r.data).map((r) => [String(r.id), r.data]));
    };
    try {
      const recs = await store.list();
      if (seq !== this.#loadSeq || store !== this.#store) return;
      take(recs);
    } catch (e) { toast(e, this); }
    if (seq !== this.#loadSeq || store !== this.#store) return;
    const unsub = store.subscribe((recs) => {
      if (store !== this.#store) return;
      take(recs);
      if (this.#ready) { this.render(); this.#changed(); }
    });
    this.#unsubscribe = typeof unsub === "function" ? unsub : () => {};
    this.#ready = true;
    this.#editable = this.canEdit();
    this.render();
    this.ensureOne();
    this.#changed();
  }

  #detach(): void {
    this.#loadSeq++;
    this.#unsubscribe?.();
    this.#unsubscribe = null;
  }

  #changed(): void {
    if (this.#changeQueued) return;
    this.#changeQueued = true;
    queueMicrotask(() => {
      this.#changeQueued = false;
      this.dispatchEvent(new CustomEvent<TextChangeDetail>("cdoc-change", { bubbles: true, detail: { records: this.records, empty: this.isEmpty } }));
    });
  }

  current(id: string): TextBlock | null | undefined { return this.#pending.has(id) ? this.#pending.get(id) : this.#remote.get(id); }
  list(): TextRecord[] {
    const out: TextRecord[] = [];
    for (const id of new Set([...this.#remote.keys(), ...this.#pending.keys()])) { const data = this.current(id); if (data) out.push({ id, data }); }
    return out.sort((a, b) => (a.data.order ?? 0) - (b.data.order ?? 0) || (a.id < b.id ? -1 : 1));
  }

  #send(id: string): void {
    clearTimeout(this.#timers.get(id));
    this.#timers.delete(id);
    if (!this.#pending.has(id) || !this.#store) return;
    if (this.#inflight.has(id)) { this.#again.add(id); return; }
    const data = this.#pending.get(id)!;
    // An empty block that was never saved stays local (a text always has a block to type in).
    if (data && !this.#remote.has(id) && data.type === "p" && !data.text && this.list().length === 1) return;
    this.#inflight.add(id);
    const store = this.#store;
    const p = data === null ? Promise.resolve(store.delete(id)).catch(() => {}) : Promise.resolve(store.set(id, data));
    p.then(() => {
      if (store !== this.#store) return;
      if (data === null) this.#remote.delete(id); else this.#remote.set(id, data);
      if (this.#pending.get(id) === data) this.#pending.delete(id);
    }, (e) => { if (this.#pending.get(id) === data) this.#pending.delete(id); toast(e, this); this.render(); })
      .finally(() => { this.#inflight.delete(id); if (this.#again.delete(id) && !this.#timers.has(id)) this.#send(id); });
  }
  #put(id: string, data: TextBlock | null, { later = false } = {}): void {
    this.#pending.set(id, data);
    clearTimeout(this.#timers.get(id));
    if (later) this.#timers.set(id, window.setTimeout(() => this.#send(id), 400)); else this.#send(id);
    this.#changed();
  }
  change(id: string, patch: Partial<TextBlock>, o?: { later?: boolean }): void { this.#put(id, { ...(this.current(id) as TextBlock), ...patch }, o); }
  #remove(id: string): void { this.#put(id, null); }
  hasTimer(id: string): boolean { return this.#timers.has(id); }

  // ------------------------------------------------------------ capabilities
  canEdit(): boolean { return !this.readOnly && !!this.#store; }
  canComment(): boolean { return !!this.collection && typeof lm()?.comments?.open === "function"; }
  /** Opens the comments at a block (or at one of a table's cells: the field "cells/<rowId>:<colId>"). */
  comment(id: string, quote: string, cell?: string): void { lm()?.comments?.open?.({ record: cell ? [this.collection, id, `cells/${cell}`] : [this.collection, id], quote }); }
  hasImages(): boolean { return typeof this.pickImage === "function"; }

  // ------------------------------------------------------------ building
  #build(): void {
    if (this.#built) return;
    this.#built = true;
    makeUI();
    this.setAttribute("aria-label", this.label);
    if (!this.hasAttribute("role")) this.setAttribute("role", "group");
    this.#editor = document.createElement("div");
    this.#editor.className = "cdoc-text-blocks";
    this.#emptyEl = Object.assign(document.createElement("p"), { className: "cdoc-text-empty" });
    this.#tail = Object.assign(document.createElement("div"), { className: "cdoc-text-tail" });
    this.#tail.setAttribute("aria-hidden", "true");
    this.#dropLine = Object.assign(document.createElement("div"), { className: "cdoc-blk-drop" });
    this.replaceChildren(this.#editor, this.#emptyEl, this.#tail);
    this.#listen();
  }

  #orderBetween(before: string | undefined, after: string | undefined): number {
    const a = before ? this.current(before)!.order ?? 0 : null;
    const b = after ? this.current(after)!.order ?? 0 : null;
    if (a == null && b == null) return 1024;
    if (a == null) return b! - 1024;
    if (b == null) return a + 1024;
    if (b - a > 1e-6) return (a + b) / 2;
    this.list().forEach(({ id }, i) => this.change(id, { order: (i + 1) * 1024 }));
    return this.#orderBetween(before, after);
  }
  #neighbours(id: string) { const ids = this.list().map((b) => b.id); const i = ids.indexOf(id); return { prev: ids[i - 1] as string | undefined, next: ids[i + 1] as string | undefined, ids, i }; }
  insertAfter(id: string | undefined, data: Partial<TextBlock>): string {
    const nid = newId();
    const next = id ? this.#neighbours(id).next : undefined;
    const last = this.list().at(-1)?.id;
    const order = id ? this.#orderBetween(id, next) : this.#orderBetween(last, undefined);
    this.#put(nid, data.type === "table" ? tableRecord(order, tableOf(data as TextBlock)) : { type: "p", text: "", indent: 0, ...data, order });
    this.render();
    return nid;
  }
  contentEl(id: string): HTMLElement | null { return (this.#els.get(id)?.querySelector(".cdoc-blk-content") as HTMLElement | null) ?? null; }
  contentOf(id: string): string { const c = this.contentEl(id); if (!c) return ""; return TYPES[this.current(id)?.type ?? "p"]?.plain ? c.textContent || "" : sanitize(c.innerHTML); }
  #fill(c: HTMLElement, type: string, text: string | undefined): void { if (TYPES[type]?.plain) c.textContent = text || ""; else c.innerHTML = sanitize(text || ""); }
  activeId(): string | undefined { const a = document.activeElement; return (a?.classList?.contains("cdoc-blk-content") || a?.classList?.contains("cdoc-text-cell")) && this.#editor.contains(a) ? (a.closest(".cdoc-blk") as HTMLElement | null)?.dataset.id : undefined; }
  /** The focused table cell ("<rowId>:<colId>"). */
  activeCell(): string | undefined { const a = document.activeElement as HTMLElement | null; return a?.classList?.contains("cdoc-text-cell") && this.#editor.contains(a) ? a.dataset.cell : undefined; }
  cellEl(id: string, cell: string): HTMLElement | null { return (this.#els.get(id)?.querySelector(`.cdoc-text-cell[data-cell="${CSS.escape(cell)}"]`) as HTMLElement | null) ?? null; }
  /** The only block when nothing is stored yet: the placeholder of an empty editor (an id of this client's own). */
  lonelyId(): string | undefined { if (this.#remote.size) return; const l = this.list(); return l.length === 1 && !this.#remote.has(l[0].id) ? l[0].id : undefined; }
  /** Focuses a block: in a table, its first cell (offset 0) or its last row's first cell (otherwise). */
  focusBlock(id: string, offset = Infinity): void {
    if (TYPES[this.current(id)?.type ?? "p"]?.table) {
      const t = tableOf(this.current(id)), rows = sortedIds(t.rows), cols = sortedIds(t.cols);
      if (rows.length && cols.length) this.focusCell(id, cellKey(offset === 0 ? rows[0] : rows.at(-1)!, cols[0]), offset);
      return;
    }
    setCaret(this.contentEl(id), offset);
  }
  focusCell(id: string, cell: string, offset = Infinity): void { setCaret(this.cellEl(id, cell), offset); }
  /** Stores what a text box (block content or table cell) shows. */
  commit(c: HTMLElement, o?: { later?: boolean }): void {
    const id = (c.closest(".cdoc-blk") as HTMLElement | null)?.dataset.id;
    if (!id || !this.current(id)) return;
    if (c.classList.contains("cdoc-text-cell")) {
      const cells = { ...tableOf(this.current(id)).cells };
      const html = sanitize(c.innerHTML);
      if (html) cells[c.dataset.cell!] = html; else delete cells[c.dataset.cell!];
      this.change(id, { cells }, o);
    } else this.change(id, { text: this.contentOf(id) }, o);
  }
  /** Sends a block's typed changes now. */
  commitBlock(id: string): void { if (TYPES[this.current(id)?.type ?? "p"]?.table) this.#send(id); else this.change(id, { text: this.contentOf(id) }); }

  // ------------------------------------------------------------ tables
  /** Puts a table in place of block `id` (replace) or after it, and focuses its first cell. */
  addTable(id: string, replace: boolean, t: TableData): string {
    let tid = id;
    if (replace) { this.#put(id, tableRecord(this.current(id)!.order, t)); this.render(); }
    else tid = this.insertAfter(id, tableRecord(0, t));
    if (!this.#neighbours(tid).next) this.insertAfter(tid, { type: "p" });
    this.focusBlock(tid, 0);
    return tid;
  }
  #setTable(id: string, t: TableData, o?: { later?: boolean }): void { this.#put(id, tableRecord(this.current(id)!.order, t), o); this.render(); }
  toggleHeader(id: string): void { const t = tableOf(this.current(id)); if (t.header) delete t.header; else t.header = true; this.#setTable(id, t); }
  /** A change to a table's rows or columns, then the caret where it belongs. */
  tableOp(id: string, op: string, key: string, arg: number): void {
    const t = tableOf(this.current(id));
    const rows = sortedIds(t.rows), cols = sortedIds(t.cols);
    const cur = this.activeId() === id ? this.activeCell() : this.#lastCell?.id === id ? this.#lastCell.cell : undefined;
    const [cr, cc] = (cur || cellKey(rows[0], cols[0])).split(":");
    let next: TableData | null = null, focus: string | null = null;
    switch (op) {
      case "row-insert": { const x = insertRow(t, rows.indexOf(key) + arg); next = x.table; focus = cellKey(x.id, cols.includes(cc) ? cc : cols[0]); break; }
      case "col-insert": { const x = insertCol(t, cols.indexOf(key) + arg); next = x.table; focus = cellKey(rows.includes(cr) ? cr : rows[0], x.id); break; }
      case "row-move": next = moveRow(t, key, arg); focus = cellKey(key, cols.includes(cc) ? cc : cols[0]); break;
      case "col-move": next = moveCol(t, key, arg); focus = cellKey(rows.includes(cr) ? cr : rows[0], key); break;
      case "row-delete": {
        if (rows.length === 1) { this.removeBlock(id); return; }
        const i = rows.indexOf(key);
        next = deleteRow(t, key);
        focus = cellKey(rows[i + 1] ?? rows[i - 1], cols.includes(cc) ? cc : cols[0]);
        break;
      }
      case "col-delete": {
        if (cols.length === 1) { this.removeBlock(id); return; }
        const i = cols.indexOf(key);
        next = deleteCol(t, key);
        focus = cellKey(rows.includes(cr) ? cr : rows[0], cols[i + 1] ?? cols[i - 1]);
        break;
      }
    }
    if (!next) return;
    this.#setTable(id, next);
    if (focus) this.focusCell(id, focus);
  }
  #lastCell: { id: string; cell: string } | null = null;
  #setCellSel(sel: { id: string; a: string; b: string } | null): void {
    this.#cellSel = sel;
    for (const c of this.#editor.querySelectorAll(".cdoc-text-cell-sel")) c.classList.remove("cdoc-text-cell-sel");
    if (!sel) return;
    for (const k of this.#selKeys(sel).flat()) this.cellEl(sel.id, k)?.closest("td, th")?.classList.add("cdoc-text-cell-sel");
  }
  /** The chosen cells as rows of keys. */
  #selKeys(sel: { id: string; a: string; b: string }): string[][] {
    const t = tableOf(this.current(sel.id)), rows = sortedIds(t.rows), cols = sortedIds(t.cols);
    const [ar, ac] = sel.a.split(":"), [br, bc] = sel.b.split(":");
    const r = [rows.indexOf(ar), rows.indexOf(br)].sort((x, y) => x - y), c = [cols.indexOf(ac), cols.indexOf(bc)].sort((x, y) => x - y);
    if (r[0] < 0 || c[0] < 0) return [];
    return rows.slice(r[0], r[1] + 1).map((row) => cols.slice(c[0], c[1] + 1).map((col) => cellKey(row, col)));
  }
  #copyCells(e: ClipboardEvent, cut: boolean): boolean {
    const sel = this.#cellSel;
    if (!sel || !e.clipboardData || !this.current(sel.id)) return false;
    const t = tableOf(this.current(sel.id));
    const keys = this.#selKeys(sel);
    const grid = keys.map((r) => r.map((k) => t.cells[k] || ""));
    const header = !!t.header && keys[0]?.[0]?.split(":")[0] === sortedIds(t.rows)[0];
    e.preventDefault();
    e.clipboardData.setData("text/html", gridToHtml(grid, header));
    e.clipboardData.setData("text/plain", gridToTsv(grid));
    if (cut && this.#editable) this.#clearCells(sel);
    return true;
  }
  #clearCells(sel: { id: string; a: string; b: string }): void {
    const t = tableOf(this.current(sel.id));
    for (const k of this.#selKeys(sel).flat()) delete t.cells[k];
    this.#setTable(sel.id, t);
  }


  #buildBlock(id: string, data: TextBlock): HTMLElement {
    const t = TYPES[data.type] ? data.type : "p";
    const block = document.createElement("div");
    block.className = "cdoc-blk";
    block.dataset.id = id;
    block.dataset.type = t;
    if (this.#editable) {
      const g = document.createElement("div");
      g.className = "cdoc-blk-gutter";
      g.innerHTML = `<button type="button" class="cdoc-blk-add" tabindex="-1" title="Add a block below" aria-label="Add a block below">+</button><button type="button" class="cdoc-blk-handle" draggable="true" title="Drag to move, click for the menu" aria-label="Block menu">⋮⋮</button>`;
      block.append(g);
    }
    if (["bullet", "numbered", "callout"].includes(t)) { const m = document.createElement("span"); m.className = "cdoc-blk-marker"; m.setAttribute("aria-hidden", "true"); block.append(m); }
    if (t === "todo") {
      const m = document.createElement("span");
      m.className = "cdoc-blk-marker";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.disabled = !this.#editable;
      cb.setAttribute("aria-label", "Done");
      m.append(cb);
      block.append(m);
    }
    if (TYPES[t].table) {
      // Not a .cdoc-blk-content: the cells are the text boxes.
      const w = document.createElement("div");
      w.className = "cdoc-text-table-wrap";
      w.setAttribute("role", "region");
      w.setAttribute("aria-label", `${this.label}: table`);
      if (!this.#editable) w.tabIndex = 0; // scrolls sideways by keyboard too
      block.append(w);
      return block;
    }
    const c = document.createElement("div");
    c.className = "cdoc-blk-content";
    if (t === "image") { c.innerHTML = `<img alt="">`; c.tabIndex = -1; }
    else if (!TYPES[t].void) {
      if (this.#editable) {
        try { c.contentEditable = TYPES[t].plain ? "plaintext-only" : "true"; } catch { c.contentEditable = "true"; }
        if (c.contentEditable === "inherit") c.contentEditable = "true";
        c.spellcheck = !TYPES[t].plain;
      }
      c.dataset.placeholder = this.list().length === 1 && this.placeholder ? this.placeholder : TYPES[t].placeholder || "";
      c.setAttribute("role", "textbox");
      c.setAttribute("aria-multiline", "true");
      c.setAttribute("aria-label", `${this.label}: ${TYPES[t].label}`);
      if (!this.#editable) c.setAttribute("aria-readonly", "true");
      if (this.collection) c.dataset.lmComment = `${this.collection}/${id}/text`;
      this.#fill(c, t, data.text);
    } else { c.tabIndex = -1; c.setAttribute("role", "separator"); }
    block.append(c);
    return block;
  }

  #updateBlock(el: HTMLElement, id: string, data: TextBlock, depth: number, n: number): void {
    if (TYPES[data.type].table) {
      drawTable(el.querySelector(".cdoc-text-table-wrap") as HTMLElement, data, { editable: this.#editable, collection: this.collection, id, label: this.label });
      if (this.#cellSel?.id === id) this.#setCellSel(this.#cellSel);
      return;
    }
    el.style.setProperty("--indent", String(Math.min(MAX_INDENT, Math.max(0, (data.indent as number) | 0))));
    el.dataset.depth = String(depth % 3);
    const marker = el.querySelector(".cdoc-blk-marker") as HTMLElement | null;
    if (data.type === "numbered" && marker) marker.dataset.n = String(n);
    if (data.type === "todo") { el.classList.toggle("cdoc-blk-checked", !!data.checked); (el.querySelector("input") as HTMLInputElement).checked = !!data.checked; }
    const c = el.querySelector(".cdoc-blk-content") as HTMLElement;
    if (data.type === "image") {
      const url = data.ref ? this.imageUrl?.(data.ref) : null;
      if (url) {
        let img = c.querySelector("img");
        if (!img) { c.replaceChildren(); img = document.createElement("img"); c.append(img); }
        if (img.getAttribute("src") !== url) img.src = url;
        img.alt = "";
      } else c.innerHTML = `<div class="cdoc-blk-missing">${data.ref ? "The image is missing." : "No image."}</div>`;
    }
    if (c.isContentEditable && document.activeElement !== c && this.contentOf(id) !== (TYPES[data.type].plain ? data.text || "" : sanitize(data.text || ""))) this.#fill(c, data.type, data.text);
    if (!c.isContentEditable && !TYPES[data.type].void) {
      const want = TYPES[data.type].plain ? data.text || "" : sanitize(data.text || "");
      if ((TYPES[data.type].plain ? c.textContent : c.innerHTML) !== want) this.#fill(c, data.type, data.text);
    }
  }

  render(): void {
    if (!this.#built) return;
    const editor = this.#editor;
    this.toggleAttribute("data-readonly", !this.#editable);
    this.#emptyEl.textContent = this.getAttribute("empty") || "";
    if (!this.#ready) { this.#emptyEl.hidden = true; this.#tail.hidden = true; return; }
    const active = this.activeId();
    const activeCell = active ? this.activeCell() : undefined;
    const caret = active ? caretOffset(document.activeElement) : -1;
    const items = this.list();
    const seen = new Set<string>();
    let prev: HTMLElement | null = null;
    const nums: number[] = [];
    for (const { id, data } of items) {
      if (!TYPES[data.type]) data.type = "p";
      let el = this.#els.get(id);
      if (!el || el.dataset.type !== data.type) {
        const n = this.#buildBlock(id, data);
        if (el) el.replaceWith(n);
        this.#els.set(id, n);
        el = n;
      }
      const indent = Math.min(MAX_INDENT, Math.max(0, (data.indent as number) | 0));
      nums.length = Math.min(nums.length, indent + 1);
      let n = 1;
      if (data.type === "numbered") n = nums[indent] = (nums[indent] || 0) + 1;
      else if (TYPES[data.type].list) nums[indent] = 0;
      else nums.length = 0;
      this.#updateBlock(el, id, data, indent, n);
      const want: ChildNode | null = prev ? prev.nextSibling : editor.firstChild;
      if (want !== el) editor.insertBefore(el, want);
      prev = el;
      seen.add(id);
    }
    for (const [id, el] of this.#els) if (!seen.has(id)) { el.remove(); this.#els.delete(id); }
    editor.classList.toggle("cdoc-text-lonely", items.length === 1 && !items[0].data.text && !TYPES[items[0].data.type].table);
    this.#emptyEl.hidden = this.#editable || items.length > 0 || !this.getAttribute("empty");
    this.#tail.hidden = !this.#editable;
    // The caret stays where it was, also when a table's cells were made again.
    const box = active && this.#els.has(active) ? (activeCell ? this.cellEl(active, activeCell) : this.contentEl(active)) : null;
    if (box && document.activeElement !== box) setCaret(box, caret < 0 ? Infinity : caret);
    this.#presenceView?.schedule();
  }

  setType(id: string, type: string, extra: Partial<TextBlock> = {}): void {
    const d = this.current(id)!;
    let text = d.text || "";
    if (TYPES[type].plain && !TYPES[d.type]?.plain) text = htmlToText(this.contentOf(id));
    else if (!TYPES[type].plain && TYPES[d.type]?.plain) text = textToHtml(this.contentOf(id));
    else if (!TYPES[type].void) text = this.contentOf(id);
    const indent = TYPES[type].list || type === "p" ? d.indent || 0 : 0;
    this.change(id, { type, text, indent, ...extra });
    this.render();
  }
  #splitBlock(id: string): string {
    const d = this.current(id)!;
    const c = this.contentEl(id)!;
    const plain = !!TYPES[d.type].plain;
    if (collapsed() && caretOffset(c) === 0 && (c.textContent || "").length > 0) {
      const { prev } = this.#neighbours(id);
      const nid = newId();
      this.#put(nid, { type: TYPES[d.type].list ? d.type : "p", text: "", indent: d.indent || 0, order: this.#orderBetween(prev, id) });
      this.render();
      this.focusBlock(id, 0);
      return nid;
    }
    const after = extractAfter(c, plain);
    this.change(id, { text: this.contentOf(id) });
    const type = TYPES[d.type].list ? d.type : "p";
    const nid = this.insertAfter(id, { type, text: after, indent: TYPES[type].list ? d.indent || 0 : d.type === "p" ? d.indent || 0 : 0 });
    this.focusBlock(nid, 0);
    return nid;
  }
  #mergeUp(id: string): void {
    const { prev } = this.#neighbours(id);
    if (!prev) return;
    const pd = this.current(prev)!;
    if (TYPES[pd.type].void) { this.#remove(prev); this.render(); this.focusBlock(id, 0); return; }
    // Tables don't merge with text: the caret goes into the table.
    if (TYPES[pd.type].table) { if (!(this.contentEl(id)?.textContent)) { this.#remove(id); this.render(); } this.focusBlock(prev); return; }
    if (TYPES[this.current(id)!.type].table) { this.focusBlock(id, 0); return; }
    const pc = this.contentEl(prev)!;
    const at = (pc.textContent || "").length;
    const mine = this.contentOf(id), theirs = this.contentOf(prev);
    const d = this.current(id)!;
    const text = TYPES[pd.type].plain ? theirs + (TYPES[d.type].plain ? mine : htmlToText(mine)) : theirs + (TYPES[d.type].plain ? textToHtml(mine) : mine);
    this.change(prev, { text });
    this.#fill(pc, pd.type, text);
    this.#remove(id);
    this.render();
    this.focusBlock(prev, at);
  }
  indentBy(id: string, delta: number): void {
    const d = this.current(id)!;
    if (TYPES[d.type].void || TYPES[d.type].table) return;
    const { prev } = this.#neighbours(id);
    const max = prev ? Math.min(MAX_INDENT, (this.current(prev)!.indent || 0) + 1) : 0;
    const indent = Math.max(0, Math.min(max, (d.indent || 0) + delta));
    if (indent === (d.indent || 0)) return;
    this.change(id, { indent, text: this.contentOf(id) });
    this.render();
  }
  duplicate(id: string): void { const d = this.current(id)!; this.focusBlock(this.insertAfter(id, TYPES[d.type].table ? d : { ...d, text: TYPES[d.type].void ? d.text : this.contentOf(id) })); }
  removeBlock(id: string): void {
    const { prev, next } = this.#neighbours(id);
    this.#remove(id);
    this.render();
    const to = [prev, next].find((b) => b && !TYPES[this.current(b)?.type ?? "p"]?.void);
    if (to) this.focusBlock(to);
    this.ensureOne();
  }
  move(id: string, delta: number): void {
    const { ids, i } = this.#neighbours(id);
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    const rest = ids.filter((x) => x !== id);
    this.change(id, { order: this.#orderBetween(rest[j - 1], rest[j]) });
    this.render();
  }
  async addImage(afterId: string, replace: boolean): Promise<void> {
    if (!this.pickImage) return;
    const r = await Promise.resolve().then(() => this.pickImage!()).catch((e) => { toast(e, this); return null; });
    if (!r?.key) return;
    if (replace) { this.change(afterId, { type: "image", text: "", ref: r.key, indent: 0 }); this.render(); } else this.insertAfter(afterId, { type: "image", ref: r.key });
    const id = replace ? afterId : this.#neighbours(afterId).next!;
    if (!this.#neighbours(id).next) this.focusBlock(this.insertAfter(id, { type: "p" }), 0);
  }
  ensureOne(): string | undefined {
    if (!this.#editable || !this.#ready || this.list().length) return;
    const id = newId();
    this.#pending.set(id, { type: "p", text: "", indent: 0, order: 1024 });
    this.render();
    return id;
  }
  #textNeighbour(id: string, dir: number): string | undefined {
    const { ids, i } = this.#neighbours(id);
    for (let j = i + dir; j >= 0 && j < ids.length; j += dir) if (!TYPES[this.current(ids[j])!.type].void) return ids[j];
  }

  #inlineMarkdown(): void {
    const s = document.getSelection()!;
    const node = s.focusNode;
    if (node?.nodeType !== 3 || node.parentElement?.closest("code")) return;
    const before = (node as Text).data.slice(0, s.focusOffset);
    for (const [re, tag, mark] of INLINE_MD) {
      const m = before.match(re);
      if (!m) continue;
      const r = document.createRange();
      r.setStart(node, s.focusOffset - m[1].length - 2 * mark);
      r.setEnd(node, s.focusOffset);
      r.deleteContents();
      const el = document.createElement(tag);
      el.textContent = m[1];
      r.insertNode(el);
      const after = document.createTextNode("\u200b");
      el.after(after);
      const r2 = document.createRange();
      r2.setStart(after, 1);
      r2.collapse(true);
      s.removeAllRanges();
      s.addRange(r2);
      return;
    }
  }

  // ------------------------------------------------------------ events
  #listen(): void {
    const editor = this.#editor;
    const cellOf = (e: Event) => (e.target as Element).closest?.(".cdoc-text-cell") as HTMLElement | null;
    editor.addEventListener("input", (e) => { const c = cellOf(e); if (c) this.#onCellInput(e as InputEvent, c); else this.#onInput(e as InputEvent); });
    editor.addEventListener("keydown", (e) => { const c = cellOf(e); if (c) this.#onCellKeyDown(e, c); else this.#onKeyDown(e); });
    editor.addEventListener("paste", (e) => { const c = cellOf(e); if (c) this.#onCellPaste(e, c); else this.#onPaste(e); });
    editor.addEventListener("copy", (e) => { this.#copyCells(e, false); });
    editor.addEventListener("cut", (e) => { this.#copyCells(e, true); });
    editor.addEventListener("focusin", (e) => {
      const cell = cellOf(e);
      if (cell) {
        const id = (cell.closest(".cdoc-blk") as HTMLElement).dataset.id!;
        this.#lastCell = { id, cell: cell.dataset.cell! };
        this.#markColumn(cell);
      }
      if (!this.#editable || !TOUCH.matches || !(e.target as Element).closest?.(".cdoc-blk-content[contenteditable], .cdoc-text-cell[contenteditable]")) return;
      ui!.writingId = ((e.target as Element).closest(".cdoc-blk") as HTMLElement).dataset.id!;
      setWriting(true, this);
    });
    editor.addEventListener("focusout", (e) => {
      const c = (e.target as Element).closest?.(".cdoc-blk-content, .cdoc-text-cell") as HTMLElement | null;
      if (!c) return;
      const id = (c.closest(".cdoc-blk") as HTMLElement | null)?.dataset.id;
      if (id && this.current(id) && this.#timers.has(id) && c.isConnected) this.commit(c);
      setTimeout(() => {
        if (!ui) return;
        if (ui.slash?.id === id && document.activeElement !== this.contentEl(id!) && !ui.slashEl.contains(document.activeElement)) closeSlash();
        const a = document.activeElement;
        if (ui.writing && !a?.closest?.(".cdoc-blk-content[contenteditable], .cdoc-text-cell[contenteditable]") && !ui.blockMenuEl.contains(a) && !ui.writebar.contains(a)) setWriting(false);
        this.render();
      }, 0);
    });
    editor.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const a = t.closest(".cdoc-blk-content a[href]") as HTMLAnchorElement | null;
      if (a && (!this.#editable || e.metaKey || e.ctrlKey || !a.closest("[contenteditable=true]"))) { e.preventDefault(); window.open(a.href, "_blank", "noopener"); return; }
      if (a && this.#editable) e.preventDefault();
      const block = t.closest(".cdoc-blk") as HTMLElement | null;
      if (!block) return;
      const id = block.dataset.id!;
      const tb = t.closest(".cdoc-text-table-colh, .cdoc-text-table-rowh, .cdoc-text-cell-menu") as HTMLElement | null;
      if (tb && this.#editable) {
        if (ui && !ui.blockMenuEl.hidden && ui.menuFor?.inst === this && tb.classList.contains("cdoc-text-cell-menu")) { closeBlockMenu(); return; }
        openTableMenu(this, id, tb.dataset.kind as "row" | "col" | "cell", tb.dataset.key!, tb, { keepFocus: TOUCH.matches });
        return;
      }
      if (t.closest(".cdoc-blk-add")) {
        const d = this.current(id)!;
        const nid = !TYPES[d.type].void && !this.contentEl(id)!.textContent && d.type === "p" ? id : this.insertAfter(id, { type: "p" });
        this.focusBlock(nid, 0);
        document.execCommand("insertText", false, "/");
        return;
      }
      if (t.closest(".cdoc-blk-handle")) { openBlockMenu(this, id, t.closest(".cdoc-blk-handle")!); return; }
      if (t.matches('.cdoc-blk[data-type="todo"] input')) { this.change(id, { checked: (t as HTMLInputElement).checked, text: this.contentOf(id) }); this.render(); }
    });
    this.#tail.addEventListener("mousedown", (e) => {
      if (!this.#editable) return;
      e.preventDefault();
      const last = this.list().at(-1);
      if (last && last.data.type === "p" && !this.contentEl(last.id)?.textContent) this.focusBlock(last.id, 0);
      else this.focusBlock(this.insertAfter(last?.id, { type: "p" }), 0);
    });
    // Drag a block by its handle.
    const dropTarget = (y: number): { before: string | null } => {
      for (const b of [...editor.querySelectorAll<HTMLElement>(":scope > .cdoc-blk")].filter((b) => b.dataset.id !== this.#dragId)) {
        const r = b.getBoundingClientRect();
        if (y < r.top + r.height / 2) return { before: b.dataset.id! };
      }
      return { before: null };
    };
    const endDrag = () => { if (this.#dragId) this.#els.get(this.#dragId)?.classList.remove("cdoc-blk-dragging"); this.#dragId = null; this.#dropLine.remove(); };
    editor.addEventListener("dragstart", (e) => {
      const hd = (e.target as Element).closest?.(".cdoc-blk-handle");
      if (!hd) return;
      const block = hd.closest(".cdoc-blk") as HTMLElement;
      this.#dragId = block.dataset.id!;
      e.dataTransfer!.effectAllowed = "move";
      e.dataTransfer!.setData("text/plain", htmlToText(this.contentOf(this.#dragId)));
      e.dataTransfer!.setDragImage(block, 0, 0);
      requestAnimationFrame(() => block.classList.add("cdoc-blk-dragging"));
    });
    editor.addEventListener("dragover", (e) => {
      if (!this.#dragId) return;
      e.preventDefault();
      const { before } = dropTarget(e.clientY);
      const ref = before ? this.#els.get(before) : null;
      this.#dropLine.style.top = `${ref ? ref.offsetTop - 2 : editor.scrollHeight}px`;
      if (!this.#dropLine.isConnected) editor.append(this.#dropLine);
    });
    editor.addEventListener("drop", (e) => {
      if (!this.#dragId) return;
      e.preventDefault();
      const { before } = dropTarget(e.clientY);
      const ids = this.list().map((b) => b.id).filter((x) => x !== this.#dragId);
      const at = before ? ids.indexOf(before) : ids.length;
      this.change(this.#dragId, { order: this.#orderBetween(ids[at - 1], ids[at]) });
      endDrag();
      this.render();
    });
    editor.addEventListener("dragend", endDrag);

    // Tables: the menu buttons keep the cell's focus; column widths by dragging
    // a border; cells chosen by dragging across them or Shift+click.
    editor.addEventListener("mousedown", (e) => {
      const t = e.target as Element;
      if (t.closest?.(".cdoc-text-cell-menu, .cdoc-text-table-colh, .cdoc-text-table-rowh")) e.preventDefault();
    });
    editor.addEventListener("pointerover", (e) => { const td = (e.target as Element).closest?.(".cdoc-text-td"); if (td) this.#markColumn(td); });
    editor.addEventListener("pointerdown", (e) => {
      const t = e.target as HTMLElement;
      const rz = t.closest?.(".cdoc-text-col-resize") as HTMLElement | null;
      if (rz && this.#editable) { this.#resize(e, rz); return; }
      const cell = t.closest?.(".cdoc-text-td")?.querySelector(".cdoc-text-cell") as HTMLElement | null;
      if (!cell || e.button !== 0) { if (this.#cellSel && !t.closest?.(".cdoc-text-cell-menu")) this.#setCellSel(null); return; }
      const id = (cell.closest(".cdoc-blk") as HTMLElement).dataset.id!;
      if (e.shiftKey && this.activeId() === id && this.activeCell() && this.activeCell() !== cell.dataset.cell) {
        e.preventDefault();
        this.#setCellSel({ id, a: this.activeCell()!, b: cell.dataset.cell! });
        return;
      }
      if (this.#cellSel) this.#setCellSel(null);
      const start = cell.dataset.cell!;
      const move = (ev: PointerEvent) => {
        const over = (document.elementFromPoint(ev.clientX, ev.clientY) as Element | null)?.closest(".cdoc-text-td")?.querySelector(".cdoc-text-cell") as HTMLElement | null;
        if (!over || over.closest(".cdoc-blk") !== cell.closest(".cdoc-blk")) return;
        const b = over.dataset.cell!;
        if (b === start && !this.#cellSel) return;
        if (this.#cellSel?.b === b) return;
        this.#setCellSel({ id, a: start, b });
        document.getSelection()?.collapseToEnd?.();
      };
      const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); };
      addEventListener("pointermove", move);
      addEventListener("pointerup", up);
    });
    editor.addEventListener("dblclick", (e) => {
      const rz = (e.target as Element).closest?.(".cdoc-text-col-resize") as HTMLElement | null;
      if (!rz || !this.#editable) return;
      const id = (rz.closest(".cdoc-blk") as HTMLElement).dataset.id!;
      const t = tableOf(this.current(id));
      const c = t.cols[rz.dataset.col!];
      if (!c) return;
      const { width: _w, ...rest } = c;
      t.cols[rz.dataset.col!] = rest;
      this.#setTable(id, t);
    });
  }

  /** Shows the column handle of the hovered or focused cell's column. */
  #markColumn(cellOrTd: Element): void {
    const td = cellOrTd.closest(".cdoc-text-td") as HTMLElement | null;
    const table = td?.closest("table");
    if (!td || !table) return;
    for (const h of table.querySelectorAll<HTMLElement>(".cdoc-text-table-colh")) h.classList.toggle("cdoc-text-on", h.dataset.key === td.dataset.col);
  }

  #resize(e: PointerEvent, rz: HTMLElement): void {
    e.preventDefault();
    const id = (rz.closest(".cdoc-blk") as HTMLElement).dataset.id!;
    const colId = rz.dataset.col!;
    const table = rz.closest("table") as HTMLTableElement;
    const col = table.querySelector(`col[data-col="${CSS.escape(colId)}"]`) as HTMLTableColElement;
    const x0 = e.clientX, w0 = col.getBoundingClientRect().width || parseFloat(col.style.width) || 0;
    const t0 = parseFloat(table.style.width) || table.getBoundingClientRect().width;
    let w = w0;
    table.classList.add("cdoc-text-resizing");
    const move = (ev: PointerEvent) => {
      w = Math.max(MIN_COL_WIDTH, Math.round(w0 + ev.clientX - x0));
      col.style.width = `${w}px`;
      table.style.width = `${t0 - w0 + w}px`;
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      table.classList.remove("cdoc-text-resizing");
      if (w === w0 || !this.current(id)) return;
      const t = tableOf(this.current(id));
      if (t.cols[colId]) { t.cols[colId] = { ...t.cols[colId], width: w }; this.#setTable(id, t); }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  }

  #onInput(e: InputEvent): void {
    const c = (e.target as Element).closest?.(".cdoc-blk-content") as HTMLElement | null;
    if (!c) return;
    const id = (c.closest(".cdoc-blk") as HTMLElement).dataset.id!;
    const d = this.current(id);
    if (!d) return;
    if (!c.textContent && !c.querySelector("img")) c.innerHTML = "";
    const text = (c.textContent || "").replace(/\u00a0/g, " ");
    const at = caretOffset(c);
    if (d.type === "p" && e.inputType === "insertText") {
      if (e.data === " ") {
        const head = text.slice(0, at - 1);
        for (const [re, type, extra] of SHORTCUTS) {
          if (at > 1 && re.test(head)) { rangeOf(c, 0, at).deleteContents(); this.setType(id, type, extra); this.focusBlock(id, 0); return; }
        }
      }
      if (text === "```") { c.textContent = ""; this.setType(id, "code"); this.focusBlock(id, 0); return; }
      if (text === "---") {
        c.textContent = "";
        this.setType(id, "divider");
        const next = this.#neighbours(id).next;
        this.focusBlock(next && !TYPES[this.current(next)!.type].void && !this.current(next)!.text ? next : this.insertAfter(id, { type: "p" }), 0);
        return;
      }
    }
    if (!TYPES[d.type].plain && e.inputType === "insertText" && /[`*_~]/.test(e.data || "")) this.#inlineMarkdown();
    this.change(id, { text: this.contentOf(id) }, { later: true });
    updateSlash(this, c, id);
    this.#editor.classList.toggle("cdoc-text-lonely", this.list().length === 1 && !c.textContent);
  }

  #onKeyDown(e: KeyboardEvent): void {
    const c = (e.target as Element).closest?.(".cdoc-blk-content") as HTMLElement | null;
    if (!c || e.isComposing) return;
    const id = (c.closest(".cdoc-blk") as HTMLElement).dataset.id!;
    const d = this.current(id);
    if (!d) return;
    const mod = e.metaKey || e.ctrlKey;
    if (ui?.slash && ui.slash.inst === this && slashKey(e)) return;
    const plain = !!TYPES[d.type].plain;
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b" || k === "i" || k === "u") { e.preventDefault(); if (!plain) format(({ b: "bold", i: "italic", u: "underline" } as Record<string, string>)[k]); return; }
      if (k === "e") { e.preventDefault(); if (!plain) format("code"); return; }
      if (k === "s" && e.shiftKey) { e.preventDefault(); if (!plain) format("strikeThrough"); return; }
      if (k === "k") { e.preventDefault(); if (!plain) format("link"); return; }
      if (k === "d") { e.preventDefault(); this.duplicate(id); return; }
    }
    if (mod && e.altKey && e.code === "KeyM") { e.preventDefault(); commentOnSelection(); return; }
    if (mod && e.altKey && /^Digit[0-3]$/.test(e.code)) { e.preventDefault(); this.setType(id, ["p", "h1", "h2", "h3"][+e.code.slice(5)]); this.focusBlock(id); return; }
    if (mod && e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); this.move(id, e.key === "ArrowUp" ? -1 : 1); return; }
    const txt = c.textContent || "";
    switch (e.key) {
      case "Enter": {
        if (plain) {
          if (!e.shiftKey && txt.endsWith("\n") && caretOffset(c) === txt.length) {
            e.preventDefault();
            c.textContent = txt.replace(/\n$/, "");
            this.change(id, { text: c.textContent });
            this.focusBlock(this.insertAfter(id, { type: "p" }), 0);
            return;
          }
          e.preventDefault();
          document.execCommand("insertText", false, "\n");
          return;
        }
        if (e.shiftKey) { e.preventDefault(); if (!document.execCommand("insertLineBreak")) document.execCommand("insertHTML", false, "<br>"); return; }
        e.preventDefault();
        // "|a|b|" and Enter: a table with that row (and one more to type in).
        const row = d.type === "p" ? txt.replace(/\u00a0/g, " ").trim().match(/^\|(.*\|.*)\|$/) : null;
        if (row) {
          const cells = row[1].split("|").map((x) => escapeHtml(x.trim()));
          const t = newTable(0, 0, [cells, cells.map(() => "")]);
          const tid = this.addTable(id, true, t);
          const rows = sortedIds(t.rows), cols = sortedIds(t.cols);
          this.focusCell(tid, cellKey(rows[1], cols[0]), 0);
          return;
        }
        if (TYPES[d.type].list && !txt) { if (d.indent) this.indentBy(id, -1); else this.setType(id, "p"); this.focusBlock(id, 0); return; }
        this.#splitBlock(id);
        return;
      }
      case "Backspace": {
        if (!collapsed() || caretOffset(c) !== 0) return;
        e.preventDefault();
        if (d.type !== "p") { this.setType(id, "p"); this.focusBlock(id, 0); return; }
        if (d.indent) { this.indentBy(id, -1); this.focusBlock(id, 0); return; }
        if (!txt && this.#neighbours(id).prev) {
          const { prev } = this.#neighbours(id);
          if (TYPES[this.current(prev!)!.type].void) { this.#remove(prev!); this.render(); this.focusBlock(id, 0); return; }
          this.#remove(id);
          this.render();
          this.focusBlock(prev!);
          return;
        }
        this.#mergeUp(id);
        return;
      }
      case "Delete": {
        if (!collapsed() || caretOffset(c) !== txt.length) return;
        const { next } = this.#neighbours(id);
        if (!next) return;
        e.preventDefault();
        if (TYPES[this.current(next)!.type].void) { this.#remove(next); this.render(); this.focusBlock(id, txt.length); return; }
        this.#mergeUp(next);
        return;
      }
      case "Tab": {
        e.preventDefault();
        if (plain && !e.shiftKey) { document.execCommand("insertText", false, "  "); return; }
        this.indentBy(id, e.shiftKey ? -1 : 1);
        this.focusBlock(id, caretOffset(c));
        return;
      }
      case "ArrowUp":
      case "ArrowLeft": {
        if (e.shiftKey || !collapsed()) return;
        if (e.key === "ArrowLeft" ? caretOffset(c) !== 0 : !onEdgeLine(c, false)) return;
        const to = this.#textNeighbour(id, -1);
        if (to) { e.preventDefault(); this.focusBlock(to, Infinity); }
        return;
      }
      case "ArrowDown":
      case "ArrowRight": {
        if (e.shiftKey || !collapsed()) return;
        if (e.key === "ArrowRight" ? caretOffset(c) !== txt.length : !onEdgeLine(c, true)) return;
        const to = this.#textNeighbour(id, 1);
        if (to) { e.preventDefault(); this.focusBlock(to, 0); } else if (plain && e.key === "ArrowDown") { e.preventDefault(); this.focusBlock(this.insertAfter(id, { type: "p" }), 0); }
        return;
      }
      case "Escape": c.blur(); return;
    }
  }

  /** Pasted blocks with a table among them: after the caret's block (in its place when it is empty), the text after the caret below them. */
  #pasteBlocks(id: string, c: HTMLElement, parts: TextBlock[]): void {
    const rest = extractAfter(c, false);
    const empty = !(c.textContent || "").trim();
    this.change(id, { text: this.contentOf(id) });
    let last = id;
    for (const p of parts) last = this.insertAfter(last, p);
    if (empty) this.#remove(id);
    if (rest || !this.#neighbours(last).next) { const nid = this.insertAfter(last, { type: "p", text: rest }); this.render(); this.focusBlock(nid, 0); return; }
    this.render();
    this.focusBlock(last);
  }

  // ------------------------------------------------------------ table cells
  #cellPlace(c: HTMLElement): { id: string; key: string; rows: string[]; cols: string[]; r: number; k: number; t: TableData } {
    const id = (c.closest(".cdoc-blk") as HTMLElement).dataset.id!;
    const key = c.dataset.cell!;
    const t = tableOf(this.current(id));
    const rows = sortedIds(t.rows), cols = sortedIds(t.cols);
    const [row, col] = key.split(":");
    return { id, key, rows, cols, r: rows.indexOf(row), k: cols.indexOf(col), t };
  }

  #onCellInput(e: InputEvent, c: HTMLElement): void {
    if (!c.textContent && !c.querySelector("img")) c.innerHTML = "";
    if (e.inputType === "insertText" && /[`*_~]/.test(e.data || "")) this.#inlineMarkdown();
    this.commit(c, { later: true });
  }

  #onCellKeyDown(e: KeyboardEvent, c: HTMLElement): void {
    if (e.isComposing) return;
    const p = this.#cellPlace(c);
    if (!this.current(p.id)) return;
    const mod = e.metaKey || e.ctrlKey;
    if (this.#cellSel) {
      if ((e.key === "Backspace" || e.key === "Delete") && this.#editable) { e.preventDefault(); const sel = this.#cellSel; this.#setCellSel(null); this.#clearCells(sel); return; }
      if (!["Shift", "Control", "Meta", "Alt"].includes(e.key) && !(mod && /^[cx]$/i.test(e.key))) this.#setCellSel(null);
    }
    if (mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "b" || k === "i" || k === "u") { e.preventDefault(); format(({ b: "bold", i: "italic", u: "underline" } as Record<string, string>)[k]); return; }
      if (k === "e") { e.preventDefault(); format("code"); return; }
      if (k === "s" && e.shiftKey) { e.preventDefault(); format("strikeThrough"); return; }
      if (k === "k") { e.preventDefault(); format("link"); return; }
    }
    if (mod && e.altKey && e.code === "KeyM") { e.preventDefault(); commentOnSelection(); return; }
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      const b = c.closest(".cdoc-text-td")?.querySelector(".cdoc-text-cell-menu");
      if (b) openTableMenu(this, p.id, "cell", p.key, b);
      return;
    }
    const { id, rows, cols, r, k } = p;
    const at = (ri: number, ci: number) => cellKey(rows[ri], cols[ci]);
    const txt = c.textContent || "";
    switch (e.key) {
      case "Tab": {
        e.preventDefault();
        const n = r * cols.length + k + (e.shiftKey ? -1 : 1);
        if (n < 0) return;
        if (n >= rows.length * cols.length) { this.tableOp(id, "row-insert", rows.at(-1)!, 1); const t = tableOf(this.current(id)); this.focusCell(id, cellKey(sortedIds(t.rows).at(-1)!, cols[0]), 0); return; }
        this.focusCell(id, at(Math.floor(n / cols.length), n % cols.length));
        return;
      }
      case "Enter": {
        e.preventDefault();
        if (!document.execCommand("insertLineBreak")) document.execCommand("insertHTML", false, "<br>");
        return;
      }
      case "Backspace": {
        if (!collapsed() || caretOffset(c) !== 0) return;
        e.preventDefault(); // cells don't merge
        if (r === 0 && k === 0 && isEmptyTable(p.t)) {
          this.#put(id, { type: "p", text: "", indent: 0, order: this.current(id)!.order });
          this.render();
          this.focusBlock(id, 0);
        }
        return;
      }
      case "Delete": {
        if (collapsed() && caretOffset(c) === txt.length) e.preventDefault();
        return;
      }
      case "ArrowUp":
      case "ArrowDown": {
        if (e.shiftKey || !collapsed()) return;
        const down = e.key === "ArrowDown";
        if (!onEdgeLine(c, down)) return;
        e.preventDefault();
        const ri = r + (down ? 1 : -1);
        if (ri >= 0 && ri < rows.length) { this.focusCell(id, at(ri, k), down ? 0 : Infinity); return; }
        const to = this.#textNeighbour(id, down ? 1 : -1);
        if (to) this.focusBlock(to, down ? 0 : Infinity);
        else if (down) this.focusBlock(this.insertAfter(id, { type: "p" }), 0);
        return;
      }
      case "ArrowLeft": {
        if (e.shiftKey || !collapsed() || caretOffset(c) !== 0) return;
        const n = r * cols.length + k - 1;
        if (n >= 0) { e.preventDefault(); this.focusCell(id, at(Math.floor(n / cols.length), n % cols.length), Infinity); return; }
        const to = this.#textNeighbour(id, -1);
        if (to) { e.preventDefault(); this.focusBlock(to, Infinity); }
        return;
      }
      case "ArrowRight": {
        if (e.shiftKey || !collapsed() || caretOffset(c) !== txt.length) return;
        const n = r * cols.length + k + 1;
        if (n < rows.length * cols.length) { e.preventDefault(); this.focusCell(id, at(Math.floor(n / cols.length), n % cols.length), 0); return; }
        const to = this.#textNeighbour(id, 1);
        if (to) { e.preventDefault(); this.focusBlock(to, 0); }
        return;
      }
      case "Escape": c.blur(); return;
    }
  }

  #onCellPaste(e: ClipboardEvent, c: HTMLElement): void {
    if (!e.clipboardData) return;
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    const grid = (html && gridFromHtml(html)?.grid) || gridFromTsv(text);
    if (grid && (grid.length > 1 || grid[0].length > 1)) {
      // Cells into the grid from this one on, growing it.
      const p = this.#cellPlace(c);
      const [row, col] = p.key.split(":");
      this.commit(c);
      this.#setTable(p.id, putGrid(tableOf(this.current(p.id)), row, col, grid));
      this.focusCell(p.id, p.key);
      return;
    }
    const one = grid ? grid[0][0] : html ? sanitize(html) : textToHtml(text);
    document.execCommand("insertHTML", false, one);
  }

  #onPaste(e: ClipboardEvent): void {
    const c = (e.target as Element).closest?.(".cdoc-blk-content") as HTMLElement | null;
    if (!c || !e.clipboardData) return;
    const id = (c.closest(".cdoc-blk") as HTMLElement).dataset.id!;
    const d = this.current(id)!;
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    if (TYPES[d.type].plain) { document.execCommand("insertText", false, text); return; }
    const tsv = html ? null : gridFromTsv(text);
    const parts = html ? htmlBlocks(html) : tsv ? [tableRecord(0, newTable(0, 0, tsv))] : textBlocks(text);
    if (parts.some((p) => p.type === "table")) { this.#pasteBlocks(id, c, parts); return; }
    if (parts.length <= 1) { const one = parts[0]; if (one) document.execCommand("insertHTML", false, one.type === "code" ? textToHtml(one.text || "") : one.text || ""); return; }
    const rest = extractAfter(c, false);
    const first = parts.shift()!;
    const r = document.getSelection()!.getRangeAt(0);
    const tmp = document.createElement("template");
    tmp.innerHTML = first.type === "code" ? textToHtml(first.text || "") : first.text || "";
    r.insertNode(tmp.content);
    if (!(c.textContent || "").trim() && first.type !== "p") this.change(id, { type: first.type, text: this.contentOf(id) }); else this.change(id, { text: this.contentOf(id) });
    let last = id;
    for (const p of parts) last = this.insertAfter(last, p);
    const lc = this.contentEl(last)!;
    const at = (lc.textContent || "").length;
    if (rest) this.change(last, { text: TYPES[this.current(last)!.type].plain ? htmlToText(rest) : (this.current(last)!.text || "") + rest });
    this.render();
    if (rest) this.#fill(lc, this.current(last)!.type, this.current(last)!.text);
    this.focusBlock(last, at);
  }
}
