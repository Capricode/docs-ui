// formDialog and confirmDialog: cdoc's dialog (.cdoc-dialog: 440px, a bottom
// sheet on phones) made in code, for what needs a decision: making something
// new, confirming what can't be undone. Instead of prompt() and confirm(),
// which sandboxed doc pages may not have and which look like the browser's.
//
//   import { formDialog, confirmDialog } from "/ui/1.5.0/cdoc.js";
//   const v = await formDialog({ title: "New page", ok: "Create",
//     fields: [{ key: "title", label: "Title", required: true }, { key: "nav", label: "In the menu", type: "switch", value: true }] });
//   if (v) create(v.title, v.nav);                    // null: cancelled
//   if (await confirmDialog({ title: "Delete “Home”?", ok: "Delete", danger: true })) …
//
// Modal (the page behind is inert, the focus stays inside); Esc, ✕ and
// Cancel cancel; Enter in a line of text is OK. Required fields must be
// filled before OK. On phones the first field gets the focus once the sheet
// has slid in, without scrolling: focused during the slide, iOS scrolls for
// it and opens the keyboard over the sheet. The sheet sits above the
// keyboard (--lm-keyboard, set by the page runtime).

import { icon } from "./icons";

export type DialogFieldType = "text" | "textarea" | "number" | "email" | "url" | "date" | "select" | "checkbox" | "switch";

export interface DialogField {
  /** The key of the value in the result. */
  key: string;
  label?: string;
  /** "text" by default. */
  type?: DialogFieldType;
  /** Starting value (a boolean for checkbox and switch). */
  value?: string | number | boolean | null;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  /** For "select": [value, label] pairs or { value, label }. */
  options?: ([string, string] | { value: string; label: string })[];
}

export interface FormDialogOptions {
  title: string;
  /** A paragraph above the fields. */
  text?: string;
  fields?: DialogField[];
  /** Content of your own below the fields (with values and validate to take part). */
  body?: HTMLElement;
  /** Values of the body, merged into the result. */
  values?: () => Record<string, unknown>;
  /** Checks the body before OK: false or a message keeps the dialog open (then focus what's wrong). */
  validate?: () => boolean | string | void;
  ok?: string;
  cancel?: string;
  /** The OK button in red (crimson). */
  danger?: boolean;
  /** 620px instead of 440px on wide screens. */
  wide?: boolean;
  /** More classes on the <dialog> (e.g. a root class that keeps the page's own styles out). */
  className?: string;
  /** What gets the focus: an element, "ok", "cancel" or "first" (the first field; default, else OK). */
  focus?: HTMLElement | "ok" | "cancel" | "first";
  /** The ✕ button's label ("Close"). */
  closeLabel?: string;
  /** The message under an empty required field (`${label} is required.`). */
  missing?: (label: string) => string;
}

export interface ConfirmDialogOptions {
  title: string;
  text?: string;
  ok?: string;
  cancel?: string;
  /** A destructive action: the OK button red, and the focus starts on Cancel so Enter doesn't do it. */
  danger?: boolean;
  closeLabel?: string;
  className?: string;
}

type Control = { key: string; el: HTMLElement; input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement; field: DialogField; get(): unknown };

let seq = 0;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
};

function control(f: DialogField): Control {
  const id = `cdoc-dlg-${++seq}`;
  const type = f.type || "text";
  if (type === "checkbox" || type === "switch") {
    const input = make("input", { type: "checkbox", id, name: f.key });
    input.checked = !!f.value;
    let el: HTMLElement;
    if (type === "switch") {
      input.setAttribute("role", "switch");
      input.className = "cdoc-switch";
      el = make("label", { class: "cdoc-switch-row", for: id });
      const words = make("span");
      words.append(make("span", {}, f.label || ""));
      if (f.hint) words.append(make("small", { class: "cdoc-hint" }, f.hint));
      el.append(words, input);
    } else {
      el = make("label", { class: "cdoc-check" });
      const words = make("span", {}, f.label || "");
      if (f.hint) words.append(make("span", { class: "cdoc-hint" }, f.hint));
      el.append(input, words);
    }
    return { key: f.key, el, input, field: f, get: () => input.checked };
  }
  const el = make("div", { class: "cdoc-field" });
  const label = make("label", { for: id }, f.label || "");
  if (f.required) label.append(make("span", { "aria-hidden": "true" }, " *"));
  let input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  if (type === "textarea") input = make("textarea", { id, name: f.key, rows: "3" });
  else if (type === "select") {
    input = make("select", { id, name: f.key });
    for (const o of f.options || []) {
      const [value, text] = Array.isArray(o) ? o : [o.value, o.label];
      input.append(make("option", { value }, text));
    }
  } else input = make("input", { id, name: f.key, type, ...(type === "text" ? { enterkeyhint: "done" } : {}) });
  if (f.placeholder && !(input instanceof HTMLSelectElement)) input.placeholder = f.placeholder;
  if (f.value != null) input.value = String(f.value);
  if (f.required) input.setAttribute("aria-required", "true");
  const err = make("span", { class: "cdoc-error", id: `${id}-err`, "aria-live": "polite" });
  input.setAttribute("aria-describedby", `${id}-err`);
  el.append(label, input);
  if (f.hint) {
    const hint = make("span", { class: "cdoc-hint", id: `${id}-hint` }, f.hint);
    input.setAttribute("aria-describedby", `${id}-hint ${id}-err`);
    el.append(hint);
  }
  el.append(err);
  const get = () => (type === "number" ? (input.value === "" ? null : Number(input.value)) : input.value);
  return { key: f.key, el, input, field: f, get };
}

