// selectionBar: a bar of the page's own (formatting, Comment …) by selected
// text, placed steadily. <cdoc-text>'s bubble uses it; pages can too:
//   import { selectionBar } from "/ui/1.3.0/cdoc.js";
//   const bar = selectionBar(el, { show: (range) => inMyEditor(range) });
// Shown once the selection is made (not while the mouse is still dragging
// it), above the selection's first line (below its last when there's no room
// in the visible part of the frame, lm.ui.viewport), on the side it took for
// as long as it's shown; it follows the text when the page scrolls and is
// hidden while the text is out of sight. show(range) runs before every
// placement: update the buttons there; false hides the bar.
// bar.update() after changing the selection from code, bar.hide() (until the
// selection changes), bar.destroy().

export interface SelectionBarOptions {
  /** Runs before every placement; false hides the bar. */
  show?: (range: Range) => boolean | void;
  /** Space between the text and the bar, px (8). */
  gap?: number;
}
export interface SelectionBar { update(): void; hide(): void; destroy(): void }

type Box = { top: number; bottom: number; left: number; right: number };
type Lm = { ui?: { viewport?: { top: number; bottom: number }; onViewport?: (cb: () => void) => (() => void) | void } };
const lm = (): Lm | undefined => (globalThis as { lm?: Lm }).lm;

// The selection's first and last line on screen, from its client rects
// without the empty ones (a range ending at the start of the next line has
// one there, which stretches a bounding box over the whole width).
function lines(range: Range): { first: Box; last: Box } | null {
  const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
  if (!rects.length) {
    const b = range.getBoundingClientRect();
    if (!b.width && !b.height) return null;
    rects.push(b);
  }
  rects.sort((a, b) => a.top - b.top || a.left - b.left);
  const line = (pick: DOMRect): Box => {
    const on = rects.filter((r) => r.top < pick.bottom - 2 && r.bottom > pick.top + 2);
    return {
      top: Math.min(...on.map((r) => r.top)), bottom: Math.max(...on.map((r) => r.bottom)),
      left: Math.min(...on.map((r) => r.left)), right: Math.max(...on.map((r) => r.right)),
    };
  };
  return { first: line(rects[0]), last: line(rects[rects.length - 1]) };
}

export function selectionBar(el: HTMLElement, opts: SelectionBarOptions = {}): SelectionBar {
  const gap = opts.gap ?? 8;
  let side: "above" | "below" | null = null;
  let key: unknown[] = [];
  let dismissed: unknown[] | null = null;
  let down = false;
  let frame = 0;
  const same = (a: unknown[], b: unknown[] | null) => !!b && a.length === b.length && a.every((x, i) => x === b[i]);
  Object.assign(el.style, { position: "fixed", margin: "0" });
  el.hidden = true;

  const hide = () => { el.hidden = true; side = null; };
  function place(): void {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !document.hasFocus()) { dismissed = null; return hide(); }
    if (down) return hide(); // still being selected: shown when the button is up
    const range = sel.getRangeAt(0);
    key = [range.startContainer, range.startOffset, range.endContainer, range.endOffset];
    if (same(key, dismissed) || !range.toString().trim()) return hide();
    let ok: boolean | void = true;
    try { if (opts.show) ok = opts.show(range); } catch (e) { console.error(e); ok = false; }
    if (ok === false) return hide();
    const l = lines(range);
    if (!l) return hide();
    const v = lm()?.ui?.viewport || { top: 0, bottom: 0 };
    const top = v.top + 4, bottom = innerHeight - v.bottom - 4;
    if (l.last.bottom < top || l.first.top > bottom) { el.hidden = true; return; } // scrolled away
    el.hidden = false;
    const w = el.offsetWidth, h = el.offsetHeight;
    const roomAbove = l.first.top - gap - h >= top;
    const roomBelow = l.last.bottom + gap + h <= bottom;
    if (!side || (side === "above" && !roomAbove && roomBelow) || (side === "below" && !roomBelow && roomAbove)) {
      side = roomAbove || !roomBelow ? "above" : "below";
    }
    const a = side === "above" ? l.first : l.last;
    const y = Math.max(top, Math.min(bottom - h, side === "above" ? a.top - gap - h : a.bottom + gap));
    const x = Math.max(8, Math.min(innerWidth - w - 8, (a.left + a.right) / 2 - w / 2));
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
  }
  const soon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; place(); }); };
  const onDown = (e: Event) => { const p = e as PointerEvent; if (p.isPrimary && p.button === 0 && !el.contains(p.target as Node)) down = true; };
  const onUp = () => { if (down) { down = false; soon(); } };
  const keep = (e: Event) => e.preventDefault(); // the text keeps the selection (and the focus)
  const on: [EventTarget, string, (e: Event) => void, AddEventListenerOptions | boolean | undefined][] = [
    [window, "pointerdown", onDown, true], [window, "pointerup", onUp, true], [window, "pointercancel", onUp, true],
    [window, "dragend", onUp, true], [document, "selectionchange", soon, undefined], [window, "scroll", soon, { capture: true, passive: true }],
    [window, "resize", soon, undefined], [window, "focus", soon, undefined], [window, "blur", soon, undefined], [el, "mousedown", keep, undefined],
  ];
  for (const [t, ev, f, o] of on) t.addEventListener(ev, f, o);
  const offViewport = lm()?.ui?.onViewport?.(soon);
  soon();
  return {
    update: place,
    hide() { dismissed = key; hide(); },
    destroy() { for (const [t, ev, f, o] of on) t.removeEventListener(ev, f, o); if (typeof offViewport === "function") offViewport(); hide(); },
  };
}
