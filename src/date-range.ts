// <cdoc-date-range>: a from–to range (or one date with `single`) picked in a
// month view, with presets. Values are ISO dates ("2027-01-12"):
//   el.value = { start: "2027-01-12", end: "2027-01-18" }   // or null
// Form value: "start/end" (an ISO 8601 interval), or "start" with `single`.
import { upgradeProperties } from "./upgrade";
import { checkAttributes, typeOf, warn } from "./debug";

export interface DateRangeValue { start: string; end: string }
export interface DateRangePreset { label: string; value: DateRangeValue | (() => DateRangeValue) }
export interface DateRangeChangeDetail { value: DateRangeValue | null }

// Public properties, in the order to apply ones set before the upgrade.
const PROPS = ["single", "min", "max", "disabled", "required", "name", "placeholder", "presets", "value"] as const;
const ATTRS = ["single", "start", "end", "min", "max", "name", "required", "disabled", "placeholder", "label"] as const;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86400000;
const CAL = '<svg class="cdoc-i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const PREV = '<svg class="cdoc-i" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
const NEXT = '<svg class="cdoc-i" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const X = '<svg class="cdoc-i" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>';
const supportsPopover = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
let uid = 0;

// Dates as UTC midnights, so adding days never meets a daylight-saving change.
const toMs = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => toIso(toMs(iso) + n * DAY);
const addMonths = (iso: string, n: number) => {
  const d = new Date(toMs(iso));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return toIso(d.getTime());
};
const monthStart = (iso: string) => iso.slice(0, 8) + "01";
const weekday = (iso: string) => new Date(toMs(iso)).getUTCDay() || 7; // 1 = Monday … 7 = Sunday
const today = () => { const d = new Date(); return toIso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); };
const valid = (s: unknown): s is string => typeof s === "string" && ISO.test(s) && toIso(toMs(s)) === s;

export class CdocDateRange extends HTMLElement {
  static formAssociated = true;
  static observedAttributes = [...ATTRS];

  #internals: ElementInternals;
  #id = `cdoc-dr-${++uid}`;
  #built = false;
  #field!: HTMLButtonElement;
  #text!: HTMLSpanElement;
  #clear!: HTMLButtonElement;
  #pop!: HTMLDivElement;
  #presetsEl!: HTMLDivElement;
  #month!: HTMLSpanElement;
  #grid!: HTMLTableElement;
  #status!: HTMLParagraphElement;

  #value: DateRangeValue | null = null;
  #default: DateRangeValue | null = null;
  #presets: DateRangePreset[] | null = null;
  #open = false;
  #view = monthStart(today());
  #focus = today();
  #anchor: string | null = null;
  #hover: string | null = null;
  #formDisabled = false;

  constructor() {
    super();
    this.#internals = this.attachInternals();
  }

