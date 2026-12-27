// Inline HTML of a text block, carets and paste parsing: the Note template's
// rules (examples/docs/note/app.js in Capricode Docs), plus tables.
import { gridFromTable, newTable, tableRecord } from "./table";

export interface TextBlock {
  type: string;
  /** Inline HTML (b, i, u, s, code, a, br, mark) for text blocks; plain text for code blocks. */
  text?: string;
  order?: number;
  indent?: number;
  checked?: boolean;
  /** Image blocks: the reference of the picture (what `pickImage` returned as `key`). */
  ref?: string;
  [key: string]: unknown;
}

export interface BlockType {
  label: string;
  hint: string;
  icon: string;
  placeholder?: string;
  keys: string;
  list?: boolean;
  plain?: boolean;
  void?: boolean;
  /** Table blocks: cells instead of text (see table.ts). */
  table?: boolean;
}

export const TYPES: Record<string, BlockType> = {
  p: { label: "Text", hint: "Plain text", icon: "Aa", placeholder: "Type “/” for blocks", keys: "text paragraph plain" },
  h1: { label: "Heading 1", hint: "Big section heading", icon: "H1", placeholder: "Heading 1", keys: "heading1 h1 title" },
  h2: { label: "Heading 2", hint: "Medium heading", icon: "H2", placeholder: "Heading 2", keys: "heading2 h2 subtitle" },
  h3: { label: "Heading 3", hint: "Small heading", icon: "H3", placeholder: "Heading 3", keys: "heading3 h3" },
  bullet: { label: "Bulleted list", hint: "A simple list", icon: "•", placeholder: "List", list: true, keys: "bulleted list ul unordered" },
  numbered: { label: "Numbered list", hint: "A list with numbers", icon: "1.", placeholder: "List", list: true, keys: "numbered list ol ordered" },
  todo: { label: "To-do", hint: "Track tasks with a checkbox", icon: "☑", placeholder: "To-do", list: true, keys: "todo to-do task checkbox" },
  quote: { label: "Quote", hint: "Capture a quote", icon: "❝", placeholder: "Quote", keys: "quote blockquote" },
  callout: { label: "Callout", hint: "Make it stand out", icon: "💡", placeholder: "Callout", keys: "callout info note highlight" },
  code: { label: "Code", hint: "A code snippet", icon: "</>", placeholder: "Code", plain: true, keys: "code snippet pre" },
  divider: { label: "Divider", hint: "Separate sections", icon: "—", void: true, keys: "divider line separator hr" },
  table: { label: "Table", hint: "Rows and columns", icon: "▦", table: true, keys: "table grid rows columns spreadsheet" },
  image: { label: "Image", hint: "A picture from your files", icon: "▣", void: true, keys: "image picture photo" },
};
export const MAX_INDENT = 6;
export const newId = (): string => "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------------------------------------------------------------- inline HTML
const INLINE: Record<string, string> = { B: "b", STRONG: "b", I: "i", EM: "i", U: "u", S: "s", STRIKE: "s", DEL: "s", CODE: "code", A: "a", BR: "br", MARK: "mark" };
export const escapeHtml = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function safeHref(h: string | null | undefined): string | null {
  h = (h || "").trim();
  if (/^(https?:|mailto:|tel:)/i.test(h)) return h;
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(h)) return "https://" + h;
  return null;
}

export function sanitize(html: string): string {
  const t = document.createElement("template");
  t.innerHTML = html;
  const walk = (node: Node): string => {
    let out = "";
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += escapeHtml((n as Text).data.replace(/\u200b/g, "")); continue; }
      if (n.nodeType !== 1) continue;
      const el = n as Element;
      const tag = INLINE[el.tagName];
      const inner = walk(el);
      if (tag === "br") out += "<br>";
      else if (tag === "a") { const h = safeHref(el.getAttribute("href")); out += h ? `<a href="${escapeHtml(h)}">${inner}</a>` : inner; }
      else if (tag) out += inner ? `<${tag}>${inner}</${tag}>` : "";
      else if (/^(DIV|P|LI|H[1-6]|BLOCKQUOTE|PRE)$/.test(el.tagName) && out && !out.endsWith("<br>")) out += "<br>" + inner;
      else out += inner;
    }
    return out;
  };
  return walk(t.content).replace(/(<br>)+$/, "");
}

