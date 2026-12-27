// <cdoc-combobox>: pick one or several from a list with search.
//
// Three ways to give the options (one per combobox):
//   1. fixed:  cb.options = [...]            (filtered here)
//   2. live:   set cb.options again on every change (the open list keeps the
//              typed text, the highlight and the scroll position)
//   3. loaded: cb.search = async (query, { signal, offset }) => options | { options, more }
// Selected values without their option: cb.selected = [{ value, label }] or
// cb.resolve = async (values) => options. A value nobody knows stays visible,
// marked as missing; the component never drops a value on its own.
//
// Light DOM: everything inside is styled by cdoc.css (cdoc-combobox …).
import { upgradeProperties } from "./upgrade";
import { checkAttributes, typeOf, warn } from "./debug";

export interface ComboboxOption {
  value: string;
  label: string;
  /** Shown next to the label, muted (e.g. a role, or "busy on Hockey Cup final"). */
  hint?: string;
  /** Options with the same group are shown under its heading. */
  group?: string;
  disabled?: boolean;
  /** Draws attention to the option (its hint in the warning colour). */
  marked?: boolean;
  /** More words the filter matches (fixed and live lists). */
  keywords?: string;
  /** In events and `selectedOptions`: a selected value whose option is not known. */
  missing?: boolean;
}
export type ComboboxSearchResult = ComboboxOption[] | { options: ComboboxOption[]; more?: boolean };
export type ComboboxSearch = (query: string, ctx: { signal: AbortSignal; offset: number }) => Promise<ComboboxSearchResult> | ComboboxSearchResult;
export type ComboboxResolve = (values: string[]) => Promise<ComboboxOption[]> | ComboboxOption[];

export interface ComboboxChangeDetail { value: string | string[]; options: ComboboxOption[] }
export interface ComboboxCreateDetail { text: string }
export interface ComboboxSearchDetail { query: string }

// Public properties, in the order to apply ones set before the upgrade.
const PROPS = ["multiple", "creatable", "disabled", "required", "name", "placeholder", "debounce", "minChars", "options", "search", "selected", "resolve", "value"] as const;
const ATTRS = ["multiple", "creatable", "placeholder", "name", "required", "disabled", "debounce", "min-chars", "value", "label"] as const;
const LOADING_DELAY = 300;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
const supportsPopover = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

type Item = { kind: "option"; opt: ComboboxOption; key: string } | { kind: "create"; text: string; key: string };

let uid = 0;
const bound = new WeakSet<HTMLLabelElement>();
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function normalize(o: unknown, where: string): ComboboxOption | null {
  if (o == null || typeof o !== "object") {
    if (typeof o === "string" || typeof o === "number") return { value: String(o), label: String(o) };
    warn(`cdoc-combobox:${where}:item`, `cdoc-combobox: ${where} items must be objects like { value, label } (got ${typeOf(o)}).`, true);
    return null;
  }
  const r = o as Record<string, unknown>;
  if (r.value == null) {
    warn(`cdoc-combobox:${where}:novalue`, `cdoc-combobox: an item in ${where} has no "value".`, true);
    return null;
  }
  if (typeof r.value !== "string") warn(`cdoc-combobox:${where}:valuetype`, `cdoc-combobox: option values are strings; ${typeOf(r.value)} values are turned into strings.`, true);
  const out: ComboboxOption = { ...(r as object), value: String(r.value), label: r.label == null ? String(r.value) : String(r.label) } as ComboboxOption;
  delete out.missing;
  return out;
}

export class CdocCombobox extends HTMLElement {
  static formAssociated = true;
  static observedAttributes = [...ATTRS];

  #internals: ElementInternals;
  #id = `cdoc-cb-${++uid}`;
  #built = false;
  #box!: HTMLDivElement;
  #input!: HTMLInputElement;
  #toggle!: HTMLButtonElement;
  #list!: HTMLDivElement;
  #live!: HTMLDivElement;
  #summary!: HTMLSpanElement;

  #value: string[] = [];
  #default: string[] = [];
  #options: ComboboxOption[] | null = null;
  #optMap = new Map<string, ComboboxOption>();
  #selMap = new Map<string, ComboboxOption>();
  #resMap = new Map<string, ComboboxOption>();
  #seen = new Map<string, ComboboxOption>();
  #asked = new Set<string>();
  #search: ComboboxSearch | null = null;
  #resolve: ComboboxResolve | null = null;

  #open = false;
  #query = "";
  #editing = false;
  #items: Item[] = [];
  #active: string | null = null;
  #activeIndex = -1;

  // search state
  #results: ComboboxOption[] = [];
  #resultsQuery: string | null = null;
  #more = false;
  #loading = false;
  #pending = false;
  #error: unknown = null;
  #controller: AbortController | null = null;
  #seq = 0;
  #debounceTimer = 0;
  #loadingTimer = 0;
  #announceTimer = 0;
  #searchEventTimer = 0;
  #lastSearchEvent: string | null = null;

  constructor() {
    super();
    this.#internals = this.attachInternals();
  }