  // ------------------------------------------------------------ properties
  get value(): DateRangeValue | null { return this.#value ? { ...this.#value } : null; }
  set value(v: DateRangeValue | null | undefined) { this.#value = this.#coerce(v); this.#update(); }
  get start(): string | null { return this.#value?.start ?? null; }
  get end(): string | null { return this.#value?.end ?? null; }
  get single(): boolean { return this.hasAttribute("single"); }
  set single(v: boolean) { this.toggleAttribute("single", !!v); }
  get min(): string | null { const v = this.getAttribute("min"); return valid(v) ? v : null; }
  set min(v: string | null) { if (v) this.setAttribute("min", v); else this.removeAttribute("min"); }
  get max(): string | null { const v = this.getAttribute("max"); return valid(v) ? v : null; }
  set max(v: string | null) { if (v) this.setAttribute("max", v); else this.removeAttribute("max"); }
  get disabled(): boolean { return this.hasAttribute("disabled"); }
  set disabled(v: boolean) { this.toggleAttribute("disabled", !!v); }
  get required(): boolean { return this.hasAttribute("required"); }
  set required(v: boolean) { this.toggleAttribute("required", !!v); }
  get name(): string { return this.getAttribute("name") || ""; }
  set name(v: string) { this.setAttribute("name", v); }
  get placeholder(): string { return this.getAttribute("placeholder") || (this.single ? "Pick a date" : "Pick dates"); }
  set placeholder(v: string) { this.setAttribute("placeholder", v); }
  /** The shortcuts beside the month; defaults: Today, This week, Next 7 days (single: Today, Tomorrow, In a week). */
  get presets(): DateRangePreset[] { return this.#presets ?? this.#defaultPresets(); }
  set presets(list: DateRangePreset[] | null) {
    if (list != null && !Array.isArray(list)) { warn("cdoc-date-range:presets", `cdoc-date-range: presets must be an array of { label, value } (got ${typeOf(list)}).`, true); return; }
    this.#presets = list;
    if (this.#built) this.#renderPresets();
  }
  get form(): HTMLFormElement | null { return this.#internals.form; }
  get validity(): ValidityState { return this.#internals.validity; }
  get validationMessage(): string { return this.#internals.validationMessage; }
  get willValidate(): boolean { return this.#internals.willValidate; }
  checkValidity(): boolean { return this.#internals.checkValidity(); }
  reportValidity(): boolean { return this.#internals.reportValidity(); }
  get isOpen(): boolean { return this.#open; }
  override focus(o?: FocusOptions): void { this.#build(); this.#field.focus(o); }
  show(): void { this.#openPop(); }
  hide(): void { this.#closePop(false); }

  // ------------------------------------------------------------ lifecycle
  connectedCallback(): void {
    upgradeProperties(this, PROPS);
    this.#build();
    checkAttributes(this, ATTRS);
    this.#update();
  }
  disconnectedCallback(): void { this.#closePop(false); }
  attributeChangedCallback(name: string, old: string | null): void {
    if (name === "start" || name === "end") {
      const s = this.getAttribute("start"), e = this.getAttribute("end");
      if (s && !valid(s)) warn(`cdoc-date-range:attr:${s}`, `cdoc-date-range: start must be an ISO date like 2027-01-12 (got "${s}").`, true);
      if (e && !valid(e)) warn(`cdoc-date-range:attr:${e}`, `cdoc-date-range: end must be an ISO date like 2027-01-18 (got "${e}").`, true);
      this.#default = valid(s) ? this.#coerce({ start: s, end: valid(e) ? e : s }) : null;
      this.#value = this.#default ? { ...this.#default } : null;
    }
    if ((name === "min" || name === "max") && this.getAttribute(name) && !valid(this.getAttribute(name))) {
      warn(`cdoc-date-range:${name}`, `cdoc-date-range: ${name} must be an ISO date like 2027-01-12 (got "${this.getAttribute(name)}").`, true);
    }
    if (name === "single" && old !== this.getAttribute(name) && this.#value && this.single) this.#value = { start: this.#value.start, end: this.#value.start };
    if (name === "disabled" && this.disabled) this.#closePop(false);
    if (this.#built) this.#update();
  }
  formResetCallback(): void { this.#value = this.#default ? { ...this.#default } : null; this.#update(); }
  formDisabledCallback(d: boolean): void { this.#formDisabled = d; if (d) this.#closePop(false); this.#update(); }
  formStateRestoreCallback(state: unknown): void {
    if (typeof state === "string") { const [s, e] = state.split("/"); this.#value = this.#coerce({ start: s, end: e || s }); this.#update(); }
  }

  #coerce(v: unknown): DateRangeValue | null {
    if (v == null) return null;
    if (typeof v === "string") {
      warn("cdoc-date-range:value:string", `cdoc-date-range: value is { start, end } with ISO dates (got the string "${v}").`, true);
      const [s, e] = v.split("/");
      return valid(s) ? this.#coerce({ start: s, end: valid(e) ? e : s }) : null;
    }
    if (typeof v !== "object") { warn("cdoc-date-range:value:type", `cdoc-date-range: value is { start, end } with ISO dates (got ${typeOf(v)}).`, true); return null; }
    const { start, end } = v as { start?: unknown; end?: unknown };
    if (!valid(start)) {
      if (start != null) warn("cdoc-date-range:value:start", `cdoc-date-range: start must be an ISO date like 2027-01-12 (got ${JSON.stringify(start)}).`, true);
      return null;
    }
    let e = valid(end) ? end : start;
    if (end != null && !valid(end)) warn("cdoc-date-range:value:end", `cdoc-date-range: end must be an ISO date like 2027-01-18 (got ${JSON.stringify(end)}).`, true);
    if (this.single) e = start;
    return start <= e ? { start, end: e } : { start: e, end: start };
  }

  // ------------------------------------------------------------ building
  #build(): void {
    if (this.#built) return;
    this.#built = true;
    const field = document.createElement("button");
    field.type = "button";
    field.className = "cdoc-dr-field";
    field.id = `${this.#id}-field`;
    // A combobox that opens a dialog (the APG date picker combobox): its
    // name is the label, its value the dates it shows.
    field.setAttribute("role", "combobox");
    field.setAttribute("aria-haspopup", "dialog");
    field.setAttribute("aria-expanded", "false");
    field.setAttribute("aria-controls", `${this.#id}-pop`);
    field.innerHTML = `${CAL}<span class="cdoc-dr-text" id="${this.#id}-text"></span>`;
    // The name comes from the label; the chosen dates (or the placeholder) are the description.
    field.setAttribute("aria-describedby", `${this.#id}-text`);
    field.addEventListener("focus", () => this.#syncName());
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "cdoc-dr-clear";
    clear.innerHTML = X;
    clear.setAttribute("aria-label", "Clear");
    const pop = document.createElement("div");
    pop.className = "cdoc-dr-pop";
    pop.id = `${this.#id}-pop`;
    pop.setAttribute("role", "dialog");
    pop.hidden = true;
    if (supportsPopover) pop.popover = "manual";
    pop.innerHTML = `<div class="cdoc-dr-presets" role="group" aria-label="Shortcuts"></div>
      <div class="cdoc-dr-cal">
        <div class="cdoc-dr-head"><button type="button" class="cdoc-dr-nav cdoc-dr-prev" aria-label="Previous month">${PREV}</button><span class="cdoc-dr-month" id="${this.#id}-month" aria-live="polite"></span><button type="button" class="cdoc-dr-nav cdoc-dr-next" aria-label="Next month">${NEXT}</button></div>
        <table role="grid" aria-labelledby="${this.#id}-month"><thead><tr></tr></thead><tbody></tbody></table>
        <p class="cdoc-dr-status" aria-live="polite"></p>
      </div>`;
    this.replaceChildren(field, clear, pop);
    this.#field = field;
    this.#text = field.querySelector(".cdoc-dr-text")!;
    this.#clear = clear;
    this.#pop = pop;
    this.#presetsEl = pop.querySelector(".cdoc-dr-presets")!;
    this.#month = pop.querySelector(".cdoc-dr-month")!;
    this.#grid = pop.querySelector("table")!;
    this.#status = pop.querySelector(".cdoc-dr-status")!;

    field.addEventListener("click", () => (this.#open ? this.#closePop(false) : this.#openPop()));
    field.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" && !this.#open) { e.preventDefault(); this.#openPop(); } });
    clear.addEventListener("click", () => { this.#set(null); this.#field.focus(); });
    pop.querySelector(".cdoc-dr-prev")!.addEventListener("click", () => this.#shiftView(-1));
    pop.querySelector(".cdoc-dr-next")!.addEventListener("click", () => this.#shiftView(1));
    this.#grid.addEventListener("click", (e) => {
      const cell = (e.target as Element).closest("td[data-date]") as HTMLElement | null;
      if (cell && cell.getAttribute("aria-disabled") !== "true") this.#pick(cell.dataset.date!);
    });
    this.#grid.addEventListener("pointerover", (e) => {
      const cell = (e.target as Element).closest("td[data-date]") as HTMLElement | null;
      if (this.#anchor && cell && cell.dataset.date !== this.#hover) { this.#hover = cell.dataset.date!; this.#paintRange(); }
    });
    this.#grid.addEventListener("keydown", (e) => this.#gridKey(e));
    pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); this.#closePop(true); } });
    this.#presetsEl.addEventListener("click", (e) => {
      const b = (e.target as Element).closest("button[data-i]") as HTMLButtonElement | null;
      if (!b) return;
      const p = this.presets[Number(b.dataset.i)];
      const v = typeof p.value === "function" ? p.value() : p.value;
      this.#set(this.#coerce(v));
      this.#closePop(true);
    });
    this.addEventListener("focusout", (e) => {
      const to = e.relatedTarget as Node | null;
      if (to && this.contains(to)) return;
      // Re-rendering the month removes the focused day (some browsers send focusout
      // then); the new day gets focus in the same task, so look again afterwards.
      queueMicrotask(() => { if (!this.contains(document.activeElement)) this.#closePop(false); });
    });
  }

  #onOutside = (e: Event): void => { if (this.#open && !this.contains(e.target as Node)) this.#closePop(false); };

  #locale(): string {
    return (this.closest("[lang]") as HTMLElement | null)?.lang || document.documentElement.lang || navigator.language || "en-GB";
  }

  #weekStart(): number {
    try {
      const loc = new Intl.Locale(this.#locale()) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
      return loc.getWeekInfo?.().firstDay ?? loc.weekInfo?.firstDay ?? 1;
    } catch { return 1; }
  }

  #defaultPresets(): DateRangePreset[] {
    if (this.single) {
      return [
        { label: "Today", value: () => { const t = today(); return { start: t, end: t }; } },
        { label: "Tomorrow", value: () => { const t = addDays(today(), 1); return { start: t, end: t }; } },
        { label: "In a week", value: () => { const t = addDays(today(), 7); return { start: t, end: t }; } },
      ];
    }
    return [
      { label: "Today", value: () => { const t = today(); return { start: t, end: t }; } },
      { label: "This week", value: () => { const t = today(); const off = (weekday(t) - this.#weekStart() + 7) % 7; const s = addDays(t, -off); return { start: s, end: addDays(s, 6) }; } },
      { label: "Next 7 days", value: () => { const t = today(); return { start: t, end: addDays(t, 6) }; } },
    ];
  }

  // ------------------------------------------------------------ rendering
  #fmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    return new Intl.DateTimeFormat(this.#locale(), { timeZone: "UTC", ...opts });
  }

  /**
   * The field's accessible name, as for a native control: the element's own
   * aria-labelledby or aria-label, the label attribute, a <label> it sits in
   * (or that points at it), or the caption of the .cdoc-field it sits in.
   * Returns the name's text (for the clear button).
   */
  #syncName(): string {
    const f = this.#field;
    if (!f) return "";
    const text = (el: Element) => (el.textContent || "").replace(/\s+/g, " ").trim();
    const by = this.getAttribute("aria-labelledby");
    if (by) {
      f.setAttribute("aria-labelledby", by);
      f.removeAttribute("aria-label");
      return by.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((el) => text(el!)).join(" ");
    }
    const own = this.getAttribute("aria-label") || this.getAttribute("label");
    if (own) { f.setAttribute("aria-label", own); f.removeAttribute("aria-labelledby"); return own; }
    const ids: string[] = [];
    const names: string[] = [];
    const add = (el: HTMLElement) => { if (!el.id) el.id = `${this.#id}-label-${ids.length}`; ids.push(el.id); names.push(text(el)); };
    // The caption beside the element: a <label>'s own text, or a .cdoc-field's first child that isn't the control.
    const caption = (box: Element) => [...box.children].find((c) => c !== this && !c.contains(this) && !c.matches(".cdoc-hint, .cdoc-error")) as HTMLElement | undefined;
    for (const label of this.#internals.labels as NodeListOf<HTMLLabelElement>) add(label.contains(this) ? caption(label) ?? label : label);
    if (!ids.length) { const box = this.parentElement?.closest(".cdoc-field"); const c = box && caption(box); if (c) add(c); }
    if (ids.length) { f.setAttribute("aria-labelledby", ids.join(" ")); f.removeAttribute("aria-label"); return names.join(" "); }
    const fallback = this.single ? "Date" : "Dates";
    f.setAttribute("aria-label", fallback);
    f.removeAttribute("aria-labelledby");
    return fallback;
  }

  #label(v: DateRangeValue | null): string {
    if (!v) return "";
    const f = this.#fmt({ day: "numeric", month: "short", year: "numeric" });
    if (v.start === v.end) return f.format(toMs(v.start));
    try { return f.formatRange(toMs(v.start), toMs(v.end)); } catch { return `${f.format(toMs(v.start))} – ${f.format(toMs(v.end))}`; }
  }

  #update(): void {
    if (!this.#built) return;
    const disabled = this.disabled || this.#formDisabled;
    this.#field.disabled = disabled;
    this.#text.textContent = this.#value ? this.#label(this.#value) : this.placeholder;
    this.#field.classList.toggle("cdoc-dr-empty", !this.#value);
    const name = this.#syncName();
    this.#pop.setAttribute("aria-label", this.single ? "Choose a date" : "Choose dates");
    this.#clear.hidden = !this.#value || disabled || this.required;
    this.#clear.setAttribute("aria-label", `Clear ${name ? name.charAt(0).toLowerCase() + name.slice(1) : this.single ? "date" : "dates"}`);
    this.toggleAttribute("data-empty", !this.#value);
    this.#internals.setFormValue(this.#value ? (this.single ? this.#value.start : `${this.#value.start}/${this.#value.end}`) : null);
    if (this.required && !this.#value) this.#internals.setValidity({ valueMissing: true }, this.single ? "Choose a date." : "Choose the dates.", this.#field);
    else this.#internals.setValidity({});
    if (this.#open) this.#renderCalendar();
  }

  #renderPresets(): void {
    this.#presetsEl.replaceChildren(...this.presets.map((p, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.i = String(i);
      b.textContent = p.label;
      const v = typeof p.value === "function" ? p.value() : p.value;
      if (!v || this.#outside(v.start) || this.#outside(v.end)) b.disabled = true;
      return b;
    }));
  }

  #outside(iso: string): boolean { const min = this.min, max = this.max; return (!!min && iso < min) || (!!max && iso > max); }

  #renderCalendar(): void {
    const loc = this.#locale();
    this.#month.textContent = this.#fmt({ month: "long", year: "numeric" }).format(toMs(this.#view));
    const first = this.#weekStart();
    const head = this.#grid.tHead!.rows[0];
    const long = new Intl.DateTimeFormat(loc, { weekday: "long", timeZone: "UTC" });
    const short = new Intl.DateTimeFormat(loc, { weekday: "short", timeZone: "UTC" });
    head.replaceChildren();
    const monday = "2024-01-01"; // a Monday
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, (first - 1 + i) % 7);
      const th = document.createElement("th");
      th.scope = "col";
      th.abbr = long.format(toMs(d));
      th.textContent = short.format(toMs(d)).replace(/\.$/, "").slice(0, 2);
      head.append(th);
    }
    const startOff = (weekday(this.#view) - first + 7) % 7;
    let d = addDays(this.#view, -startOff);
    const body = this.#grid.tBodies[0];
    body.replaceChildren();
    const t = today();
    const full = this.#fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const month = this.#view.slice(0, 7);
    if (d.slice(0, 7) !== month && addDays(d, 7).slice(0, 7) !== month) d = addDays(d, 7);
    if (this.#focus.slice(0, 7) !== month) this.#focus = this.#value && this.#value.start.slice(0, 7) === month ? this.#value.start : (t.slice(0, 7) === month ? t : this.#view);
    for (let w = 0; w < 6; w++) {
      const tr = document.createElement("tr");
      for (let i = 0; i < 7; i++) {
        const td = document.createElement("td");
        td.setAttribute("role", "gridcell");
        td.dataset.date = d;
        td.textContent = String(Number(d.slice(8)));
        td.setAttribute("aria-label", full.format(toMs(d)));
        td.tabIndex = d === this.#focus ? 0 : -1;
        if (d.slice(0, 7) !== month) td.classList.add("cdoc-dr-other");
        if (d === t) { td.classList.add("cdoc-dr-today"); td.setAttribute("aria-current", "date"); }
        if (this.#outside(d)) td.setAttribute("aria-disabled", "true");
        tr.append(td);
        d = addDays(d, 1);
      }
      body.append(tr);
      if (d.slice(0, 7) > month) break;
    }
    this.#paintRange();
  }

  #paintRange(): void {
    let s: string | null = null, e: string | null = null;
    if (this.#anchor) {
      const h = this.#hover ?? this.#anchor;
      [s, e] = this.#anchor <= h ? [this.#anchor, h] : [h, this.#anchor];
    } else if (this.#value) ({ start: s, end: e } = this.#value);
    for (const td of this.#grid.querySelectorAll<HTMLElement>("td[data-date]")) {
      const d = td.dataset.date!;
      const inside = !!s && !!e && d >= s && d <= e;
      td.classList.toggle("cdoc-dr-in-range", inside && s !== e);
      td.classList.toggle("cdoc-dr-start", d === s);
      td.classList.toggle("cdoc-dr-end", d === e);
      td.setAttribute("aria-selected", String(inside));
    }
    this.#status.textContent = this.single ? "" : this.#anchor ? "Now pick the last day." : "";
    this.#status.hidden = !this.#status.textContent;
  }

  // ------------------------------------------------------------ interaction
  #openPop(): void {
    if (this.#open || this.disabled || this.#formDisabled) return;
    this.#open = true;
    this.#anchor = null;
    this.#hover = null;
    const base = this.#value?.start ?? today();
    this.#view = monthStart(base);
    this.#focus = base;
    this.#field.setAttribute("aria-expanded", "true");
    this.classList.add("cdoc-dr-open");
    this.#pop.hidden = false;
    if (supportsPopover) { try { this.#pop.showPopover(); } catch { /* not connected */ } }
    this.#renderPresets();
    this.#renderCalendar();
    this.#place();
    this.#focusCell();
    window.addEventListener("scroll", this.#onViewport, { capture: true, passive: true });
    window.addEventListener("resize", this.#onViewport, { passive: true });
    document.addEventListener("pointerdown", this.#onOutside, true);
  }

  #closePop(refocus: boolean): void {
    if (!this.#open) return;
    this.#open = false;
    this.#anchor = null;
    this.#field.setAttribute("aria-expanded", "false");
    this.classList.remove("cdoc-dr-open");
    if (supportsPopover) { try { this.#pop.hidePopover(); } catch { /* closed */ } }
    this.#pop.hidden = true;
    window.removeEventListener("scroll", this.#onViewport, { capture: true });
    window.removeEventListener("resize", this.#onViewport);
    document.removeEventListener("pointerdown", this.#onOutside, true);
    if (refocus) this.#field.focus();
  }

  #onViewport = (e?: Event): void => { if (e?.type === "scroll" && this.#pop.contains(e.target as Node)) return; if (this.#open) this.#place(); };

  #place(): void {
    if (!supportsPopover) return;
    const pop = this.#pop;
    if (matchMedia("(max-width: 760px)").matches) { pop.style.top = pop.style.left = pop.style.bottom = ""; return; }
    const r = this.#field.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const up = r.bottom + 4 + h > innerHeight - 8 && r.top > h + 12;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    pop.style.top = `${up ? r.top - h - 4 : Math.min(r.bottom + 4, Math.max(8, innerHeight - h - 8))}px`;
  }

  #focusCell(): void {
    const cell = this.#grid.querySelector<HTMLElement>(`td[data-date="${this.#focus}"]`);
    if (cell) { for (const td of this.#grid.querySelectorAll<HTMLElement>("td[tabindex='0']")) td.tabIndex = -1; cell.tabIndex = 0; cell.focus({ preventScroll: true }); }
  }

  #shiftView(n: number): void {
    this.#view = addMonths(this.#view, n);
    this.#focus = addMonths(this.#focus, n);
    this.#renderCalendar();
    this.#place();
  }

  #moveFocus(to: string): void {
    const min = this.min, max = this.max;
    if (min && to < min) to = min;
    if (max && to > max) to = max;
    this.#focus = to;
    if (this.#anchor) this.#hover = to;
    if (monthStart(to) !== this.#view) { this.#view = monthStart(to); this.#renderCalendar(); this.#place(); } else this.#paintRange();
    this.#focusCell();
  }

  #gridKey(e: KeyboardEvent): void {
    const f = this.#focus;
    const first = this.#weekStart();
    const off = (weekday(f) - first + 7) % 7;
    const map: Record<string, () => string> = {
      ArrowLeft: () => addDays(f, -1), ArrowRight: () => addDays(f, 1),
      ArrowUp: () => addDays(f, -7), ArrowDown: () => addDays(f, 7),
      Home: () => addDays(f, -off), End: () => addDays(f, 6 - off),
      PageUp: () => addMonths(f, e.shiftKey ? -12 : -1), PageDown: () => addMonths(f, e.shiftKey ? 12 : 1),
    };
    if (map[e.key]) { e.preventDefault(); this.#moveFocus(map[e.key]()); return; }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!this.#outside(f)) this.#pick(f);
    }
  }

  #pick(d: string): void {
    if (this.single) { this.#set({ start: d, end: d }); this.#closePop(true); return; }
    if (!this.#anchor) {
      this.#anchor = d;
      this.#hover = d;
      this.#focus = d;
      this.#paintRange();
      this.#focusCell();
      return;
    }
    const [s, e] = this.#anchor <= d ? [this.#anchor, d] : [d, this.#anchor];
    this.#anchor = null;
    this.#set({ start: s, end: e });
    this.#closePop(true);
  }

  #set(v: DateRangeValue | null): void {
    const same = (v?.start ?? null) === (this.#value?.start ?? null) && (v?.end ?? null) === (this.#value?.end ?? null);
    this.#value = v;
    this.#update();
    if (!same) this.dispatchEvent(new CustomEvent<DateRangeChangeDetail>("cdoc-change", { bubbles: true, detail: { value: this.value } }));
  }
}
