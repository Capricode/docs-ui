// Other people's carets and selections in a <cdoc-text> (the Note
// template's presence, made for several editors on one page).
//
// The element takes an adapter: el.presence = { set(patch), subscribe(cb),
// onFollow?(cb) }. subscribe gets [{ id, name, color, state, mine }] like
// lm.presence. The element only ever owns one key of the viewer's state:
// it calls set({ cdocText: { collection, block, anchor, focus } }) while
// its caret or selection is inside it and set({ cdocText: null }) when it
// leaves (offsets in the block's text). An adapter that merges patches
// (lm.js presenceAdapter()) keeps the page's own parts; lm.presence itself
// works too when the page keeps nothing else in its state.
import { pointAt, rangeOf } from "./html";

export interface PresencePerson { id: string; name?: string; color?: string; state?: unknown; mine?: boolean }
export interface TextPresencePart {
  collection: string;
  block: string;
  anchor: number;
  focus: number;
  /** In a table block: the cell ("<rowId>:<colId>"); offsets are in that cell's text. */
  cell?: string;
  /** Published from the empty editor's placeholder block (an unsaved block with an id of this client's own). */
  empty?: true;
}
export interface TextPresenceAdapter {
  set(patch: { cdocText: TextPresencePart | null }): unknown;
  subscribe(cb: (people: PresencePerson[]) => void): (() => void) | void;
  onFollow?(cb: (person: PresencePerson | null) => void): (() => void) | void;
}

/** What the editor offers the presence layer. */
export interface PresenceHost extends HTMLElement {
  readonly collection: string | null;
  contentEl(id: string): HTMLElement | null;
  activeId(): string | undefined;
  /** The focused table cell ("<rowId>:<colId>"), if any. */
  activeCell(): string | undefined;
  cellEl(id: string, cell: string): HTMLElement | null;
  /** The id of the only block when nothing is stored yet (the placeholder block of an empty editor). */
  lonelyId(): string | undefined;
}

export const KEY = "cdocText";
const SEND_EVERY = 80; // ms between two sends at most (the last one always goes)

// Which editor published the part last, per adapter (several editors share one).
const owners = new WeakMap<object, PresenceHost>();

const partOf = (p: PresencePerson): Partial<TextPresencePart> | null => {
  const s = p.state as Record<string, unknown> | null | undefined;
  const part = s && typeof s === "object" ? (s[KEY] as Partial<TextPresencePart> | null | undefined) : null;
  return part && typeof part === "object" ? part : null;
};

/** The caret's box at a text offset in `c`, in the viewport. */
function caretBox(c: HTMLElement, offset: number): DOMRect {
  const len = (c.textContent || "").length;
  const n = Math.max(0, Math.min(Number(offset) || 0, len));
  const p = pointAt(c, n);
  if (p) {
    const r = document.createRange();
    r.setStart(p[0], p[1]);
    r.collapse(true);
    const rects = r.getClientRects();
    // At the end of a wrapped line a collapsed range has two boxes: the next line's.
    const box = rects[rects.length - 1];
    if (box && box.height) return box;
  }
  const b = c.getBoundingClientRect(), cs = getComputedStyle(c);
  const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5 || 24;
  return new DOMRect(b.left + (parseFloat(cs.paddingLeft) || 0), b.top + (parseFloat(cs.paddingTop) || 0), 0, line);
}

interface Caret { el: HTMLElement; sels: HTMLElement; bar: HTMLElement; label: HTMLElement | null; key: string }

export class TextPresence {
  #host: PresenceHost;
  #adapter: TextPresenceAdapter;
  #layer: HTMLElement;
  #people: PresencePerson[] = [];
  #carets = new Map<string, Caret>();
  #off: (() => void)[] = [];
  #told = "null";
  #sendTimer = 0;
  #lastSend = 0;
  #pending: TextPresencePart | null = null;
  #frame = 0;
  #following: string | null = null;
  #followScrolled = "";

  constructor(host: PresenceHost, adapter: TextPresenceAdapter) {
    this.#host = host;
    this.#adapter = adapter;
    this.#layer = Object.assign(document.createElement("div"), { className: "cdoc-text-people" });
    this.#layer.setAttribute("aria-hidden", "true");
  }