  // ------------------------------------------------------------ properties
  get options(): ComboboxOption[] { return this.#options ? this.#options.map((o) => ({ ...o })) : []; }
  set options(list: ComboboxOption[] | null | undefined) {
    if (list != null && !Array.isArray(list)) {
      warn("cdoc-combobox:options:type", `cdoc-combobox: options must be an array of { value, label } (got ${typeOf(list)}).`, true);
      return;
    }
    if (list && this.#search) warn("cdoc-combobox:options+search", "cdoc-combobox: both options and search are set; search wins (use one per combobox).", true);
    this.#setOptions(list);
  }

  #setOptions(list: ComboboxOption[] | null | undefined): void {
    this.#options = list ? list.map((o) => normalize(o, "options")).filter((o): o is ComboboxOption => !!o) : null;
    this.#optMap = new Map((this.#options || []).map((o) => [o.value, o]));
    for (const o of this.#options || []) this.#seen.set(o.value, o);
    this.#update();
  }

  get value(): string | string[] { return this.multiple ? [...this.#value] : (this.#value[0] ?? ""); }
  set value(v: string | string[] | null | undefined) {
    this.#value = this.#coerce(v);
    this.#editing = false;
    this.#update();
  }

  /** The option objects of the selection (missing ones marked `missing: true`). */
  get selectedOptions(): ComboboxOption[] { return this.#value.map((v) => this.#optionFor(v)); }

  get selected(): ComboboxOption[] { return [...this.#selMap.values()]; }
  set selected(list: ComboboxOption[] | null | undefined) {
    if (list != null && !Array.isArray(list)) {
      warn("cdoc-combobox:selected:type", `cdoc-combobox: selected must be an array of { value, label } (got ${typeOf(list)}).`, true);
      return;
    }
    this.#selMap = new Map((list || []).map((o) => normalize(o, "selected")).filter((o): o is ComboboxOption => !!o).map((o) => [o.value, o]));
    this.#update();
  }

  get search(): ComboboxSearch | null { return this.#search; }
  set search(fn: ComboboxSearch | null | undefined) {
    if (fn != null && typeof fn !== "function") {
      warn("cdoc-combobox:search:type", `cdoc-combobox: search must be a function (query, { signal, offset }) => options (got ${typeOf(fn)}).`, true);
      return;
    }
    this.#search = fn || null;
    this.#results = [];
    this.#resultsQuery = null;
    this.#error = null;
    if (this.#open && this.#search) this.#runSearch(this.#query, 0);
    this.#update();
  }

  get resolve(): ComboboxResolve | null { return this.#resolve; }
  set resolve(fn: ComboboxResolve | null | undefined) {
    if (fn != null && typeof fn !== "function") {
      warn("cdoc-combobox:resolve:type", `cdoc-combobox: resolve must be a function (values) => options (got ${typeOf(fn)}).`, true);
      return;
    }
    this.#resolve = fn || null;
    this.#asked.clear();
    this.#update();
  }

  get multiple(): boolean { return this.hasAttribute("multiple"); }
  set multiple(v: boolean) { this.toggleAttribute("multiple", !!v); }
  get creatable(): boolean { return this.hasAttribute("creatable"); }
  set creatable(v: boolean) { this.toggleAttribute("creatable", !!v); }
  get disabled(): boolean { return this.hasAttribute("disabled"); }
  set disabled(v: boolean) { this.toggleAttribute("disabled", !!v); }
  get required(): boolean { return this.hasAttribute("required"); }
  set required(v: boolean) { this.toggleAttribute("required", !!v); }
  get name(): string { return this.getAttribute("name") || ""; }
  set name(v: string) { this.setAttribute("name", v); }
  get placeholder(): string { return this.getAttribute("placeholder") || ""; }
  set placeholder(v: string) { this.setAttribute("placeholder", v); }
  get debounce(): number { const n = Number(this.getAttribute("debounce")); return this.hasAttribute("debounce") && Number.isFinite(n) && n >= 0 ? n : 200; }
  set debounce(v: number) { this.setAttribute("debounce", String(v)); }
  get minChars(): number { const n = Number(this.getAttribute("min-chars")); return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0; }
  set minChars(v: number) { this.setAttribute("min-chars", String(v)); }

  get form(): HTMLFormElement | null { return this.#internals.form; }
  get validity(): ValidityState { return this.#internals.validity; }
  get validationMessage(): string { return this.#internals.validationMessage; }
  get willValidate(): boolean { return this.#internals.willValidate; }
  checkValidity(): boolean { return this.#internals.checkValidity(); }
  reportValidity(): boolean { return this.#internals.reportValidity(); }
  get type(): string { return this.multiple ? "select-multiple" : "select-one"; }
  get isOpen(): boolean { return this.#open; }

  override focus(options?: FocusOptions): void { this.#build(); this.#input.focus(options); }
  override blur(): void { this.#input?.blur(); }
  /** Removes every selected value (sends cdoc-change). */
  clear(): void { if (!this.#value.length) return; this.#value = []; this.#update(); this.#emitChange(); }
  /** Shows the list. */
  show(): void { if (!this.disabled) this.#openList(); }
  /** Hides the list. */
  hide(): void { this.#closeList(); }
  /** Loads the options of the current search again (after an error, or when the data changed). */
  reload(): void { if (this.#search) this.#runSearch(this.#query, 0); }

  // ------------------------------------------------------------ lifecycle
  connectedCallback(): void {
    upgradeProperties(this, PROPS);
    if (!this.#built && !this.#options && !this.#search) this.#readChildOptions();
    this.#build();
    checkAttributes(this, ATTRS);
    this.#syncLabels();
    this.#update();
  }

  disconnectedCallback(): void {
    this.#closeList();
    this.#controller?.abort();
    clearTimeout(this.#debounceTimer);
    clearTimeout(this.#loadingTimer);
  }

  attributeChangedCallback(name: string, old: string | null, val: string | null): void {
    if (old === val) return;
    if (name === "value") {
      this.#default = this.#parseAttr(val);
      this.#value = [...this.#default];
    } else if (name === "multiple") {
      this.#value = this.multiple ? this.#value : this.#value.slice(0, 1);
      if (this.#default.length > 1 && !this.multiple) this.#default = this.#default.slice(0, 1);
    } else if (name === "disabled" && val != null) this.#closeList();
    if (this.#built) this.#update();
  }

  formResetCallback(): void { this.#value = [...this.#default]; this.#editing = false; this.#update(); }
  formDisabledCallback(disabled: boolean): void { this.#formDisabled = disabled; if (disabled) this.#closeList(); this.#update(); }
  formStateRestoreCallback(state: unknown): void {
    if (state instanceof FormData) this.#value = state.getAll(this.name).map(String);
    else if (typeof state === "string") this.#value = [state];
    this.#update();
  }
  #formDisabled = false;

  // ------------------------------------------------------------ building
  #build(): void {
    if (this.#built) return;
    this.#built = true;
    const box = document.createElement("div");
    box.className = "cdoc-cb-box";
    const input = document.createElement("input");
    input.className = "cdoc-cb-input";
    input.type = "text";
    input.id = `${this.#id}-input`;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("autocapitalize", "off");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", `${this.#id}-list`);
    input.setAttribute("aria-describedby", `${this.#id}-summary`);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "cdoc-cb-toggle";
    toggle.tabIndex = -1;
    toggle.setAttribute("aria-hidden", "true");
    toggle.innerHTML = CHEVRON;
    box.append(input, toggle);
    const list = document.createElement("div");
    list.className = "cdoc-cb-list";
    list.id = `${this.#id}-list`;
    list.setAttribute("role", "listbox");
    list.hidden = true;
    if (supportsPopover) list.popover = "manual";
    const live = document.createElement("div");
    live.className = "cdoc-sr-only";
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    const summary = document.createElement("span");
    summary.className = "cdoc-sr-only";
    summary.id = `${this.#id}-summary`;
    this.replaceChildren(box, list, live, summary);
    this.#box = box; this.#input = input; this.#toggle = toggle; this.#list = list; this.#live = live; this.#summary = summary;

    input.addEventListener("input", () => this.#onInput());
    input.addEventListener("keydown", (e) => this.#onKeyDown(e));
    input.addEventListener("click", () => { if (!this.#open) this.#openList(); });
    input.addEventListener("focus", () => this.#syncLabels());
    box.addEventListener("mousedown", (e) => {
      const t = e.target as Element;
      if (t === input || this.disabled) return;
      e.preventDefault();
      const remove = t.closest(".cdoc-cb-chip > button") as HTMLElement | null;
      if (remove) { this.#removeValue(remove.parentElement!.dataset.value!); input.focus(); return; }
      input.focus();
      if (t.closest(".cdoc-cb-toggle")) { if (this.#open) this.#closeList(); else this.#openList(); }
      else if (!this.#open) this.#openList();
    });
    list.addEventListener("mousedown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => {
      const t = e.target as Element;
      if (t.closest(".cdoc-cb-retry")) { this.reload(); return; }
      const row = t.closest("[role=option]") as HTMLElement | null;
      if (!row || row.getAttribute("aria-disabled") === "true") return;
      const item = this.#items.find((i) => i.key === row.dataset.key);
      if (item) this.#choose(item);
    });
    list.addEventListener("pointermove", (e) => {
      const row = (e.target as Element).closest("[role=option]") as HTMLElement | null;
      if (row && row.dataset.key !== this.#active && row.getAttribute("aria-disabled") !== "true") this.#setActive(row.dataset.key!, false);
    });
    list.addEventListener("scroll", () => this.#maybeLoadMore(), { passive: true });
    this.addEventListener("focusout", (e) => {
      const to = e.relatedTarget as Node | null;
      if (to && this.contains(to)) return;
      this.#closeList();
      this.#commitText();
    });
  }

  #readChildOptions(): void {
    const opts = [...this.querySelectorAll("option")];
    if (!opts.length) return;
    this.#setOptions(opts.map((o) => ({
      value: o.value, label: o.label || o.textContent || o.value, disabled: o.disabled,
      group: o.parentElement instanceof HTMLOptGroupElement ? o.parentElement.label : undefined,
      hint: o.dataset.hint,
    })));
    const sel = opts.filter((o) => o.hasAttribute("selected")).map((o) => o.value);
    if (sel.length && !this.#value.length) { this.#value = this.multiple ? sel : sel.slice(0, 1); this.#default = [...this.#value]; }
  }

  #syncLabels(): void {
    const ids: string[] = [];
    for (const label of this.#internals.labels as NodeListOf<HTMLLabelElement>) {
      const src = label.contains(this) ? ([...label.children].find((c) => c !== this && !c.contains(this)) as HTMLElement | undefined) ?? label : label;
      if (!src.id) src.id = `${this.#id}-label-${ids.length}`;
      ids.push(src.id);
      if (!bound.has(label)) {
        bound.add(label);
        label.addEventListener("click", (e) => { if (!this.contains(e.target as Node)) { e.preventDefault(); this.focus(); } });
      }
    }
    if (ids.length) this.#input.setAttribute("aria-labelledby", ids.join(" "));
    else this.#input.removeAttribute("aria-labelledby");
  }

  // ------------------------------------------------------------ values
  #parseAttr(v: string | null): string[] {
    if (v == null || v === "") return [];
    if (this.multiple) {
      if (v.trim().startsWith("[")) {
        try { const a = JSON.parse(v); if (Array.isArray(a)) return a.map(String); } catch { /* fall through */ }
      }
      return v.split(",").map((s) => s.trim()).filter(Boolean);
    }
    return [v];
  }

  #coerce(v: unknown): string[] {
    if (v == null || v === "") return [];
    if (this.multiple) {
      if (!Array.isArray(v)) {
        warn("cdoc-combobox:value:notarray", `cdoc-combobox: with "multiple", value is an array of strings (got ${typeOf(v)}: ${JSON.stringify(v)}).`, true);
        return [String(v)];
      }
      const out = v.filter((x) => x != null && x !== "").map(String);
      if (v.some((x) => typeof x !== "string")) warn("cdoc-combobox:value:items", "cdoc-combobox: values are strings; other values are turned into strings.", true);
      return [...new Set(out)];
    }
    if (Array.isArray(v)) {
      warn("cdoc-combobox:value:array", `cdoc-combobox: without "multiple", value is one string (got an array); add the "multiple" attribute to pick several.`, true);
      return v.length ? [String(v[0])] : [];
    }
    if (typeof v !== "string") warn("cdoc-combobox:value:type", `cdoc-combobox: value is a string (got ${typeOf(v)}).`, true);
    return [String(v)];
  }

  #known(v: string): ComboboxOption | undefined {
    return this.#optMap.get(v) ?? this.#selMap.get(v) ?? this.#resMap.get(v) ?? (this.#search ? this.#seen.get(v) : undefined);
  }

  #optionFor(v: string): ComboboxOption {
    const o = this.#known(v);
    if (o) return { ...o };
    const old = this.#seen.get(v);
    return { value: v, label: old?.label ?? v, missing: true };
  }

  #removeValue(v: string): void {
    const i = this.#value.indexOf(v);
    if (i < 0) return;
    this.#value.splice(i, 1);
    this.#update();
    this.#emitChange();
    this.#announce(`${this.#optionFor(v).label} removed`);
  }

  #emitChange(): void {
    this.dispatchEvent(new CustomEvent<ComboboxChangeDetail>("cdoc-change", { bubbles: true, detail: { value: this.value, options: this.selectedOptions } }));
  }

  // ------------------------------------------------------------ rendering
  #update(): void {
    if (!this.#built) return;
    const disabled = this.disabled || this.#formDisabled;
    this.#input.disabled = disabled;
    this.#toggle.hidden = disabled;
    this.#input.placeholder = this.multiple && this.#value.length ? "" : this.placeholder;
    this.#input.setAttribute("aria-required", String(this.required));
    const label = this.getAttribute("label");
    if (label) this.#input.setAttribute("aria-label", label); else this.#input.removeAttribute("aria-label");
    this.#list.setAttribute("aria-multiselectable", String(this.multiple));
    this.toggleAttribute("data-empty", !this.#value.length);
    this.#renderChips();
    if (!this.multiple && !this.#editing) this.#input.value = this.#value.length ? this.#optionFor(this.#value[0]).label : "";
    this.#resolveUnknown();
    this.#syncForm();
    if (this.#open) this.#renderList();
  }

  #renderChips(): void {
    for (const c of [...this.#box.querySelectorAll(".cdoc-cb-chip")]) c.remove();
    const single = !this.multiple && this.#value[0] != null ? this.#optionFor(this.#value[0]) : null;
    this.#box.classList.toggle("cdoc-cb-missing", !!single?.missing && !this.#unresolved(single.value));
    if (single) this.#box.title = single.missing && !this.#unresolved(single.value) ? "This value isn't among the options any more" : "";
    const labels: string[] = [];
    if (this.multiple) {
      const frag = document.createDocumentFragment();
      for (const v of this.#value) {
        const o = this.#optionFor(v);
        const pending = o.missing && this.#unresolved(v);
        const chip = document.createElement("span");
        chip.className = "cdoc-cb-chip" + (o.missing && !pending ? " cdoc-cb-missing" : "") + (pending ? " cdoc-cb-pending" : "");
        chip.dataset.value = v;
        const text = document.createElement("span");
        text.className = "cdoc-cb-text";
        text.textContent = o.label;
        chip.append(text);
        if (o.missing && !pending) chip.title = "Not among the options any more";
        if (!this.disabled && !this.#formDisabled) {
          const b = document.createElement("button");
          b.type = "button";
          b.tabIndex = -1;
          b.setAttribute("aria-label", `Remove ${o.label}`);
          b.innerHTML = X;
          chip.append(b);
        }
        frag.append(chip);
        labels.push(o.missing && !pending ? `${o.label} (missing)` : o.label);
      }
      this.#box.insertBefore(frag, this.#input);
    } else if (single) labels.push(single.label);
    this.#summary.textContent = labels.length ? `Selected: ${labels.join(", ")}` : "";
  }

  #unresolved(v: string): boolean { return !!this.#resolve && !this.#asked.has(v); }

  #resolveUnknown(): void {
    if (!this.#resolve) return;
    const unknown = this.#value.filter((v) => !this.#known(v) && !this.#asked.has(v));
    if (!unknown.length) return;
    for (const v of unknown) this.#asked.add(v);
    const fn = this.#resolve;
    Promise.resolve()
      .then(() => fn(unknown))
      .then((list) => {
        if (!Array.isArray(list)) { warn("cdoc-combobox:resolve:result", `cdoc-combobox: resolve must return an array of { value, label } (got ${typeOf(list)}).`, true); return; }
        for (const o of list) { const n = normalize(o, "resolve"); if (n) this.#resMap.set(n.value, n); }
      }, (e) => console.warn("cdoc-combobox: resolve failed", e))
      .finally(() => this.#update());
  }

  #syncForm(): void {
    const name = this.name;
    if (this.multiple) {
      const fd = new FormData();
      for (const v of this.#value) fd.append(name || "value", v);
      this.#internals.setFormValue(this.#value.length ? fd : null);
    } else this.#internals.setFormValue(this.#value[0] ?? null);
    if (this.required && !this.#value.length) this.#internals.setValidity({ valueMissing: true }, this.multiple ? "Choose at least one option." : "Choose an option.", this.#input);
    else this.#internals.setValidity({});
  }

  #filtered(): ComboboxOption[] {
    if (this.#search) return this.#results;
    const all = this.#options || [];
    const q = fold(this.#query.trim());
    if (!q) return all;
    const words = q.split(/\s+/);
    return all.filter((o) => {
      const hay = fold(`${o.label} ${o.hint ?? ""} ${o.group ?? ""} ${o.keywords ?? ""}`);
      return words.every((w) => hay.includes(w));
    });
  }

  #computeItems(): Item[] {
    const opts = this.#filtered();
    // Grouped options stay together in the order their group first appears.
    const order: string[] = [];
    const byGroup = new Map<string, ComboboxOption[]>();
    for (const o of opts) {
      const g = o.group ?? "";
      if (!byGroup.has(g)) { byGroup.set(g, []); order.push(g); }
      byGroup.get(g)!.push(o);
    }
    const items: Item[] = order.flatMap((g) => byGroup.get(g)!.map((opt) => ({ kind: "option" as const, opt, key: `o:${opt.value}` })));
    const text = this.#query.trim();
    if (this.creatable && text && !opts.some((o) => fold(o.label) === fold(text)) && !this.#belowMin()) {
      items.push({ kind: "create", text, key: "create" });
    }
    return items;
  }

  #belowMin(): boolean { return !!this.#search && this.#query.trim().length < this.minChars; }

  #renderList(): void {
    const list = this.#list;
    const scroll = list.scrollTop;
    this.#items = this.#computeItems();
    const enabled = this.#items.filter((i) => i.kind === "create" || !i.opt.disabled);
    // Keep the highlight on the same option; if it went away, on its neighbour.
    if (this.#active && !enabled.some((i) => i.key === this.#active)) {
      const idx = Math.min(Math.max(this.#activeIndex, 0), this.#items.length - 1);
      let to: Item | undefined;
      for (let d = 0; d < this.#items.length && !to; d++) {
        const a = this.#items[idx + d], b = this.#items[idx - d];
        to = [a, b].find((x) => x && (x.kind === "create" || !x.opt.disabled));
      }
      this.#active = to?.key ?? null;
    }
    const frag = document.createDocumentFragment();
    let group: string | null = null;
    let container: DocumentFragment | HTMLElement = frag;
    let n = 0;
    for (const item of this.#items) {
      const g = item.kind === "option" ? item.opt.group ?? "" : "";
      if (item.kind === "option" && g !== group) {
        group = g;
        if (g) {
          const wrap = document.createElement("div");
          wrap.setAttribute("role", "group");
          const head = document.createElement("div");
          head.className = "cdoc-cb-group";
          head.id = `${this.#id}-g${n++}`;
          head.textContent = g;
          head.setAttribute("role", "presentation");
          wrap.setAttribute("aria-labelledby", head.id);
          wrap.append(head);
          frag.append(wrap);
          container = wrap;
        } else container = frag;
      } else if (item.kind === "create") container = frag;
      container.append(this.#row(item));
    }
    const status = this.#statusRow();
    if (status) frag.append(status);
    list.replaceChildren(frag);
    list.setAttribute("aria-busy", String(this.#loading));
    list.scrollTop = scroll;
    this.#syncActive(false);
    this.#announceCount();
  }

  #row(item: Item): HTMLElement {
    const row = document.createElement("div");
    row.setAttribute("role", "option");
    row.id = `${this.#id}-${item.kind === "create" ? "create" : "o" + this.#items.indexOf(item)}`;
    row.dataset.key = item.key;
    row.className = "cdoc-cb-option";
    if (item.kind === "create") {
      row.classList.add("cdoc-cb-create");
      row.setAttribute("aria-selected", "false");
      const t = document.createElement("span");
      t.className = "cdoc-cb-label";
      t.textContent = `Create “${item.text}”`;
      row.append(t);
      return row;
    }
    const o = item.opt;
    const sel = this.#value.includes(o.value);
    row.setAttribute("aria-selected", String(sel));
    if (o.disabled) row.setAttribute("aria-disabled", "true");
    if (o.marked) row.classList.add("cdoc-cb-marked");
    const check = document.createElement("span");
    check.className = "cdoc-cb-check";
    check.innerHTML = sel ? CHECK : "";
    const label = document.createElement("span");
    label.className = "cdoc-cb-label";
    label.textContent = o.label;
    row.append(check, label);
    if (o.hint) {
      const hint = document.createElement("span");
      hint.className = "cdoc-cb-hint";
      hint.textContent = o.hint;
      row.append(hint);
    }
    return row;
  }

  #statusRow(): HTMLElement | null {
    const row = document.createElement("div");
    row.className = "cdoc-cb-status";
    row.setAttribute("role", "presentation");
    if (this.#error) {
      row.classList.add("cdoc-cb-error");
      row.append("Couldn't load. ");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cdoc-cb-retry";
      b.tabIndex = -1;
      b.textContent = "Try again";
      row.append(b);
      return row;
    }
    if (this.#belowMin()) {
      if (this.#items.length) return null;
      row.textContent = `Type at least ${this.minChars} character${this.minChars === 1 ? "" : "s"}`;
      return row;
    }
    if (this.#loading) { row.classList.add("cdoc-cb-loading"); row.textContent = "Loading…"; return row; }
    if (this.#search && this.#pending) return null;
    if (!this.#items.length) { row.textContent = this.#query.trim() ? "Nothing found" : "No options"; return row; }
    return null;
  }

  #announceCount(): void {
    clearTimeout(this.#announceTimer);
    this.#announceTimer = window.setTimeout(() => {
      if (!this.#open) return;
      if (this.#error) return this.#announce("Couldn't load the options");
      if (this.#pending || this.#loading) return;
      if (this.#belowMin()) return;
      const n = this.#items.filter((i) => i.kind === "option").length;
      this.#announce(n ? `${n} option${n === 1 ? "" : "s"}${this.#more ? ", more when you scroll" : ""}` : "Nothing found");
    }, 400);
  }

  #announce(text: string): void {
    this.#live.textContent = "";
    requestAnimationFrame(() => { this.#live.textContent = text; });
  }

  #setActive(key: string | null, scroll: boolean): void {
    this.#active = key;
    this.#syncActive(scroll);
  }

  #syncActive(scroll: boolean): void {
    let activeRow: HTMLElement | null = null;
    for (const row of this.#list.querySelectorAll<HTMLElement>("[role=option]")) {
      const on = row.dataset.key === this.#active;
      row.classList.toggle("cdoc-cb-active", on);
      if (on) activeRow = row;
    }
    this.#activeIndex = this.#items.findIndex((i) => i.key === this.#active);
    if (activeRow && this.#open) this.#input.setAttribute("aria-activedescendant", activeRow.id);
    else this.#input.removeAttribute("aria-activedescendant");
    if (scroll && activeRow) activeRow.scrollIntoView({ block: "nearest" });
  }

  #move(delta: number, to?: "first" | "last"): void {
    const enabled = this.#items.filter((i) => i.kind === "create" || !i.opt.disabled);
    if (!enabled.length) return;
    let i = enabled.findIndex((x) => x.key === this.#active);
    if (to === "first") i = 0;
    else if (to === "last") i = enabled.length - 1;
    else if (i < 0) i = delta > 0 ? 0 : enabled.length - 1;
    else i = Math.max(0, Math.min(enabled.length - 1, i + delta));
    this.#setActive(enabled[i].key, true);
    if (i === enabled.length - 1) this.#maybeLoadMore(true);
  }

  // ------------------------------------------------------------ open / close / position
  #openList(): void {
    if (this.#open || this.disabled || this.#formDisabled) return;
    this.#open = true;
    if (!this.#editing) this.#query = "";
    this.#input.setAttribute("aria-expanded", "true");
    this.classList.add("cdoc-cb-open");
    this.#list.hidden = false;
    if (supportsPopover) { try { this.#list.showPopover(); } catch { /* not connected */ } }
    if (this.#search && (this.#resultsQuery !== this.#query || this.#error)) this.#runSearch(this.#query, 0, true);
    this.#items = this.#computeItems();
    const first = this.#items.find((i) => i.kind === "option" && this.#value.includes(i.opt.value) && !i.opt.disabled)
      ?? this.#items.find((i) => i.kind === "create" || !i.opt.disabled);
    this.#active = first?.key ?? null;
    this.#renderList();
    this.#place();
    this.#syncActive(true);
    window.addEventListener("scroll", this.#onViewportChange, { capture: true, passive: true });
    window.addEventListener("resize", this.#onViewportChange, { passive: true });
    visualViewport?.addEventListener("resize", this.#onViewportChange, { passive: true });
  }

  #closeList(): void {
    if (!this.#open) return;
    this.#open = false;
    this.#input.setAttribute("aria-expanded", "false");
    this.#input.removeAttribute("aria-activedescendant");
    this.classList.remove("cdoc-cb-open");
    if (supportsPopover) { try { this.#list.hidePopover(); } catch { /* closed */ } }
    this.#list.hidden = true;
    window.removeEventListener("scroll", this.#onViewportChange, { capture: true });
    window.removeEventListener("resize", this.#onViewportChange);
    visualViewport?.removeEventListener("resize", this.#onViewportChange);
  }

  #onViewportChange = (e?: Event): void => {
    if (e && e.type === "scroll" && e.target === this.#list) return;
    if (this.#open) this.#place();
  };

  #place(): void {
    const list = this.#list;
    const r = this.#box.getBoundingClientRect();
    const vv = visualViewport;
    const vh = vv ? vv.height + vv.offsetTop : innerHeight;
    if (!supportsPopover) return; // positioned by CSS under the box
    const below = vh - r.bottom - 8;
    const above = r.top - 8;
    const want = Math.min(320, list.scrollHeight + 2);
    const up = below < Math.min(want, 180) && above > below;
    const max = Math.max(120, Math.min(320, (up ? above : below) - 4));
    list.style.maxHeight = `${max}px`;
    list.style.width = `${Math.max(r.width, 200)}px`;
    const left = Math.max(8, Math.min(innerWidth - Math.max(r.width, 200) - 8, r.left));
    list.style.left = `${left}px`;
    if (up) { list.style.top = "auto"; list.style.bottom = `${innerHeight - r.top + 4}px`; }
    else { list.style.bottom = "auto"; list.style.top = `${r.bottom + 4}px`; }
  }

  // ------------------------------------------------------------ input and keys
  #onInput(): void {
    this.#editing = true;
    this.#query = this.#input.value;
    if (!this.#open) this.#openList();
    else {
      if (this.#search) this.#scheduleSearch();
      this.#items = this.#computeItems();
      const first = this.#items.find((i) => i.kind === "create" || !i.opt.disabled);
      if (!this.#search || this.#query.trim()) this.#active = first?.key ?? null;
      this.#renderList();
      this.#place();
    }
    if (!this.#search) this.#scheduleSearchEvent(this.#query);
  }

  #onKeyDown(e: KeyboardEvent): void {
    if (e.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!this.#open) this.#openList(); else if (!e.altKey) this.#move(1);
        return;
      case "ArrowUp":
        e.preventDefault();
        if (!this.#open) { this.#openList(); this.#move(0, "last"); } else if (e.altKey) this.#closeList(); else this.#move(-1);
        return;
      case "PageDown": if (this.#open) { e.preventDefault(); this.#move(10); } return;
      case "PageUp": if (this.#open) { e.preventDefault(); this.#move(-10); } return;
      case "Home": if (this.#open) { e.preventDefault(); this.#move(0, "first"); } return;
      case "End": if (this.#open) { e.preventDefault(); this.#move(0, "last"); } return;
      case "Enter": {
        if (!this.#open) return;
        e.preventDefault();
        if (this.#error && !this.#items.length) { this.reload(); return; }
        const item = this.#items.find((i) => i.key === this.#active);
        if (item) this.#choose(item);
        return;
      }
      case "Escape":
        if (this.#open) {
          e.preventDefault();
          e.stopPropagation();
          this.#closeList();
          if (this.#query) this.#resetText();
        } else if (this.#input.value && this.multiple) { e.preventDefault(); this.#resetText(); }
        return;
      case "Backspace":
        if (this.multiple && !this.#input.value && this.#value.length && this.#input.selectionStart === 0) {
          e.preventDefault();
          this.#removeValue(this.#value[this.#value.length - 1]);
        }
        return;
      case "Tab":
        this.#closeList();
        return;
    }
  }

  #resetText(): void {
    this.#editing = false;
    this.#query = "";
    this.#input.value = this.multiple ? "" : (this.#value.length ? this.#optionFor(this.#value[0]).label : "");
    if (this.#search && this.#open) this.#scheduleSearch();
  }

  /** Leaving the field: an edited single value's text goes back to its label (cleared text clears the value). */
  #commitText(): void {
    if (!this.#editing) return;
    const cleared = !this.multiple && !this.#input.value.trim() && this.#value.length > 0;
    this.#editing = false;
    this.#query = "";
    if (cleared) { this.#value = []; this.#update(); this.#emitChange(); return; }
    this.#input.value = this.multiple ? "" : (this.#value.length ? this.#optionFor(this.#value[0]).label : "");
  }

  #choose(item: Item): void {
    if (item.kind === "create") {
      const text = item.text;
      this.dispatchEvent(new CustomEvent<ComboboxCreateDetail>("cdoc-create", { bubbles: true, detail: { text } }));
      this.#editing = false;
      this.#query = "";
      this.#input.value = this.multiple ? "" : this.#input.value;
      if (!this.multiple) this.#closeList(); else this.#update();
      return;
    }
    const o = item.opt;
    if (o.disabled) return;
    this.#seen.set(o.value, o);
    if (this.#search) this.#resMap.set(o.value, o);
    if (this.multiple) {
      const i = this.#value.indexOf(o.value);
      if (i >= 0) this.#value.splice(i, 1); else this.#value.push(o.value);
      const hadQuery = !!this.#query;
      this.#editing = false;
      this.#query = "";
      this.#input.value = "";
      this.#active = item.key;
      if (hadQuery && this.#search) this.#scheduleSearch(true);
      this.#update();
      this.#announce(`${o.label} ${i >= 0 ? "removed" : "added"}`);
    } else {
      this.#value = [o.value];
      this.#editing = false;
      this.#query = "";
      this.#closeList();
      this.#update();
    }
    this.#emitChange();
  }

  // ------------------------------------------------------------ search
  #scheduleSearch(now = false): void {
    clearTimeout(this.#debounceTimer);
    const q = this.#query;
    // What's in flight is for another text now: drop it (the list keeps the
    // last results until the new ones come).
    this.#controller?.abort();
    this.#seq++;
    if (this.#search && q.trim().length < this.minChars) {
      this.#pending = false;
      this.#setLoading(false);
      this.#error = null;
      this.#results = [];
      this.#resultsQuery = q;
      this.#more = false;
      return;
    }
    this.#pending = true;
    if (now || this.debounce === 0) this.#runSearch(q, 0);
    else this.#debounceTimer = window.setTimeout(() => this.#runSearch(q, 0), this.debounce);
  }

  #scheduleSearchEvent(q: string): void {
    clearTimeout(this.#searchEventTimer);
    this.#searchEventTimer = window.setTimeout(() => this.#emitSearch(q), this.debounce);
  }

  #emitSearch(q: string): void {
    if (q === this.#lastSearchEvent) return;
    this.#lastSearchEvent = q;
    this.dispatchEvent(new CustomEvent<ComboboxSearchDetail>("cdoc-search", { bubbles: true, detail: { query: q } }));
  }

  #setLoading(on: boolean): void {
    clearTimeout(this.#loadingTimer);
    if (!on) { if (this.#loading) { this.#loading = false; if (this.#open) this.#renderList(); } return; }
    this.#loadingTimer = window.setTimeout(() => { this.#loading = true; if (this.#open) this.#renderList(); }, LOADING_DELAY);
  }

  async #runSearch(query: string, offset: number, opening = false): Promise<void> {
    const fn = this.#search;
    if (!fn) return;
    clearTimeout(this.#debounceTimer);
    if (query.trim().length < this.minChars) { this.#scheduleSearch(); if (!opening && this.#open) this.#renderList(); return; }
    this.#controller?.abort();
    const controller = new AbortController();
    this.#controller = controller;
    const seq = ++this.#seq;
    this.#pending = true;
    this.#error = null;
    this.#setLoading(true);
    if (offset === 0) this.#emitSearch(query);
    try {
      const res = await fn(query, { signal: controller.signal, offset });
      if (seq !== this.#seq || controller.signal.aborted) return;
      let opts: unknown[];
      let more = false;
      if (Array.isArray(res)) opts = res;
      else if (res && typeof res === "object" && Array.isArray((res as { options?: unknown }).options)) {
        opts = (res as { options: unknown[] }).options;
        more = !!(res as { more?: boolean }).more;
      } else {
        warn("cdoc-combobox:search:result", `cdoc-combobox: search must return an array of options or { options, more } (got ${typeOf(res)}).`, true);
        opts = [];
      }
      const list = opts.map((o) => normalize(o, "search results")).filter((o): o is ComboboxOption => !!o);
      for (const o of list) this.#seen.set(o.value, o);
      if (offset === 0) this.#results = list;
      else {
        const have = new Set(this.#results.map((o) => o.value));
        this.#results = [...this.#results, ...list.filter((o) => !have.has(o.value))];
      }
      this.#resultsQuery = query;
      this.#more = more && list.length > 0;
      this.#pending = false;
      this.#setLoading(false);
      if (this.#open && offset === 0) {
        this.#items = this.#computeItems();
        const enabled = this.#items.filter((i) => i.kind === "create" || !i.opt.disabled);
        const selected = enabled.find((i) => i.kind === "option" && this.#value.includes(i.opt.value));
        if (query.trim() || !this.#active || !enabled.some((i) => i.key === this.#active)) this.#active = (query.trim() ? enabled[0] : selected ?? enabled[0])?.key ?? null;
      }
      this.#update();
      if (this.#open) this.#place();
    } catch (e) {
      if (seq !== this.#seq || controller.signal.aborted || (e as { name?: string })?.name === "AbortError") return;
      this.#error = e;
      this.#pending = false;
      this.#setLoading(false);
      this.#resultsQuery = null;
      if (this.#open) { this.#renderList(); this.#place(); }
      console.warn("cdoc-combobox: search failed", e);
    }
  }

  #maybeLoadMore(force = false): void {
    if (!this.#search || !this.#more || this.#pending || this.#error || !this.#open) return;
    const l = this.#list;
    if (force || l.scrollTop + l.clientHeight >= l.scrollHeight - 32) this.#runSearch(this.#query, this.#results.length);
  }
}
