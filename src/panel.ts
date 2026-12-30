// sidePanel: one panel beside the page for what's being set (a block, a
// slide, the page, the site), saved as it changes: no Cancel, no Done; ✕ or
// Esc only closes it. Wide windows (≥ 1100px) make room for it beside the
// page; narrower ones lay it over the page's right side; phones (≤ 760px)
// get a bottom sheet (half height, full while a field has the focus, above
// the on-screen keyboard, dragged down by its head to close). One at a time:
// opening another replaces the first.
//
//   import { sidePanel } from "/ui/1.6.0/cdoc.js";
//   const p = sidePanel({
//     title: "Slide 3",
//     fields: [{ key: "title", label: "Title", value: s.title }, { key: "hidden", label: "Hidden", type: "switch" }],
//     onChange(values, key) { save(values); },      // typing: 500 ms after the last key; else at once
//     footer: [{ label: "Delete slide", danger: true, onClick: del }],
//   });
//   p.update({ title: "New" })    values from elsewhere (a field being edited keeps its own)
//   p.close()   p.el   p.body   p.values()
//   closeSidePanel()   currentSidePanel()
//
// Content of your own: `body` (an element, below the fields). Under a bar of
// your own: --cdoc-panel-top on :root (its height). <html> has
// .cdoc-panel-open while it's open.

import { icon } from "./icons";
import { control, make, type Control, type DialogField } from "./fields";

export interface SidePanelButton { label: string; danger?: boolean; primary?: boolean; onClick?: () => void }
export interface SidePanelOptions {
  title: string;
  /** HTML-free text above the fields. */
  text?: string;
  fields?: DialogField[];
  /** Content of your own, below the fields. */
  body?: HTMLElement;
  /** All the fields' values and the key that changed; typing waits 500 ms after the last key. */
  onChange?: (values: Record<string, unknown>, key: string) => void;
  onClose?: () => void;
  footer?: SidePanelButton[];
  /** The ✕ button's label ("Close"). */
  closeLabel?: string;
  /** More classes on the panel (e.g. a root class that keeps the page's own styles out). */
  className?: string;
}
export interface SidePanel {
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  values(): Record<string, unknown>;
  update(values: Record<string, unknown>, opts?: { title?: string }): void;
  close(): void;
}

let root: HTMLElement | null = null;
let cur: (SidePanel & { replace(): void }) | null = null;
const phone = () => matchMedia("(max-width: 760px)").matches;
const typed = (f: DialogField) => !["checkbox", "switch", "select", "date"].includes(f.type || "text");

function shell(): HTMLElement {
  if (root?.isConnected) return root;
  root = make("aside", { class: "cdoc-panel", tabindex: "-1", "aria-labelledby": "cdoc-panel-title" });
  root.hidden = true;
  document.body.append(root);
  const el = root;
  // Phones: dragged down by its head, it closes.
  el.addEventListener("pointerdown", (e) => {
    const t = e.target as Element;
    if (!phone() || !t.closest?.(".cdoc-panel-head") || t.closest("button")) return;
    const y0 = e.clientY;
    let dy = 0;
    const move = (ev: PointerEvent) => { dy = Math.max(0, ev.clientY - y0); el.style.transform = dy ? `translateY(${dy}px)` : ""; };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      el.style.transform = "";
      if (dy > 80) cur?.close();
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  });
  el.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if ((e.target as Element).closest?.("cdoc-combobox.cdoc-cb-open, cdoc-date-range.cdoc-dr-open")) return;
    e.preventDefault();
    cur?.close();
  });
  return el;
}

export function sidePanel(o: SidePanelOptions): SidePanel {
  cur?.replace();
  const el = shell();
  el.className = `cdoc-panel${o.className ? ` ${o.className}` : ""}`;
  const back = document.activeElement as HTMLElement | null;
  const ctls = new Map<string, Control>();
  const values = () => Object.fromEntries([...ctls].map(([k, c]) => [k, c.get()]));

  // Typing is saved 500 ms after the last key, anything else at once, and
  // whatever still waits when the key changes or the panel closes.
  let timer = 0, waiting: string | null = null;
  const fire = (key: string) => { clearTimeout(timer); waiting = null; o.onChange?.(values(), key); };
  const flush = () => { if (waiting) fire(waiting); };
  const changed = (key: string, typing: boolean) => {
    if (waiting && waiting !== key) flush();
    if (typing) { waiting = key; clearTimeout(timer); timer = window.setTimeout(() => fire(key), 500); } else fire(key);
  };

  const title = make("h2", { id: "cdoc-panel-title" }, o.title);
  const closeBtn = make("button", { type: "button", class: "cdoc-btn icon", "aria-label": o.closeLabel || "Close", title: `${o.closeLabel || "Close"} (Esc)` });
  closeBtn.append(icon("x"));
  const head = make("header", { class: "cdoc-panel-head" });
  head.append(title, closeBtn);
  const body = make("div", { class: "cdoc-panel-body" });
  if (o.text) body.append(make("p", { class: "cdoc-muted" }, o.text));
  for (const f of o.fields || []) {
    const c = control(f);
    ctls.set(f.key, c);
    const typing = typed(f);
    c.input.addEventListener(typing ? "input" : "change", () => changed(f.key, typing));
    if (typing) c.input.addEventListener("blur", () => { if (waiting === f.key) flush(); });
    body.append(c.el);
  }
  if (o.body) body.append(o.body);
  el.replaceChildren(head, body);
  if (o.footer?.length) {
    const foot = make("footer", { class: "cdoc-panel-foot" });
    for (const b of o.footer) {
      const btn = make("button", { type: "button", class: `cdoc-btn sm${b.danger ? " danger" : ""}${b.primary ? " primary" : ""}` }, b.label);
      btn.addEventListener("click", () => b.onClick?.());
      foot.append(btn);
    }
    el.append(foot);
  }
  el.hidden = false;
  document.documentElement.classList.add("cdoc-panel-open");
  requestAnimationFrame(() => el.classList.add("open"));
  el.focus({ preventScroll: true });

  let closed = false;
  const end = (replaced: boolean) => {
    if (closed) return;
    closed = true;
    flush();
    if (cur === api) cur = null;
    if (!replaced) {
      el.classList.remove("open");
      document.documentElement.classList.remove("cdoc-panel-open");
      setTimeout(() => { if (!cur) { el.hidden = true; el.replaceChildren(); } }, 200);
      if (back?.isConnected && el.contains(document.activeElement)) back.focus({ preventScroll: true });
    }
    o.onClose?.();
  };
  closeBtn.addEventListener("click", () => end(false));
  const api = {
    el,
    body,
    values,
    update(v: Record<string, unknown>, { title: t }: { title?: string } = {}) {
      if (closed) return;
      if (t != null) title.textContent = t;
      for (const [k, val] of Object.entries(v || {})) {
        const c = ctls.get(k);
        if (!c || waiting === k || c.input === document.activeElement) continue;
        c.set(val);
      }
    },
    close: () => end(false),
    replace: () => end(true),
  };
  cur = api;
  return api;
}

/** Closes the open panel, if any. */
export const closeSidePanel = (): void => cur?.close();
/** The open panel, or null. */
export const currentSidePanel = (): SidePanel | null => cur;
