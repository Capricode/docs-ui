// sortable: a list reordered by its handles, dragged (mouse, touch, pen:
// pointer events, so phones too) or with Alt+↑ / Alt+↓ on a focused handle
// (the keyboard's way, so no ↑↓ buttons are needed).
//
//   import { sortable, moved, keepFocus } from "/ui/1.6.0/cdoc.js";
//   const s = sortable(list, { item: "li[data-id]", handle: ".cdoc-handle",
//     onMove(from, to) { save(moved(items, from, to)); } });
//   // s.active: true while something is dragged (don't redraw then); s.destroy()
//
// A handle: <button type="button" class="cdoc-handle" data-id="…"
// aria-label="Move …"><svg class="cdoc-i" data-icon="grip"></svg></button>.
// While dragging, the item moves in the DOM (.cdoc-dragging, the list
// .cdoc-sorting) and the window scrolls along near its edges; on release
// onMove(from, to) gets the indexes among the items (to: its new place) and
// the page saves and redraws. Redraw with keepFocus so a keyboard user's
// focus stays on the handle they moved.

export interface SortableOptions {
  /** Selector of the items, inside the list. */
  item: string;
  /** Selector of the handles, inside an item (".cdoc-handle"). */
  handle?: string;
  /** Called once on release (or per Alt+arrow) when the item's place changed. */
  onMove: (from: number, to: number) => void;
  /** Items in rows that wrap (a grid of thumbnails): placed by x and y in reading order, and
   *  Alt+←/→ move too. Otherwise a column, placed by y. */
  grid?: boolean;
  /** Said to screen readers after a keyboard move (`Moved to place ${n} of ${count}.`). */
  announce?: (place: number, count: number) => string;
}
export interface Sortable { readonly active: boolean; destroy(): void }

let live: HTMLElement | null = null;
function say(text: string): void {
  if (!live || !live.isConnected) {
    live = document.createElement("div");
    live.setAttribute("aria-live", "polite");
    live.className = "cdoc-sr-only";
    document.body.append(live);
  }
  live.textContent = "";
  setTimeout(() => { if (live) live.textContent = text; }, 30);
}

/** The nearest box around el that scrolls vertically, or null for the window. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let e: HTMLElement | null = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    const oy = getComputedStyle(e).overflowY;
    if ((oy === "auto" || oy === "scroll") && e.scrollHeight > e.clientHeight) return e;
  }
  return null;
}

export function sortable(list: HTMLElement, o: SortableOptions): Sortable {
  const handle = o.handle || ".cdoc-handle";
  let active = false;
  const rows = () => [...list.querySelectorAll<HTMLElement>(o.item)];

  const down = (e: PointerEvent) => {
    const h = (e.target as Element).closest?.(handle);
    if (!h || !list.contains(h) || (e.pointerType === "mouse" && e.button !== 0)) return;
    const row = h.closest<HTMLElement>(o.item);
    if (!row) return;
    e.preventDefault();
    const from = rows().indexOf(row);
    let to = from;
    let y = e.clientY, x = e.clientX, far = false;
    active = true;
    row.classList.add("cdoc-dragging");
    list.classList.add("cdoc-sorting");
    let raf = 0;
    const place = () => {
      const others = rows().filter((r) => r !== row);
      let i = others.findIndex((r) => {
        const b = r.getBoundingClientRect();
        return o.grid ? y < b.top || (y < b.bottom && x < b.left + b.width / 2) : y < b.top + b.height / 2;
      });
      if (i < 0) i = others.length;
      if (i === to) return;
      if (others[i]) others[i].before(row);
      else others[others.length - 1]?.after(row);
      to = i;
    };
    // Near the top or bottom of what scrolls (the list's nearest scrolling
    // box, else the window): scroll along.
    const box = scroller(list);
    const scroll = () => {
      const edge = 48;
      const top = box ? box.getBoundingClientRect().top : 0, bottom = box ? box.getBoundingClientRect().bottom : innerHeight;
      const dy = y < top + edge ? -12 : y > bottom - edge ? 12 : 0;
      if (dy) { if (box) box.scrollTop += dy; else scrollBy(0, dy); place(); raf = requestAnimationFrame(scroll); } else raf = 0;
    };
    // On the window, not the handle: moving the row in the DOM loses a pointer capture.
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY; x = ev.clientX;
      if (Math.abs(x - e.clientX) + Math.abs(y - e.clientY) > 4) far = true;
      place();
      if (!raf) raf = requestAnimationFrame(scroll);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      cancelAnimationFrame(raf);
      row.classList.remove("cdoc-dragging");
      list.classList.remove("cdoc-sorting");
      active = false;
      // A drag isn't a click: the click that follows it doesn't reach the item.
      if (far) {
        const eat = (ce: MouseEvent) => { ce.stopPropagation(); ce.preventDefault(); };
        addEventListener("click", eat, { capture: true, once: true });
        setTimeout(() => removeEventListener("click", eat, { capture: true }), 0);
      }
      if (to !== from) o.onMove(from, to);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  };

  const key = (e: KeyboardEvent) => {
    const h = (e.target as Element).closest?.<HTMLElement>(handle);
    const back = e.key === "ArrowUp" || (o.grid && e.key === "ArrowLeft");
    const fwd = e.key === "ArrowDown" || (o.grid && e.key === "ArrowRight");
    if (!h || !list.contains(h) || !e.altKey || !(back || fwd)) return;
    e.preventDefault();
    const all = rows();
    const from = all.indexOf(h.closest<HTMLElement>(o.item)!);
    const to = from + (back ? -1 : 1);
    if (from < 0 || to < 0 || to >= all.length) return;
    // Moved here at once (the focus stays on the handle), then saved.
    if (to < from) all[to].before(all[from]);
    else all[to].after(all[from]);
    h.focus();
    say((o.announce || ((n, c) => `Moved to place ${n} of ${c}.`))(to + 1, all.length));
    o.onMove(from, to);
  };

  list.addEventListener("pointerdown", down);
  list.addEventListener("keydown", key);
  return {
    get active() { return active; },
    destroy() { list.removeEventListener("pointerdown", down); list.removeEventListener("keydown", key); },
  };
}

/** A copy of the list with one element moved (onMove's from, to). */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
}

/** Runs draw() and puts the focus back on the handle that had it (found again by its data-id). */
export function keepFocus(list: HTMLElement, handle: string, draw: () => void): void {
  const a = document.activeElement as HTMLElement | null;
  const id = a?.closest?.(handle) && list.contains(a) ? a.dataset.id : null;
  draw();
  if (id) list.querySelector<HTMLElement>(`${handle}[data-id="${CSS.escape(id)}"]`)?.focus();
}