const phone = () => matchMedia("(max-width: 760px)").matches;

function run(o: FormDialogOptions & { confirm?: boolean }): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const titleId = `cdoc-dlg-${++seq}-title`;
    const d = make("dialog", { class: `cdoc-dialog${o.wide ? " wide" : ""}${o.className ? ` ${o.className}` : ""}`, "aria-labelledby": titleId });
    const form = make("form", { method: "dialog", novalidate: "" });
    const okBtn = make("button", { type: "submit", value: "ok", class: `cdoc-btn primary${o.danger ? " danger" : ""}` }, o.ok || "OK");
    const cancelBtn = make("button", { type: "button", class: "cdoc-btn" }, o.cancel || "Cancel");
    const closeBtn = make("button", { type: "button", class: "cdoc-btn icon", "aria-label": o.closeLabel || "Close", title: o.closeLabel || "Close" });
    closeBtn.append(icon("x"));
    cancelBtn.addEventListener("click", () => d.close(""));
    closeBtn.addEventListener("click", () => d.close(""));
    const header = make("header");
    header.append(make("h2", { id: titleId }, o.title), closeBtn);
    const body = make("div", { class: "cdoc-dialog-body" });
    if (o.text) body.append(make("p", { class: "cdoc-muted" }, o.text));
    const ctls = (o.fields || []).map(control);
    if (ctls.length) {
      const grid = make("div", { class: "cdoc-form" });
      grid.append(...ctls.map((c) => c.el));
      body.append(grid);
    }
    if (o.body) body.append(o.body);
    const footer = make("footer");
    footer.append(cancelBtn, okBtn);
    form.append(header, body, footer);
    d.append(form);
    document.body.append(d);

    const missing = o.missing || ((label: string) => `${label || "This"} is required.`);
    const check = (): boolean => {
      let first: HTMLElement | null = null;
      for (const c of ctls) {
        const v = c.get();
        const bad = !!c.field.required && (v == null || v === false || (typeof v === "string" && !v.trim()));
        const err = c.el.querySelector(".cdoc-error");
        if (err) err.textContent = bad ? missing(c.field.label || "") : "";
        c.input.setAttribute("aria-invalid", String(bad));
        if (bad && !first) first = c.input;
      }
      if (first) { first.focus(); return false; }
      const r = o.validate?.();
      return !(r === false || typeof r === "string");
    };
    // Typing into a field that was missing clears its message.
    form.addEventListener("input", (e) => {
      const c = ctls.find((x) => x.input === e.target);
      if (c?.input.getAttribute("aria-invalid") === "true") {
        c.input.setAttribute("aria-invalid", "false");
        const err = c.el.querySelector(".cdoc-error");
        if (err) err.textContent = "";
      }
    });

    let result: Record<string, unknown> | null = null;
    form.addEventListener("submit", (e) => {
      if (!check()) { e.preventDefault(); return; }
      result = { ...Object.fromEntries(ctls.map((c) => [c.key, c.get()])), ...(o.values?.() || {}) };
    });
    d.addEventListener("close", () => {
      resolve(d.returnValue === "ok" ? result : null);
      setTimeout(() => d.remove(), 250);
    });
    d.returnValue = "";
    d.showModal();

    const target: HTMLElement =
      o.focus instanceof HTMLElement ? o.focus
      : o.focus === "cancel" ? cancelBtn
      : o.focus === "ok" ? okBtn
      : ctls[0]?.input || okBtn;
    const put = () => { if (d.open) target.focus({ preventScroll: true }); };
    // Until then the dialog itself holds the focus (inside, so the page behind gets no keys).
    if (phone()) { d.tabIndex = -1; d.focus({ preventScroll: true }); setTimeout(put, 280); } else put();
  });
}

/** A dialog with fields; resolves to their values by key, or null when cancelled. */
export function formDialog(o: FormDialogOptions): Promise<Record<string, unknown> | null> {
  return run(o);
}

/** A yes/no question; resolves to true for OK. */
export async function confirmDialog(o: ConfirmDialogOptions): Promise<boolean> {
  const r = await run({ title: o.title, text: o.text, ok: o.ok, cancel: o.cancel, danger: o.danger, closeLabel: o.closeLabel, className: o.className, focus: o.danger ? "cancel" : "ok" });
  return r !== null;
}