export function htmlToText(html: string): string {
  const t = document.createElement("template");
  t.innerHTML = html.replace(/<br>/g, "\n");
  return t.content.textContent || "";
}
export const textToHtml = (s: string): string => escapeHtml(s).replace(/\n/g, "<br>");

// ---------------------------------------------------------------- caret
export function caretOffset(el: Element | null | undefined): number {
  const s = document.getSelection();
  if (!el || !s || !s.rangeCount || !s.focusNode || !el.contains(s.focusNode)) return -1;
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setEnd(s.focusNode, s.focusOffset);
  return r.toString().length;
}
export function pointAt(el: Node, offset: number): [Text, number] | null {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n: Text | null, left = offset;
  while ((n = w.nextNode() as Text | null)) {
    if (left <= n.data.length) return [n, left];
    left -= n.data.length;
  }
  return null;
}
export function rangeOf(el: Node, start: number, end: number): Range {
  const r = document.createRange();
  r.selectNodeContents(el);
  const a = pointAt(el, start), b = pointAt(el, end);
  if (a) r.setStart(a[0], a[1]);
  if (b) r.setEnd(b[0], b[1]); else r.collapse(!a);
  return r;
}
export function setCaret(el: HTMLElement | null | undefined, offset: number): void {
  if (!el) return;
  el.focus({ preventScroll: true });
  const s = document.getSelection();
  if (!s) return;
  const r = document.createRange();
  const p = offset === Infinity ? null : pointAt(el, offset);
  if (p) { r.setStart(p[0], p[1]); r.collapse(true); } else { r.selectNodeContents(el); r.collapse(offset === 0); }
  s.removeAllRanges();
  s.addRange(r);
  const rect = el.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > innerHeight) el.scrollIntoView({ block: "nearest" });
}
export function collapsed(): boolean { const s = document.getSelection(); return !!s && s.rangeCount > 0 && s.isCollapsed; }
export function caretRect(): DOMRect | null {
  const s = document.getSelection();
  if (!s || !s.rangeCount) return null;
  let rect: DOMRect | undefined = s.getRangeAt(0).cloneRange().getClientRects()[0];
  if (!rect) {
    const n = s.focusNode;
    const el = n?.nodeType === 1 ? (n as Element) : n?.parentElement;
    rect = el?.getBoundingClientRect();
  }
  return rect ?? null;
}
export function onEdgeLine(el: HTMLElement, last: boolean): boolean {
  const rect = caretRect();
  if (!rect || !el.textContent) return true;
  const box = el.getBoundingClientRect();
  const line = parseFloat(getComputedStyle(el).lineHeight) || 24;
  return last ? box.bottom - rect.bottom < line * 0.8 : rect.top - box.top < line * 0.8;
}
export function extractAfter(el: HTMLElement, plain: boolean): string {
  const s = document.getSelection()!;
  const r = s.getRangeAt(0);
  r.deleteContents();
  const after = document.createRange();
  after.setStart(r.endContainer, r.endOffset);
  after.setEnd(el, el.childNodes.length);
  const d = document.createElement("div");
  d.append(after.extractContents());
  return plain ? d.textContent || "" : sanitize(d.innerHTML);
}
export const contentOfNode = (node: Node | null | undefined): HTMLElement | null =>
  ((node?.nodeType === 1 ? (node as Element) : node?.parentElement)?.closest?.(".cdoc-blk-content") as HTMLElement | null) ?? null;
/** The text box a node is in: a block's content or a table cell. */
export const editableOfNode = (node: Node | null | undefined): HTMLElement | null =>
  ((node?.nodeType === 1 ? (node as Element) : node?.parentElement)?.closest?.(".cdoc-blk-content, .cdoc-text-cell") as HTMLElement | null) ?? null;

