// The fields of formDialog and sidePanel: a label above a native control
// (cdoc-field), checkboxes and switches as rows; ids of their own.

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

export type Control = { key: string; el: HTMLElement; input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement; field: DialogField; get(): unknown; set(v: unknown): void };

let seq = 0;
export const nextId = (): string => `cdoc-f-${++seq}`;
export const make = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
};

export function control(f: DialogField): Control {
  const id = nextId();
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
    return { key: f.key, el, input, field: f, get: () => input.checked, set: (v) => { input.checked = !!v; } };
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
  return { key: f.key, el, input, field: f, get, set: (v) => { input.value = v == null ? "" : String(v); } };
}

