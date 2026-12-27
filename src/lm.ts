// lm.js: optional bridges between the cdoc components and the Capricode Docs
// page runtime (`lm`). Uses only its public API; nothing here is needed to
// use cdoc.js.
//
//   import { recordStore, live, bindText } from "/ui/1.3.0/lm.js";
//   text.store = recordStore("notes");            // or recordStore(lm.db.collection("notes"))
//   const draw = live(main, render);              // draw again, but not while someone types
//   lm.db.collection("tasks").subscribe(draw);
import type { TextRecord, TextStore } from "./text/editor";
import type { PresencePerson, TextPresenceAdapter } from "./text/presence";

interface LmRecord { id: string; data?: unknown }
interface LmCollection {
  list(): Promise<LmRecord[]>;
  subscribe(cb: (records: LmRecord[]) => void): (() => void) | void;
  set(id: string, data: unknown): Promise<unknown>;
  delete(id: string): Promise<unknown>;
}
interface Lm {
  ready?: Promise<unknown>;
  canEdit?: boolean;
  db: { collection(name: string): LmCollection };
  refs?: Record<string, { url?: string | null; missing?: boolean } | undefined> & { subscribe?: (cb: () => void) => () => void };
  files?: { pick?: (o: object) => Promise<{ key: string } | null> };
  presence?: {
    set(state: unknown): unknown;
    subscribe(cb: (people: PresencePerson[]) => void): (() => void) | void;
    onFollow?(cb: (person: PresencePerson | null) => void): (() => void) | void;
  };
}

function runtime(): Lm {
  const lm = (globalThis as { lm?: Lm }).lm;
  if (!lm?.db?.collection) throw new Error("cdoc lm.js: the page runtime (lm) isn't loaded on this page");
  return lm;
}

const toRecords = (recs: LmRecord[] | null | undefined): TextRecord[] =>
  (recs || []).filter((r) => r && r.data && typeof r.data === "object").map((r) => ({ id: r.id, data: r.data as TextRecord["data"] }));

/** A store for <cdoc-text> (or anything else with records): a collection of the doc's records. */
export function recordStore(collection: string | LmCollection): TextStore {
  const coll = typeof collection === "string" ? runtime().db.collection(collection) : collection;
  if (!coll || typeof coll.list !== "function") throw new Error("cdoc lm.js: recordStore takes a collection name or lm.db.collection(name)");
  return {
    async list() { await (globalThis as { lm?: Lm }).lm?.ready; return toRecords(await coll.list()); },
    subscribe(cb) { const off = coll.subscribe((recs) => cb(toRecords(recs))); return typeof off === "function" ? off : () => {}; },
    set: (id, data) => coll.set(id, data),
    delete: (id) => coll.delete(id),
  };
}

// ------------------------------------------------------------ presence
// lm.presence.set replaces the viewer's whole state. Several editors (each
// with its part) and the page's own things share it, so everything goes
// through one state object here, merged by key.
const shared: Record<string, unknown> = {};
let sendQueued = false;

function sendShared(): void {
  if (sendQueued) return;
  sendQueued = true;
  // One set per task, however many parts changed in it.
  queueMicrotask(() => {
    sendQueued = false;
    const p = (globalThis as { lm?: Lm }).lm?.presence;
    if (!p) return;
    void p.set(Object.keys(shared).length ? { ...shared } : null);
  });
}

/**
 * Sets one part of the viewer's presence state (lm.presence), keeping the
 * others: setPresence("cursor", { x, y }); null or undefined removes the part.
 * Pages that use lm.presence for their own things next to <cdoc-text> editors
 * should go through this (or presenceAdapter()), not lm.presence.set.
 */
export function setPresence(key: string, value: unknown): void {
  if (value == null) { if (!(key in shared)) return; delete shared[key]; }
  else shared[key] = value;
  sendShared();
}

/** The merged state as it was last given to lm.presence. */
export function presenceState(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(shared));
}

/**
 * lm.presence as an adapter that merges: set(patch) changes only the keys in
 * the patch. What bindText gives each <cdoc-text>; pages can use it too.
 */
let adapter: (TextPresenceAdapter & { set(patch: Record<string, unknown>): void }) | null = null;
export function presenceAdapter(): TextPresenceAdapter & { set(patch: Record<string, unknown>): void } {
  const p = runtime().presence;
  if (!p) throw new Error("cdoc lm.js: the page runtime has no lm.presence");
  // One for the page: the editors sharing it know which of them published last.
  if (adapter) return adapter;
  return adapter = {
    set(patch: Record<string, unknown>) { for (const [k, v] of Object.entries(patch || {})) setPresence(k, v); },
    subscribe: (cb) => p.subscribe(cb),
    onFollow: p.onFollow ? (cb) => p.onFollow!(cb) : undefined,
  };
}

const TEXTY = new Set(["text", "search", "email", "url", "tel", "password", "number", "date", "time", "datetime-local", "month", "week", ""]);

