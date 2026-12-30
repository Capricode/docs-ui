// cdoc __VERSION__: types of the cdoc UI package (cdoc.js and lm.js) for
// Capricode Docs doc pages. MIT licence.
//
// A page opts in with two comment lines at the top of its script:
//   // @ts-check
//   /// <reference types="/ui/__VERSION__/cdoc.d.ts" />
// (the page runtime's own types, `lm`, are at /ui/lm.d.ts). Then
// document.querySelector("cdoc-combobox") is a CdocCombobox and its events
// carry typed `detail`s.
//
// This file declares globals only (no imports or exports), so a reference
// line is enough.

/** An option of <cdoc-combobox>. */
interface CdocComboboxOption {
  value: string;
  label: string;
  /** Shown next to the label, muted (a role, or "busy on Hockey Cup final"). */
  hint?: string;
  /** Options with the same group are shown under its heading. */
  group?: string;
  disabled?: boolean;
  /** Draws attention to the option: its hint in the warning colour. */
  marked?: boolean;
  /** More words the filter matches (fixed and live lists). */
  keywords?: string;
  /** In events and selectedOptions: a selected value whose option isn't known. */
  missing?: boolean;
}
type CdocComboboxSearchResult = CdocComboboxOption[] | { options: CdocComboboxOption[]; more?: boolean };
type CdocComboboxSearch = (query: string, ctx: { signal: AbortSignal; offset: number }) => Promise<CdocComboboxSearchResult> | CdocComboboxSearchResult;
type CdocComboboxResolve = (values: string[]) => Promise<CdocComboboxOption[]> | CdocComboboxOption[];

interface CdocComboboxChangeDetail {
  /** A string, or string[] with `multiple`. */
  value: string | string[];
  /** The full option objects of the selection (unknown ones with `missing: true`). */
  options: CdocComboboxOption[];
}
interface CdocComboboxCreateDetail { text: string }
interface CdocComboboxSearchDetail { query: string }