  get layer(): HTMLElement { return this.#layer; }

  start(): void {
    if (this.#off.length) return;
    this.#host.append(this.#layer);
    const sel = () => this.#tell();
    document.addEventListener("selectionchange", sel);
    this.#off.push(() => document.removeEventListener("selectionchange", sel));
    const out = () => setTimeout(() => this.#tell(), 0);
    this.#host.addEventListener("focusout", out);
    this.#off.push(() => this.#host.removeEventListener("focusout", out));
    const redraw = () => this.schedule();
    this.#host.addEventListener("input", redraw);
    addEventListener("resize", redraw, { passive: true });
    addEventListener("scroll", redraw, { capture: true, passive: true });
    this.#off.push(() => { this.#host.removeEventListener("input", redraw); removeEventListener("resize", redraw); removeEventListener("scroll", redraw, { capture: true }); });
    if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(redraw); ro.observe(this.#host); this.#off.push(() => ro.disconnect()); }
    const unsub = this.#adapter.subscribe((list) => {
      const coll = this.#host.collection;
      this.#people = (Array.isArray(list) ? list : []).filter((p) => {
        const part = p && !p.mine ? partOf(p) : null;
        return !!part && part.collection === coll && typeof part.block === "string";
      });
      this.schedule();
    });
    if (typeof unsub === "function") this.#off.push(unsub);
    const unfollow = this.#adapter.onFollow?.((p) => {
      this.#following = p && p.id != null ? String(p.id) : null;
      this.#followScrolled = "";
      if (p && !this.#people.some((x) => x.id === p.id)) {
        const part = partOf(p);
        if (part && part.collection === this.#host.collection && typeof part.block === "string") this.#people.push(p);
      }
      this.schedule();
    });
    if (typeof unfollow === "function") this.#off.push(unfollow);
    this.#tell();
  }

  stop(): void {
    for (const off of this.#off.splice(0)) off();
    clearTimeout(this.#sendTimer);
    cancelAnimationFrame(this.#frame);
    this.#clearMine();
    this.#layer.remove();
    this.#carets.clear();
    this.#layer.replaceChildren();
  }

  // ---------------------------------------------------------- ours
  /** Our caret and selection in this editor, as text offsets in the block. */
  #mine(): TextPresencePart | null {
    const coll = this.#host.collection;
    const id = this.#host.activeId();
    if (!coll || !id) return null;
    const cell = this.#host.activeCell();
    const c = cell ? this.#host.cellEl(id, cell) : this.#host.contentEl(id);
    const s = document.getSelection();
    if (!c || !s || !s.rangeCount || !s.focusNode || !c.contains(s.focusNode)) return null;
    const upTo = (node: Node, offset: number) => { const r = document.createRange(); r.selectNodeContents(c); r.setEnd(node, offset); return r.toString().length; };
    const focus = upTo(s.focusNode, s.focusOffset);
    const anchor = s.anchorNode && c.contains(s.anchorNode) ? upTo(s.anchorNode, s.anchorOffset) : focus;
    const part: TextPresencePart = { collection: coll, block: id, anchor: Math.max(0, anchor), focus: Math.max(0, focus) };
    if (cell) part.cell = cell;
    if (this.#host.lonelyId() === id) part.empty = true;
    return part;
  }

  #tell(): void {
    const part = this.#mine();
    if (part) { owners.set(this.#adapter, this.#host); this.#send(part); return; }
    this.#clearMine();
  }

  /** Takes our part away, unless another editor has published since. */
  #clearMine(): void {
    if (owners.get(this.#adapter) !== this.#host) return;
    owners.delete(this.#adapter);
    this.#send(null);
  }

  #send(part: TextPresencePart | null): void {
    const key = JSON.stringify(part);
    this.#pending = part;
    if (key === this.#told && !this.#sendTimer) return;
    clearTimeout(this.#sendTimer);
    const wait = Math.max(0, this.#lastSend + SEND_EVERY - Date.now());
    const go = () => {
      this.#sendTimer = 0;
      const k = JSON.stringify(this.#pending);
      if (k === this.#told) return;
      this.#told = k;
      this.#lastSend = Date.now();
      try { void this.#adapter.set({ [KEY]: this.#pending } as { cdocText: TextPresencePart | null }); } catch (e) { console.warn("cdoc-text: presence.set failed", e); }
    };
    // Leaving goes at once (another editor may take over right after).
    if (part === null || wait === 0) go(); else this.#sendTimer = window.setTimeout(go, wait);
  }

  // ---------------------------------------------------------- theirs
  schedule(): void {
    if (this.#frame || !this.#off.length) return;
    this.#frame = requestAnimationFrame(() => { this.#frame = 0; this.draw(); });
  }

  draw(): void {
    const layer = this.#layer;
    if (!layer.isConnected) { if (this.#off.length) this.#host.append(layer); else return; }
    const base = layer.getBoundingClientRect();
    const keep = new Set<string>();
    for (const p of this.#people) {
      const part = partOf(p)!;
      let c = typeof part.cell === "string" ? this.#host.cellEl(part.block!, part.cell) : this.#host.contentEl(part.block!);
      let lonely = false;
      if (!c && !this.#host.contentEl(part.block!)) {
        // Their block is unknown here. Both editors empty: each shows a
        // placeholder block of its own (ids differ), so theirs is our lonely one.
        const mine = this.#host.lonelyId();
        if (mine && (part.empty || !part.cell)) { c = this.#host.contentEl(mine); lonely = true; }
      }
      if (!c) continue; // their block isn't here (yet)
      const len = (c.textContent || "").length;
      const cl = (x: unknown) => (lonely ? 0 : Math.max(0, Math.min(Number(x) || 0, len)));
      const focus = cl(part.focus), anchor = cl(part.anchor ?? part.focus);
      const pid = String(p.id);
      let o = this.#carets.get(pid);
      if (!o) {
        const el = document.createElement("div"), sels = document.createElement("div"), bar = document.createElement("i");
        el.className = "cdoc-text-who";
        sels.className = "cdoc-text-who-sels";
        bar.className = "cdoc-text-who-bar";
        el.append(sels, bar);
        o = { el, sels, bar, label: null, key: "" };
        this.#carets.set(pid, o);
        layer.append(el);
      }
      if (p.color) o.el.style.setProperty("--cdoc-who", p.color); else o.el.style.removeProperty("--cdoc-who");
      o.el.dataset.person = pid;
      const boxes: HTMLElement[] = [];
      if (anchor !== focus) {
        for (const r of rangeOf(c, Math.min(anchor, focus), Math.max(anchor, focus)).getClientRects()) {
          if (!r.width) continue;
          const m = document.createElement("i");
          m.className = "cdoc-text-who-sel";
          Object.assign(m.style, { left: r.left - base.left + "px", top: r.top - base.top + "px", width: r.width + "px", height: r.height + "px" });
          boxes.push(m);
        }
      }
      o.sels.replaceChildren(...boxes);
      const box = caretBox(c, focus);
      // A cell scrolled out of its table's sideways scroller: no caret floating outside it.
      const wrap = c.closest(".cdoc-text-table-wrap");
      const wb = wrap?.getBoundingClientRect();
      o.el.hidden = !!wb && (box.left < wb.left - 1 || box.left > wb.right + 1);
      Object.assign(o.bar.style, { left: box.left - base.left + "px", top: box.top - base.top + "px", height: box.height + "px" });
      // The name: made again (so it shows, then fades) only when they moved.
      const key = JSON.stringify([p.name, part]);
      if (key !== o.key) {
        o.key = key;
        o.label?.remove();
        o.label = Object.assign(document.createElement("span"), { className: "cdoc-text-who-name", textContent: p.name || "Someone" });
        o.bar.append(o.label);
      }
      keep.add(pid);
      if (this.#following === pid && key !== this.#followScrolled) {
        this.#followScrolled = key;
        const r = o.bar.getBoundingClientRect();
        if (r.top < 60 || r.bottom > innerHeight - 40) {
          const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
          o.bar.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
        }
      }
    }
    for (const [id, o] of this.#carets) if (!keep.has(id)) { o.el.remove(); this.#carets.delete(id); }
  }
}