/**
 * Draw again on changes without wiping what someone is typing: returns a
 * function to call whenever data changes. It draws once per frame, and while
 * the focus is in a text field, a textarea or editable text inside `root`, it
 * waits until the focus leaves. After drawing, the field that had the focus
 * (found by its name or aria-label) gets it back.
 */
export function live(root: Element, draw: () => void): () => void {
  let pending = false, queued = false;
  const typing = () => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || !root.contains(a)) return false;
    if (a.isContentEditable) return true;
    if (a.tagName === "TEXTAREA") return true;
    return a.tagName === "INPUT" && TEXTY.has((a as HTMLInputElement).type);
  };
  const run = () => {
    if (typing()) { pending = true; return; }
    pending = false;
    const a = document.activeElement;
    const key = a && root.contains(a) ? a.getAttribute("name") || a.getAttribute("aria-label") : null;
    draw();
    if (key && document.activeElement !== a) root.querySelector<HTMLElement>(`[name="${CSS.escape(key)}"], [aria-label="${CSS.escape(key)}"]`)?.focus();
  };
  root.addEventListener("focusout", () => setTimeout(() => { if (pending) run(); }, 0));
  return () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; run(); });
  };
}

interface TextLike extends HTMLElement {
  store: TextStore | null;
  presence: TextPresenceAdapter | null;
  readOnly: boolean;
  placeholder: string;
  label: string;
  collection: string | null;
  pickImage: (() => Promise<{ key: string } | null | undefined>) | null;
  imageUrl: ((ref: string) => string | null | undefined) | null;
  refresh(): void;
}

/** Options of bindText. */
export interface BindTextOptions {
  /** Whether the text may be edited now (e.g. not once a quote is accepted). Default: the viewer may edit the doc (lm.canEdit). Call the returned binding's refresh() when the answer changes. */
  editable?: () => boolean;
  placeholder?: string;
  label?: string;
  /** Text shown when it is read-only and empty. */
  empty?: string;
  /** The collection named for comment anchors (default: the collection the blocks are in; false: no comments). */
  collection?: string | false;
  /** Image blocks: true (default) picks pictures from the doc's files with lm.files.pick; false turns them off; or your own function. */
  pickImage?: boolean | (() => Promise<{ key: string } | null | undefined>);
  /** The URL of a picture's reference; default from lm.refs. */
  imageUrl?: (ref: string) => string | null | undefined;
  /** Other people's carets (lm.presence through presenceAdapter()); false: none. Off with collection: false (editors are told apart by it). */
  presence?: boolean;
}

/** What bindText returns: call it (or stop()) to stop following, refresh() to look at editable() and the pictures again. */
export interface TextBinding {
  (): void;
  stop(): void;
  refresh(): void;
}

/**
 * Connects a <cdoc-text> to a collection of the doc: the store, comment
 * anchors (`collection` attribute), read-only unless `editable()` (default:
 * the viewer may edit), image blocks from the doc's files (lm.files.pick,
 * lm.refs). Returns a binding: call it to stop following the references,
 * `refresh()` to evaluate `editable()` again.
 */
export function bindText(el: Element | string, collectionName: string, opts: BindTextOptions = {}): TextBinding {
  const text = (typeof el === "string" ? document.querySelector(el) : el) as TextLike | null;
  if (!text || text.localName !== "cdoc-text") throw new Error("cdoc lm.js: bindText needs a <cdoc-text> element");
  if (opts.editable != null && typeof opts.editable !== "function") throw new Error("cdoc lm.js: bindText's editable must be a function () => boolean");
  const lm = runtime();
  if (opts.collection !== false) text.setAttribute("collection", opts.collection || collectionName);
  else text.removeAttribute("collection");
  if (opts.placeholder != null) text.setAttribute("placeholder", opts.placeholder);
  if (opts.label != null) text.setAttribute("label", opts.label);
  if (opts.empty != null) text.setAttribute("empty", opts.empty);
  if (typeof opts.pickImage === "function") text.pickImage = opts.pickImage;
  else if (opts.pickImage === false) text.pickImage = null;
  else if (lm.files?.pick) text.pickImage = () => lm.files!.pick!({ accept: "image" });
  text.imageUrl = opts.imageUrl ?? ((ref) => { const r = lm.refs?.[ref]; return r && !r.missing ? r.url ?? null : null; });
  // Read-only until the runtime says who's looking, so nothing is typed into a text that turns out to be locked.
  let ready = false;
  const editable = () => (opts.editable ? !!opts.editable() : lm.canEdit !== false);
  const refresh = () => { text.readOnly = !ready || !editable(); text.refresh(); };
  text.readOnly = true;
  text.store = recordStore(collectionName);
  // Presence tells editors apart by their collection attribute (so not with collection: false).
  if (opts.presence !== false && opts.collection !== false && lm.presence) text.presence = presenceAdapter();
  Promise.resolve(lm.ready).then(() => { ready = true; refresh(); });
  const off = lm.refs?.subscribe?.(() => text.refresh());
  const stop = () => { if (typeof off === "function") off(); if (opts.presence !== false) text.presence = null; };
  return Object.assign(() => stop(), { stop, refresh });
}