/** <cdoc-combobox>: pick one or several from a list with search. A form field. */
interface CdocCombobox extends HTMLElement {
  /** A fixed list (filtered by the component); set it again on every change for a live list. */
  options: CdocComboboxOption[];
  /** The selected value, or values with `multiple`. */
  value: string | string[];
  /** Loads options per search: when the list opens and after typing pauses (`debounce`). Return `{ options, more: true }` to page. */
  search: CdocComboboxSearch | null;
  /** Labels of selected values that may not be among the options. */
  selected: CdocComboboxOption[];
  /** Asked once for the labels of values shown without an option. */
  resolve: CdocComboboxResolve | null;
  readonly selectedOptions: CdocComboboxOption[];
  multiple: boolean;
  creatable: boolean;
  disabled: boolean;
  required: boolean;
  name: string;
  placeholder: string;
  /** Milliseconds after the last key before `search` runs (default 200). */
  debounce: number;
  /** Characters needed before `search` runs (default 0). */
  minChars: number;
  readonly form: HTMLFormElement | null;
  readonly validity: ValidityState;
  readonly validationMessage: string;
  readonly willValidate: boolean;
  readonly isOpen: boolean;
  checkValidity(): boolean;
  reportValidity(): boolean;
  /** Removes every selected value (sends cdoc-change). */
  clear(): void;
  show(): void;
  hide(): void;
  /** Runs the current search again. */
  reload(): void;
  addEventListener<K extends keyof CdocComboboxEventMap>(type: K, listener: (this: CdocCombobox, ev: CdocComboboxEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof CdocComboboxEventMap>(type: K, listener: (this: CdocCombobox, ev: CdocComboboxEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
interface CdocComboboxEventMap extends HTMLElementEventMap {
  "cdoc-change": CustomEvent<CdocComboboxChangeDetail>;
  "cdoc-create": CustomEvent<CdocComboboxCreateDetail>;
  "cdoc-search": CustomEvent<CdocComboboxSearchDetail>;
}
declare var CdocCombobox: { prototype: CdocCombobox; new (): CdocCombobox };

/** ISO dates ("2027-01-12"); start <= end, equal with `single`. */
interface CdocDateRangeValue { start: string; end: string }
interface CdocDateRangePreset { label: string; value: CdocDateRangeValue | (() => CdocDateRangeValue) }
interface CdocDateRangeChangeDetail { value: CdocDateRangeValue | null }

/** <cdoc-date-range>: a from–to range (or one date with `single`) in a month view with presets. A form field ("start/end"). */
interface CdocDateRange extends HTMLElement {
  value: CdocDateRangeValue | null;
  readonly start: string | null;
  readonly end: string | null;
  /** Shortcuts beside the month (default: Today, This week, Next 7 days). */
  presets: CdocDateRangePreset[];
  single: boolean;
  min: string | null;
  max: string | null;
  disabled: boolean;
  required: boolean;
  name: string;
  placeholder: string;
  readonly form: HTMLFormElement | null;
  readonly validity: ValidityState;
  readonly validationMessage: string;
  readonly willValidate: boolean;
  readonly isOpen: boolean;
  checkValidity(): boolean;
  reportValidity(): boolean;
  show(): void;
  hide(): void;
  addEventListener<K extends keyof CdocDateRangeEventMap>(type: K, listener: (this: CdocDateRange, ev: CdocDateRangeEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof CdocDateRangeEventMap>(type: K, listener: (this: CdocDateRange, ev: CdocDateRangeEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
interface CdocDateRangeEventMap extends HTMLElementEventMap {
  "cdoc-change": CustomEvent<CdocDateRangeChangeDetail>;
}
declare var CdocDateRange: { prototype: CdocDateRange; new (): CdocDateRange };

/** One block of a <cdoc-text>. */
/** A text block (every type but "table"). */
interface CdocTextTextBlock {
  /** p, h1, h2, h3, bullet, numbered, todo, quote, callout, code, divider, image */
  type: "p" | "h1" | "h2" | "h3" | "bullet" | "numbered" | "todo" | "quote" | "callout" | "code" | "divider" | "image" | (string & {});
  /** Inline HTML (b, i, u, s, code, a, br, mark); plain text in code blocks. */
  text?: string;
  order?: number;
  /** 0–6 */
  indent?: number;
  /** To-dos */
  checked?: boolean;
  /** Image blocks: the picture's reference (pickImage's `key`). */
  ref?: string;
}
/**
 * A table block. Rows and columns are maps with fractional orders (like
 * blocks, never arrays); ids are short and random. A missing cell is empty.
 */
interface CdocTextTableBlock {
  type: "table";
  order?: number;
  rows: Record<string, { order: number }>;
  /** `width` in px when someone set it (dragging the border); otherwise the default. */
  cols: Record<string, { order: number; width?: number }>;
  /** "<rowId>:<colId>" → inline HTML (the text blocks' allow-list). */
  cells: Record<string, string>;
  /** The first row is a header row (a thead: repeated on printed pages). */
  header?: true;
  text?: undefined;
}
/** One record of a <cdoc-text>: a text block or a table block (tell them apart by `type === "table"`). */
type CdocTextBlock = CdocTextTextBlock | CdocTextTableBlock;
interface CdocTextRecord { id: string; data: CdocTextBlock }
/** Where a <cdoc-text> keeps its blocks; lm.js recordStore(collection) makes one from lm.db. */
interface CdocTextStore {
  list(): Promise<CdocTextRecord[]> | CdocTextRecord[];
  /** Called now or soon and on every change, with all records; may return an unsubscribe function. */
  subscribe(cb: (records: CdocTextRecord[]) => void): (() => void) | void;
  set(id: string, data: CdocTextBlock): Promise<unknown>;
  delete(id: string): Promise<unknown>;
}
interface CdocTextChangeDetail { records: CdocTextRecord[]; empty: boolean }
interface CdocTextErrorDetail { error: unknown; message: string }

/** <cdoc-text>: rich text in blocks (the Note template's editor). */
/** Someone on the doc, as lm.presence.subscribe gives them. */
interface CdocPresencePerson { id: string; name?: string; color?: string; state?: any; mine?: boolean }
/** A <cdoc-text>'s part of the viewer's presence state, under the key "cdocText" (offsets in the block's text, or in the cell's). */
interface CdocTextPresencePart {
  collection: string;
  block: string;
  anchor: number;
  focus: number;
  /** In a table block: the cell, "<rowId>:<colId>". */
  cell?: string;
  /** Sent from the placeholder block of an empty editor (an unsaved block whose id only this viewer knows); others draw it in their own empty editor. */
  empty?: true;
}
/** Where a <cdoc-text> sends its caret and gets everyone's (lm.presence's shape; lm.js presenceAdapter() merges). */
interface CdocTextPresence {
  /** Called with only the element's own key: { cdocText: part } while its caret is inside it, { cdocText: null } when it leaves. */
  set(patch: { cdocText: CdocTextPresencePart | null }): unknown;
  subscribe(cb: (people: CdocPresencePerson[]) => void): (() => void) | void;
  /** Following someone: their caret is kept in view; null stops. */
  onFollow?(cb: (person: CdocPresencePerson | null) => void): (() => void) | void;
}

interface CdocText extends HTMLElement {
  /** Other people's carets and selections, and ours to them. Needs the collection attribute. */
  presence: CdocTextPresence | null;
  store: CdocTextStore | null;
  /** Lets the user choose a picture; without it there is no Image block. */
  pickImage: (() => Promise<{ key: string } | null | undefined>) | null;
  /** The URL of a picture's reference (null when missing). */
  imageUrl: ((ref: string) => string | null | undefined) | null;
  readOnly: boolean;
  placeholder: string;
  label: string;
  /** Used for comment anchors (data-lm-comment) and lm.comments.open. */
  collection: string | null;
  readonly isEmpty: boolean;
  readonly records: CdocTextRecord[];
  /** Puts the caret at the end of the first block. */
  focus(): void;
  /** Draws again (after readonly, imageUrl or the pictures changed). */
  refresh(): void;
  /** Stores what is typed now instead of after the pause. */
  flush(): void;
  addEventListener<K extends keyof CdocTextEventMap>(type: K, listener: (this: CdocText, ev: CdocTextEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<K extends keyof CdocTextEventMap>(type: K, listener: (this: CdocText, ev: CdocTextEventMap[K]) => unknown, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}
interface CdocTextEventMap extends HTMLElementEventMap {
  "cdoc-change": CustomEvent<CdocTextChangeDetail>;
  "cdoc-error": CustomEvent<CdocTextErrorDetail>;
}
declare var CdocText: { prototype: CdocText; new (): CdocText };

interface HTMLElementTagNameMap {
  "cdoc-combobox": CdocCombobox;
  "cdoc-date-range": CdocDateRange;
  "cdoc-text": CdocText;
}

/** Turns on the console warnings of cdoc.js (also `?cdoc-debug` in the URL). */
declare var CDOC_DEBUG: boolean | undefined;

/** cdoc.js as a module (it also registers the elements when loaded with <script type="module">). */
declare module "*/cdoc.js" {
  export const version: string;
  export const CdocCombobox: { prototype: CdocCombobox; new (): CdocCombobox };
  export const CdocDateRange: { prototype: CdocDateRange; new (): CdocDateRange };
  export const CdocText: { prototype: CdocText; new (): CdocText };
  /** Blocks from plain text (one per line; "- ", "1. ", "[] ", "# " as in the shortcuts), with orders. */
  export function fromText(text: string): CdocTextBlock[];
  /** An icon element from the sprite. */
  export function icon(name: string, cls?: string): SVGSVGElement;
  export function iconNames(): string[];
  export function debugMode(): boolean;
  /** A bar of the page's own by selected text, placed steadily (the bubble of <cdoc-text>):
   *  shown once the selection is made, above its first line (below without room), kept on that
   *  side while shown, hidden while the text is out of sight. show(range) false hides it. */
  export function selectionBar(el: HTMLElement, opts?: { show?: (range: Range) => boolean | void; gap?: number }): { update(): void; hide(): void; destroy(): void };

  /** A field of formDialog. */
  export interface DialogField {
    /** The key of the value in the result. */
    key: string;
    label?: string;
    /** "text" by default. */
    type?: "text" | "textarea" | "number" | "email" | "url" | "date" | "select" | "checkbox" | "switch";
    /** Starting value (a boolean for checkbox and switch). */
    value?: string | number | boolean | null;
    required?: boolean;
    placeholder?: string;
    hint?: string;
    /** For "select": [value, label] pairs or { value, label }. */
    options?: ([string, string] | { value: string; label: string })[];
  }
  /** A dialog with fields (cdoc's .cdoc-dialog, a bottom sheet above the keyboard on phones) instead of
   *  prompt(): resolves to the values by key, or null when cancelled (Esc, ✕, Cancel). Required fields
   *  must be filled before OK; Enter in a line of text is OK. On phones the first field is focused once
   *  the sheet has slid in. body/values/validate: content of your own taking part. */
  export function formDialog(o: {
    title: string; text?: string; fields?: DialogField[];
    body?: HTMLElement; values?: () => Record<string, unknown>; validate?: () => boolean | string | void;
    ok?: string; cancel?: string; danger?: boolean; wide?: boolean; className?: string;
    focus?: HTMLElement | "ok" | "cancel" | "first"; closeLabel?: string; missing?: (label: string) => string;
  }): Promise<Record<string, unknown> | null>;
  /** A yes/no question instead of confirm(): true for OK. danger: red OK, focus starts on Cancel. */
  export function confirmDialog(o: { title: string; text?: string; ok?: string; cancel?: string; danger?: boolean; closeLabel?: string; className?: string }): Promise<boolean>;

  /** A list reordered by its handles (.cdoc-handle with the "grip" icon): dragged with mouse, touch or pen,
   *  or Alt+↑/↓ on a focused handle. onMove(from, to) once per move with indexes among the items; the
   *  item moves in the DOM meanwhile (.cdoc-dragging, the list .cdoc-sorting). active: while dragging. */
  export function sortable(list: HTMLElement, o: { item: string; handle?: string; onMove: (from: number, to: number) => void; grid?: boolean; announce?: (place: number, count: number) => string }): { readonly active: boolean; destroy(): void };
  /** A button in a side panel's footer. */
  export interface SidePanelButton { label: string; danger?: boolean; primary?: boolean; onClick?: () => void }
  /** An open side panel. update(): values from elsewhere (a field being edited keeps its own). */
  export interface SidePanel { readonly el: HTMLElement; readonly body: HTMLElement; values(): Record<string, unknown>; update(values: Record<string, unknown>, opts?: { title?: string }): void; close(): void }
  /** One panel beside the page for what's being set, saved as it changes (✕ or Esc only close it):
   *  room beside the page from 1100px, over its right side below, a bottom sheet on phones (above
   *  the keyboard, dragged down to close). onChange(values, key): typing 500 ms after the last key,
   *  else at once, and what still waits on close. One at a time. Under a bar: --cdoc-panel-top. */
  export function sidePanel(o: {
    title: string; text?: string; fields?: DialogField[]; body?: HTMLElement;
    onChange?: (values: Record<string, unknown>, key: string) => void; onClose?: () => void;
    footer?: SidePanelButton[]; closeLabel?: string; className?: string;
  }): SidePanel;
  export function closeSidePanel(): void;
  export function currentSidePanel(): SidePanel | null;
  /** A copy of the list with one element moved (onMove's from, to). */
  export function moved<T>(list: readonly T[], from: number, to: number): T[];
  /** Runs draw() and puts the focus back on the handle that had it (by its data-id). */
  export function keepFocus(list: HTMLElement, handle: string, draw: () => void): void;
}

/** lm.js: optional bridges between the components and the page runtime (lm). */
declare module "*/lm.js" {
  /** A store for <cdoc-text>: a collection of the doc's records (a name or lm.db.collection(name)). */
  export function recordStore(collection: string | { list(): Promise<{ id: string; data?: unknown }[]>; subscribe(cb: (records: { id: string; data?: unknown }[]) => void): unknown; set(id: string, data: unknown): Promise<unknown>; delete(id: string): Promise<unknown> }): CdocTextStore;
  /** Returns a function to call on every change: draws once per frame, but waits while the focus is in a text field inside root. */
  export function live(root: Element, draw: () => void): () => void;
  /** Sets one part of the viewer's lm.presence state, keeping the others (null removes it). */
  export function setPresence(key: string, value: unknown): void;
  /** The merged presence state as last given to lm.presence. */
  export function presenceState(): Record<string, unknown>;
  /** lm.presence as an adapter that merges patches by key (one per page; what bindText gives each editor). */
  export function presenceAdapter(): CdocTextPresence & { set(patch: Record<string, unknown>): void };
  export interface BindTextOptions {
    /** Whether the text may be edited now (e.g. not once a quote is accepted). Default: the viewer may edit the doc (lm.canEdit). Call the binding's refresh() when the answer changes. */
    editable?: () => boolean;
    placeholder?: string;
    label?: string;
    /** Text shown when it is read-only and empty. */
    empty?: string;
    /** The collection named for comment anchors (default: collectionName; false: no comments). */
    collection?: string | false;
    /** Image blocks: true (default) picks from the doc's files with lm.files.pick, false turns them off, or your own picker. */
    pickImage?: boolean | (() => Promise<{ key: string } | null | undefined>);
    /** Other people's carets through lm.presence (default true; off with collection: false). */
    presence?: boolean;
    /** The URL of a picture's reference; default from lm.refs. */
    imageUrl?: (ref: string) => string | null | undefined;
  }
  /** Call it (or stop()) to stop following the references; refresh() evaluates editable() again and redraws. */
  export interface TextBinding {
    (): void;
    stop(): void;
    refresh(): void;
  }
  /** Connects a <cdoc-text> to a collection: store, comment anchors, read-only unless editable() (default: lm.canEdit), image blocks from the doc's files. */
  export function bindText(el: Element | string, collectionName: string, opts?: BindTextOptions): TextBinding;
  /** A doc as lm.query finds it (lm.children.query: a node). */
  export interface QueryDoc { id: string; title?: string; name?: string; fields?: Record<string, any>; parent?: { id: string; title: string } | null; [key: string]: unknown }
  export interface BindQueryOptions {
    /** lm.query's query (in, where, kind, depth, ids, templates, order_by); bindQuery adds search, search_in, limit and offset. With from: "children", lm.children's (kind, where, order_by). */
    query?: Record<string, unknown>;
    /** Searched node paths (default ["title", "name"]), e.g. "fields.number"; at most 16. */
    searchIn?: string[];
    /** A doc → its option (default { value: id, label: title }); null leaves it out. */
    option?: (doc: QueryDoc) => CdocComboboxOption | null | undefined;
    /** Docs per page while scrolling (default 50, at most 1000). */
    limit?: number;
    /** "query" (lm.query, default: docs below `in`) or "children" (the doc's own children). */
    from?: "query" | "children";
  }
  /** Call it (or stop()) to let go of the combobox; reload() searches again. */
  export interface QueryBinding {
    (): void;
    stop(): void;
    reload(): void;
  }
  /** Autocomplete over docs: the <cdoc-combobox> searches lm.query (every typed word in one of searchIn, case and accents ignored, best first), pages as the list scrolls, and finds the labels of values chosen before by id. */
  export function bindQuery(el: Element | string, opts?: BindQueryOptions): QueryBinding;
}