// ---------------------------------------------------------------- shortcuts and paste
export const SHORTCUTS: [RegExp, string, Partial<TextBlock>?][] = [
  [/^#$/, "h1"], [/^##$/, "h2"], [/^###$/, "h3"],
  [/^[-*+]$/, "bullet"], [/^\d+[.)]$/, "numbered"],
  [/^\[ ?\]$/, "todo"], [/^\[x\]$/i, "todo", { checked: true }],
  [/^[>"|]$/, "quote"], [/^!$/, "callout"],
];
export const INLINE_MD: [RegExp, string, number][] = [
  [/`([^`]+)`$/, "code", 1], [/\*\*([^*]+)\*\*$/, "b", 2], [/__([^_]+)__$/, "b", 2],
  [/(?:^|[^*\w])\*([^*\s][^*]*)\*$/, "i", 1], [/(?:^|[^_\w])_([^_\s][^_]*)_$/, "i", 1], [/~~([^~]+)~~$/, "s", 2],
];

export function textBlocks(text: string): TextBlock[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 1 && !lines.at(-1)!.trim()) lines.pop();
  return lines.map((line) => {
    const m = line.match(/^(\s*)(#{1,3}|[-*+]|\d+[.)]|\[ ?\]|\[x\]|>)\s+(.*)$/i);
    const indent = Math.min(MAX_INDENT, Math.floor(line.match(/^\s*/)![0].replace(/\t/g, "  ").length / 2));
    if (!m) return { type: "p", text: escapeHtml(line) };
    const sh = SHORTCUTS.find(([re]) => re.test(m[2]));
    const type = sh ? sh[1] : "p";
    return { type, text: escapeHtml(m[3]), indent: TYPES[type].list ? indent : 0, ...(sh?.[2] || {}) };
  });
}

export function htmlBlocks(html: string): TextBlock[] {
  const t = document.createElement("template");
  t.innerHTML = html;
  const out: TextBlock[] = [], inline: Node[] = [];
  const flushInline = () => {
    const d = document.createElement("div");
    d.append(...inline.splice(0));
    const s = sanitize(d.innerHTML).trim();
    if (s) out.push({ type: "p", text: s });
  };
  const walk = (node: Node, depth: number) => {
    for (const n of [...node.childNodes]) {
      const el = n as Element;
      if (n.nodeType === 1 && /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|UL|OL|HR|TABLE|TR|SECTION|ARTICLE)$/.test(el.tagName)) {
        flushInline();
        const tag = el.tagName;
        if (tag === "UL" || tag === "OL") { walk(el, depth + 1); continue; }
        if (tag === "HR") { out.push({ type: "divider" }); continue; }
        if (tag === "TABLE") {
          // A table with two rows or columns or more becomes a table block (Excel, Google Sheets, the web).
          const g = gridFromTable(el as HTMLTableElement);
          if (g && (g.grid.length > 1 || Math.max(...g.grid.map((r) => r.length)) > 1)) { out.push(tableRecord(undefined, newTable(0, 0, g.grid, g.header))); continue; }
        }
        if (tag === "PRE") { out.push({ type: "code", text: (el.textContent || "").replace(/\n$/, "") }); continue; }
        if (tag === "DIV" || tag === "SECTION" || tag === "ARTICLE" || tag === "TABLE" || tag === "TR") { walk(el, depth); continue; }
        const nested = [...el.children].filter((k) => k.tagName === "UL" || k.tagName === "OL");
        nested.forEach((k) => k.remove());
        const text = sanitize(el.innerHTML).trim();
        let type = ({ H1: "h1", H2: "h2", H3: "h3", H4: "h3", H5: "h3", H6: "h3", BLOCKQUOTE: "quote" } as Record<string, string>)[tag] || "p";
        if (tag === "LI") {
          const cb = el.querySelector("input[type=checkbox]") as HTMLInputElement | null;
          type = cb ? "todo" : el.parentElement?.tagName === "OL" ? "numbered" : "bullet";
          out.push({ type, text, indent: Math.max(0, depth - 1), ...(cb?.checked ? { checked: true } : {}) });
        } else if (text) out.push({ type, text });
        for (const k of nested) walk(k, depth + 1);
      } else if (n.nodeType === 1 && el.tagName === "BR") flushInline();
      else if (n.nodeType === 1 && /^(STYLE|SCRIPT|META|TITLE|HEAD)$/.test(el.tagName)) continue;
      else if (n.nodeType === 1 && el.querySelector("p,div,h1,h2,h3,h4,h5,h6,li,blockquote,pre,ul,ol,hr,table")) { flushInline(); walk(el, depth); }
      else inline.push(n);
    }
    flushInline();
  };
  walk(t.content, 0);
  return out;
}

/** Blocks from plain text (one per line; "- ", "1. ", "[] ", "# " as in the shortcuts), with orders: for scripts and migrations. */
export function fromText(text: string): TextBlock[] {
  return textBlocks(text || "").filter((b) => b.text || b.type !== "p").map((b, i) => ({ ...b, order: (i + 1) * 1024 }));
}
