# cdoc

Styles and web components for [Capricode Docs](https://docs.capricode.ch) doc
pages: the look of the app (tokens, type, controls, tables, dialogs) for the
pages a doc's code draws, and three components for what CSS can't do
(`<cdoc-combobox>`, `<cdoc-date-range>`, `<cdoc-text>`).

CSS first: most of a page is plain HTML with `cdoc-` classes. No framework,
no build step for the page, nothing to configure.

## Use it on a doc page

Capricode Docs serves every released version at `/ui/<version>/`:

```html
<link rel="stylesheet" href="/ui/1.6.0/cdoc.css">
<script type="module" src="/ui/1.6.0/cdoc.js"></script>

<body class="cdoc">
  <main class="cdoc-page">
    <header class="cdoc-head">
      <h1>Hockey Cup final</h1>
      <div class="cdoc-btns"><button class="cdoc-btn primary">Send quote</button></div>
    </header>
    <label class="cdoc-field"><span>Crew</span>
      <cdoc-combobox name="crew" multiple placeholder="Add people"></cdoc-combobox>
    </label>
  </main>
</body>
```

Pages link an exact version; a version never changes once released, so
browsers keep it. Everything a version needs (fonts, icons) sits next to it
with relative URLs.

### From a classic script

The doc frame is sandboxed and its base URL is `about:blank`, so a bare
`import("/ui/1.6.0/lm.js")` in a classic `<script>` fails ("Failed to
resolve module specifier"). Make the URL absolute first:

```js
const { bindText } = await import(new URL("/ui/1.6.0/lm.js", document.baseURI).href);
```

A `<script type="module">` with a static import works as it is:

```html
<script type="module">
  import { bindText } from "/ui/1.6.0/lm.js";
</script>
```

Classic scripts usually run before the cdoc.js module has defined the
elements. That's fine: properties set on an element before then
(`text.store = …`, `combobox.options = …`) are picked up when it upgrades.

## What's in dist/

| File | What |
| --- | --- |
| `cdoc.css` | Tokens, base, parts, utilities, print, in cascade layers (`cdoc.tokens`, `cdoc.base`, `cdoc.components`, `cdoc.utilities`), so the page's own unlayered CSS always wins. |
| `cdoc.js` | The three components, icons and menus. Loads as a module; defines the elements once (a second copy only warns). |
| `lm.js` | Optional bridges to the page runtime `lm`: `recordStore`, `live`, `bindText`, `bindQuery`. |
| `cdoc.d.ts` | Types of the elements, their events and both modules (`/// <reference path=".../cdoc.d.ts" />`). |
| `custom-elements.json` | Custom elements manifest (schema 2.1.0). |
| `vscode.html-custom-data.json` | Tags, attributes and class names for VS Code (`"html.customData"`). |
| `icons.svg` | The app's icon sprite (also built into cdoc.js). |
| `fonts/` | Schibsted Grotesk, variable, upright and italic, latin and latin-ext (woff2), with `OFL.txt`. |

## Look

- **Tokens** are the app's (`web/tokens.css` in Capricode Docs): semantic
  names like `--color-text`, `--color-accent`, `--space-3`, `--radius-sm`,
  plus a few for pages (`--cdoc-control`, `--cdoc-row`, `--cdoc-page-width`,
  `--color-success-text`, …). Override any of them on `:root`.
- **Light and dark** follow the system; `<html data-theme="dark">` or
  `"light"` fixes one. Native controls, scrollbars and selection follow too.
- **Density**: compact on desktop (13.5px text, 32px controls); on phones and
  touch screens (`(max-width: 760px), (pointer: coarse)`) 44px targets and
  16px inputs (no zoom on iPhone).
- **Type**: Schibsted Grotesk with a metric-adjusted fallback, so text
  doesn't jump when the font arrives.

### Parts

All classes start with `cdoc-`; short modifiers only apply together with
their part (`.cdoc-btn.primary`, `.cdoc-pill.ok`). The full list with
descriptions is in `vscode.html-custom-data.json` (and completes in VS Code).

- Page: `cdoc` (on `<body>`), `cdoc-page`, `cdoc-head`, `cdoc-section`, `cdoc-section-head`, `cdoc-label`
- Controls: `cdoc-btn` (`primary`, `danger`, `ghost`, `link`, `sm`, `icon`, `block`; `aria-busy` spinner), `cdoc-btns`, `cdoc-input`, `cdoc-field` (`.optional`), `cdoc-hint`, `cdoc-error`, `cdoc-form` (`cols`), `cdoc-affix`, `cdoc-check`, `cdoc-checks`, `cdoc-switch`, `cdoc-switch-row`, `cdoc-handle` (drag handle, `sortable`), `cdoc-seg`, `cdoc-tabs`, `cdoc-tabset` + `cdoc-tab-panels` (tabs with radios, no script)
- Data: `cdoc-table-wrap` (`--cdoc-table-height`), `cdoc-table` (`.num`, `.muted`, sticky head), `cdoc-pill` (`ok`, `warn`, `bad`, `info`, `plain`, `outline`), `cdoc-chips`/`cdoc-chip`, `cdoc-tag`, `cdoc-avatar`, `cdoc-avatars`, `cdoc-kpis`/`cdoc-kpi`, `cdoc-card`, `cdoc-facts`, `cdoc-list`/`cdoc-row`
- Layout: `cdoc-stack`, `cdoc-inline`, `cdoc-spacer`, `cdoc-grow`, `cdoc-cols`, `cdoc-sidebar`, `cdoc-board`/`cdoc-board-col`/`cdoc-board-card`
- Overlays: `cdoc-panel` (`sidePanel`), `cdoc-dialog` (centred; a bottom sheet on phones, above the on-screen keyboard; `formDialog`/`confirmDialog` make one in code), `cdoc-dialog-body`, `cdoc-menu` (a `popover`; an action sheet on phones), `cdoc-details`
- Feedback: `cdoc-empty`, `cdoc-notice` (`ok`, `warn`, `bad`, `conflict`)
- Utilities: `cdoc-muted`, `cdoc-faint`, `cdoc-danger`, `cdoc-num`, `cdoc-tnum`, `cdoc-right`, `cdoc-nowrap`, `cdoc-truncate`, `cdoc-sr-only`, `cdoc-hide-sm`, `cdoc-show-sm`, `cdoc-print-only`, `cdoc-no-print`

**Figures** are proportional everywhere, amounts included (right-aligned in
`.num` columns). Schibsted Grotesk's tabular figures also widen `.` `,` `:`
and `'`, so "CHF 6'718.40" would read with gaps. Where digits change in place
and mustn't jitter (a timer, a counter, a progress figure), opt in with
`cdoc-tnum`.

A scrolling `cdoc-table-wrap` or `cdoc-board` should be reachable by
keyboard: give it `tabindex="0" role="region" aria-label="…"`.

### Icons

```html
<svg class="cdoc-i" data-icon="plus"></svg>
```

cdoc.js fills these from its built-in copy of the sprite (also ones added
later). Doc pages run in a sandboxed frame where an external
`<use href="/ui/…/icons.svg#plus">` doesn't load, which is why the sprite
is inside the script. `icon("plus")` makes one in code; `iconNames()` lists them.

The sprite is the app's (`src/icons/app.svg`, synced from Capricode Docs)
plus a few of cdoc's own in the same style (`src/icons/cdoc.svg`): `printer`,
`calendar`, `phone`, `map-pin`, `mail`, `grip`. The demo shows them all.

### Menus

```html
<button class="cdoc-btn" popovertarget="more">Actions</button>
<div id="more" popover class="cdoc-menu">
  <button>Rename</button><button>Duplicate</button><hr><button class="danger">Delete</button>
</div>
```

Placed next to their button (CSS anchor positioning, or script where the
browser has none), arrow keys move between items, a click closes the menu
(`data-keep-open` on an item doesn't).

## Components

All three render into the light DOM (styled by cdoc.css, page CSS can reach
them) and the first two are form fields (`name`, `required`, `disabled`,
`FormData`, `form.reset()`, validity). Every class inside them starts with
`cdoc-` (`cdoc-cb-…`, `cdoc-dr-…`, `cdoc-text-…`, `cdoc-blk-…`), so a page's
own `.label` or `.check` rules don't reach in. `class="cdoc-text-compact"`
on a `<cdoc-text>` uses the smaller body size.

### `<cdoc-combobox>`

Pick one or several from a list with search.

```html
<cdoc-combobox name="crew" multiple creatable placeholder="Add people"></cdoc-combobox>
<script type="module">
  const cb = document.querySelector("cdoc-combobox");
  cb.options = [
    { value: "anna", label: "Anna Meier", hint: "Camera", group: "Crew" },
    { value: "tim", label: "Tim Keller", hint: "On holiday", group: "Crew", disabled: true },
  ];
  cb.addEventListener("cdoc-change", (e) => console.log(e.detail.value, e.detail.options));
</script>
```

- **Options** one of three ways: a fixed list (`options`, or `<option>`
  children); a live list (set `options` again on every change; the open
  list keeps the typed text, the highlight and its scroll); or a
  **search** function for lists too big to hand over:
  `cb.search = async (query, { signal, offset }) => options | { options, more }`.
  Search waits for a pause (`debounce`, 200 ms), aborts the call in flight
  (`signal`), shows "Loading…" only after 300 ms and keeps the last results
  meanwhile, shows errors in the list with a retry, waits for `min-chars`,
  and loads the next page at the end of the list when `more` is true.
- **Values without their option** (search, or a live option that went away):
  labels come from `selected` (`[{ value, label }]`) or `resolve(values)`
  (asked once per value); a value nobody knows stays, marked missing.
- Attributes: `multiple`, `creatable` (offers "Create “…”", sends
  `cdoc-create { text }`), `placeholder`, `name`, `required`, `disabled`,
  `debounce`, `min-chars`, `value` (initial; a JSON array or comma list with
  `multiple`), `label` (when there is no `<label>`).
- Properties: `value` (string, or array with `multiple`), `options`,
  `search`, `selected`, `resolve`, `selectedOptions`, `isOpen`; methods
  `focus()`, `clear()`, `show()`, `hide()`, `reload()`.
- Events: `cdoc-change { value, options }`, `cdoc-create { text }`,
  `cdoc-search { query }`.
- Options: `{ value, label, hint?, group?, disabled?, marked? }` (`marked` shows
  the hint as a warning, e.g. "Busy on Hockey Cup final").
- Keyboard: ↓/↑ (skipping disabled), Home/End, Page Up/Down, Enter picks,
  Escape closes (and drops typed text), Backspace in an empty field removes the last
  chip. ARIA combobox/listbox with a live region for result counts.

### `<cdoc-date-range>`

A range of days (or one day with `single`) in a month view.

```html
<label class="cdoc-field"><span>Event dates</span>
  <cdoc-date-range name="dates" start="2027-01-12" end="2027-01-14"></cdoc-date-range>
</label>
```

- `value` is `{ start, end }` with ISO dates (`"2027-01-12"`) or `null`;
  in a form `start/end` (or `start` with `single`).
- Attributes: `single`, `start`, `end`, `min`, `max`, `name`, `required`,
  `disabled`, `placeholder`, `label`. Property `presets`
  (`[{ label, value: { start, end } | () => … }]`); the defaults are Today,
  This week, Next 7 days (single: Today, Tomorrow, In a week).
- Its name comes from where it sits, like a native control: the element's
  `aria-labelledby` or `aria-label`, the `label` attribute, a `<label>` around
  it (or pointing at it), or the caption of the `.cdoc-field` it is in;
  "Dates" otherwise. The field is a combobox that opens a dialog; the dates
  it shows are its value and its description.
- Weeks start and dates are written as the page's language says
  (`<html lang="de-CH">`).
- Keyboard: ↓ opens, arrows move by day/week, Home/End to the week's ends,
  Page Up/Down by month (with Shift by year), Enter picks, Escape closes.
  On phones it opens as a bottom sheet.
- Event: `cdoc-change { value }`.

### `selectionBar`

A bar of your own (formatting, actions) by selected text, placed the way
`<cdoc-text>` places its bubble:

```js
import { selectionBar } from "/ui/1.6.0/cdoc.js";
const bar = selectionBar(document.querySelector("#bar"), {
  show: (range) => editor.contains(range.commonAncestorContainer),   // false: hidden; update buttons here
});
// bar.update() after changing the selection from code, bar.hide(), bar.destroy()
```

It appears once the selection is made (not while the mouse is still
dragging), above the selection's first line (below its last when there's no
room in the visible part of the frame), stays on that side while shown,
follows the text on scroll and hides while the text is out of sight. Clicks
on the bar keep the selection.

### `formDialog` and `confirmDialog`

cdoc's dialog made in code, for what needs a decision (making something new,
confirming what can't be undone), instead of `prompt()` and `confirm()`:

```js
import { formDialog, confirmDialog } from "/ui/1.6.0/cdoc.js";
const v = await formDialog({
  title: "New page", ok: "Create page",
  fields: [
    { key: "title", label: "Title", required: true, placeholder: "e.g. About us" },
    { key: "nav", label: "Show in the menu", type: "switch", value: true },
  ],
});
if (v) createPage(v.title, v.nav);               // null: cancelled

if (await confirmDialog({ title: "Delete “Home”?", ok: "Delete", danger: true })) …
```

Field types: `text` (default), `textarea`, `number`, `email`, `url`, `date`,
`select` (`options: [[value, label], …]`), `checkbox`, `switch`; `value`,
`required`, `placeholder`, `hint`. Content of your own goes in `body` (an
element), with `values()` merged into the result and `validate()` (false or
a message keeps the dialog open). `className` adds classes to the `<dialog>`. Labels: `ok`, `cancel`, `closeLabel`,
`missing(label)` for the message under an empty required field. `danger`
makes OK red, and in `confirmDialog` starts the focus on Cancel so Enter
doesn't delete.

Modal, Esc/✕/Cancel cancel, Enter in a line of text is OK. On phones it's a
bottom sheet that sits above the on-screen keyboard (the page runtime's
`--lm-keyboard`; plain `.cdoc-dialog`s too) and focuses its first field only
once it has slid in, without scrolling: iOS otherwise opens the keyboard
over the sheet.

### `sidePanel`

One panel beside the page for what's being set (a block, a slide, the
page), saved as it changes: no Cancel, no Done, ✕ or Esc only close it.

```js
import { sidePanel } from "/ui/1.6.0/cdoc.js";
const p = sidePanel({
  title: "Slide 3",
  fields: [{ key: "title", label: "Title", value: slide.title }, { key: "hidden", label: "Hidden", type: "switch" }],
  onChange(values, key) { save(values); },         // typing: 500 ms after the last key; anything else at once
  footer: [{ label: "Delete slide", danger: true, onClick: deleteSlide }],
});
p.update({ title: "From someone else" });          // a field being edited keeps its own
p.close();                                         // closeSidePanel(), currentSidePanel()
```

Fields as `formDialog`'s; content of your own in `body` (below them; the
panel's `body` element holds both). From 1100px wide it makes room beside
the page (a margin on `<body>`), below that it lies over the page's right
side, and on phones it's a bottom sheet: half height, full while a field has
the focus, above the on-screen keyboard, dragged down by its head to close.
One at a time: opening another replaces the first (what still waits is
saved). Under a bar of your own set `--cdoc-panel-top` to its height;
`<html>` has `.cdoc-panel-open` while it's open. `closeLabel`, `className`.

### `sortable`

A list reordered by its handles, dragged (mouse, touch, pen) or with Alt+↑ /
Alt+↓ on a focused handle:

```html
<ul id="steps">
  <li data-id="a"><button type="button" class="cdoc-handle" data-id="a" aria-label="Move Rigging"><svg class="cdoc-i" data-icon="grip"></svg></button> Rigging</li>
  …
</ul>
```
```js
import { sortable, moved, keepFocus } from "/ui/1.6.0/cdoc.js";
const s = sortable(document.querySelector("#steps"), {
  item: "li[data-id]",                         // handle: ".cdoc-handle" by default
  onMove(from, to) { save(moved(steps, from, to)); },
});
// redraw (not while s.active) with keepFocus(list, ".cdoc-handle", draw); s.destroy()
```

While dragging, the item moves in the DOM (`.cdoc-dragging`, the list
`.cdoc-sorting`) and the window scrolls along near its edges; `onMove` runs
once on release with the indexes among the items. `grid: true` for items in wrapping rows (thumbnails): placed by x and y in
reading order, Alt+←/→ move too. The click that ends a drag doesn't reach
the item. A keyboard move is said to
screen readers (`announce(place, count)` for your own words).

### `<cdoc-text>`

Rich text in blocks, the Note template's editor: headings, lists, to-dos,
quotes, callouts, code, dividers, images, tables; "/" menu, Markdown shortcuts
("- ", "1. ", "[] ", "# ", `**bold**`, …), formatting bubble, block menu,
drag to move, paste, a writing toolbar on touch screens.

It keeps one record per block in a store you give it:

```js
text.store = {
  list(),            // → [{ id, data }]  (or a promise)
  subscribe(cb),     // cb(records) on every change; returns an unsubscribe
  set(id, data),     // → promise
  delete(id),        // → promise
};
```

`data` is `{ type, text, order, indent?, checked?, ref? }` (`text` is inline
HTML), or a table (below). Writes to one block go out one at a time (a newer change waits for
the one in flight and replaces any queued one); typing writes after 400 ms.

- Attributes: `placeholder`, `label`, `empty` (text shown when read-only and
  empty), `readonly`, `collection` (the records' collection, for comments).
- Properties: `store`, `presence` (other people's carets, below), `pickImage` (`() => Promise<{ key }>`: turns on image
  blocks), `imageUrl` (`ref → url`), `readOnly`, `records`, `isEmpty`;
  methods `focus()`, `refresh()`, `flush()` (send waiting writes now).
- Events: `cdoc-change { records, empty }`, `cdoc-error { error, message }`.
- With the page runtime it uses `lm.ui` (toasts, writing mode, viewport) and
  `lm.comments` (comments on a block or a selection) when they're there.
  `fromText("# Title\n- item")` makes blocks from plain text.

#### Tables

"Table" in the "/" menu adds a 3×3 table; `|Name|Role|` and Enter in a
paragraph turns it into a table with that row. A table is one block:

```js
{
  type: "table", order,
  rows: { r7k2qa: { order: 1024 }, m3p9xd: { order: 2048 } },   // maps with orders, never arrays
  cols: { c4tz1b: { order: 1024, width: 220 }, h8wq0e: { order: 2048 } },   // width in px, when set
  cells: { "r7k2qa:c4tz1b": "Name", "m3p9xd:c4tz1b": "<b>Lea</b>" },   // "<row>:<col>" → inline HTML; missing = empty
  header: true,   // optional: the first row is a header row
}
```

- Each cell is a text box: inline formatting, the bubble and comments work
  there (no blocks inside). Tab and Shift+Tab go cell to cell (Tab in the
  last cell adds a row), Enter is a line break, arrows go row to row and
  out of the table at its edges; Backspace in the first cell of an empty
  table turns it back into a paragraph.
- Rows and columns: handles on hover (insert, move, delete), and in the
  focused cell a menu button (also Shift+F10 or the context-menu key; on
  touch screens the only one) with the row and column actions, "Header row",
  a comment on the cell and "Delete table". Drag a column border to set its
  width; double-click it to go back to the default.
- Paste: an HTML table (Excel, Google Sheets, the web) or tab-separated text
  with two columns or more becomes a table block; pasted into a cell, the
  cells fill the grid from there, adding rows and columns. Drag across cells
  (or Shift+click) to choose some: copy gives an HTML table and TSV, cut and
  Delete empty them.
- A cell edit writes the whole block (one write per block in flight, 400 ms
  after typing, as text blocks). A change from the store draws the table
  again without touching the cell you are typing in.
- Comments anchor at a cell: `data-lm-comment="<collection>/<id>/cells/<row>:<col>"`.
- Read-only and print show the table with borders and no handles; the header
  row repeats on every printed page. On a phone the table scrolls sideways
  inside its block.

#### Other people's carets (presence)

Give a `<cdoc-text>` a presence adapter and it shows where the others are in
it (a caret in their colour, their selection, their name for a moment) and
tells them where you are. The adapter has lm.presence's shape:

```js
text.presence = {
  set(patch),        // called with { cdocText: { collection, block, anchor, focus, cell?, empty? } } or { cdocText: null }
  subscribe(cb),     // cb([{ id, name, color, state, mine }]) on every change; returns an unsubscribe
  onFollow(cb),      // optional: cb(person) to keep their caret in view, cb(null) to stop
};
```

- The editor only ever sets its own key, `cdocText`, while your caret or
  selection is inside it (offsets in the block's text), and clears it when
  you leave, unless another editor has taken over meanwhile. So several
  editors on one page share one state, next to whatever else the page keeps
  in it, provided the adapter merges patches by key: lm.js
  `presenceAdapter()` does; `lm.presence` itself replaces the whole state.
- It shows the people whose `state.cdocText.collection` is its own
  `collection` attribute (required with presence; it warns without one).
  Carets in blocks it doesn't have (yet) wait until the block arrives.
  In a table, `cell` is `"<row>:<col>"` and the offsets are in that cell.
  Two empty editors each show a placeholder block of their own (unsaved,
  ids that differ): a part sent from one has `empty: true`, and the caret of
  someone whose block is unknown shows at the start of our placeholder
  while we have no records.
- Sends are throttled (at most one per 80 ms, the last always goes); carets
  follow edits, resizes and scrolling. No adapter: nothing changes.
- The layer doesn't take part in layout or pointer events, is hidden in
  print, and the name stays without fading when reduced motion is asked for.

With the page runtime, `bindText` wires this up (`presence: false` to turn it
off):

```js
import { bindText, setPresence } from "/ui/1.6.0/lm.js";

bindText("#briefing", "briefing");   // carets in the briefing
bindText("#terms", "terms");         // and in the terms, one shared state
setPresence("cursor", { x, y });     // the page's own part, kept alongside
```

`lm.presence.set` replaces the viewer's whole state, so pages that use
lm.presence for their own things as well must go through lm.js:
`setPresence(key, value)` (null removes the part) or `presenceAdapter().set({ key: value })`.
`presenceState()` returns the merged state as last sent.

### lm.js

```js
import { recordStore, live, bindText } from "/ui/1.6.0/lm.js";
// also: setPresence, presenceState, presenceAdapter (see "Other people's carets")

bindText("#notes", "notes");            // store, comments, read-only for viewers, images from the doc's files
text.store = recordStore("notes");      // or just the store
const draw = live(main, render);        // draw once per frame, never while someone types in main
lm.db.collection("tasks").subscribe(draw);
```

`bindText(el, collection, opts)` options, all optional:

| Option | |
| --- | --- |
| `editable: () => boolean` | Whether the text may be edited now. Default: the viewer may edit the doc (`lm.canEdit`). It stays read-only until `lm.ready`. |
| `placeholder`, `label`, `empty` | Passed to the element's attributes. |
| `collection: string \| false` | The collection named for comment anchors (default: the one the blocks are in); `false`: no comments. |
| `pickImage: boolean \| () => Promise<{ key }>` | Image blocks: `true` (default) picks from the doc's files with `lm.files.pick`, `false` turns them off, or your own picker. |
| `imageUrl: (ref) => url` | Default from `lm.refs`. |
| `presence: boolean` | Other people's carets through `lm.presence` (default `true`; off with `collection: false`). |

It returns a binding: `binding.refresh()` asks `editable()` again (call it
when the answer may have changed, e.g. after a quote's status changes);
`binding()` or `binding.stop()` stops following the references.

```js
const quote = lm.db.collection("quote");
const terms = bindText("#terms", "terms", { editable: () => quoteStatus() !== "accepted", placeholder: "Payment terms" });
quote.subscribe(() => terms.refresh());
```

### Autocomplete over docs: `bindQuery`

For lists too big to load whole (hundreds of people, thousands of items,
each a doc of its own), `bindQuery` lets a `<cdoc-combobox>` search
`lm.query` as the viewer types: every word must appear in one of
`searchIn` (case and accents ignored, any order), the best matches first;
without text, the query's own order. It pages as the list scrolls and
finds the labels of values chosen earlier by their ids.

```js
import { bindQuery } from "/ui/1.6.0/lm.js";

const pick = document.querySelector("#item");      // <cdoc-combobox id="item" placeholder="Equipment">
bindQuery(pick, {
  query: { where: { "fields.type": "equipment" }, order_by: "title" },
  searchIn: ["title", "fields.number", "fields.manufacturer"],
  option: (d) => ({ value: d.id, label: d.title, hint: `#${d.fields.number}`, group: d.fields.category }),
});
pick.addEventListener("cdoc-change", (e) => save(e.detail.value));
```

| Option | |
| --- | --- |
| `query` | `lm.query`'s query (`in`, `where`, `kind`, `depth`, `ids`, `templates`, `order_by`); `search`, `search_in`, `limit` and `offset` are added. |
| `searchIn: string[]` | Node paths searched (default `["title", "name"]`), e.g. `"fields.number"`; strings, numbers and lists of them. |
| `option: (doc) => option \| null` | The option of a doc (default `{ value: id, label: title }`); `null` leaves it out. |
| `limit` | Docs per page while scrolling (default 50). |
| `from: "query" \| "children"` | `lm.query` (default) or the doc's own children (`lm.children.query`). |

It returns a binding: `binding.reload()` searches again (after the docs
changed), `binding()` or `binding.stop()` lets go of the combobox. With
`multiple` and `creatable` it works the same; `cdoc-create` is still yours
to handle.

## Warnings

cdoc.js warns in the console, once per kind:

- always, for clear misuse: a typo of a known attribute (with "did you
  mean"), a value of the wrong type (`value` not an array with `multiple`,
  `options` not an array, `search` not a function, a store without `set`);
- in debug mode also any unknown attribute: `?cdoc-debug` in the page's URL
  or `globalThis.CDOC_DEBUG = true` before cdoc.js loads.

## Develop

Node 20 or newer.

```sh
npm ci
npx playwright install chromium
npm run build     # dist/
npm run serve     # http://localhost:4174/demo/ (dist/ at /ui/<version>/)
npm test          # Playwright: components, debug warnings, axe on the demo
```

- `src/css/` the stylesheet (one file per part, `index.css` the layer order),
  built into `dist/cdoc.css` by `scripts/build-css.mjs`.
- `src/` the components (TypeScript, built by Vite).
- `meta/components.json` and `meta/classes.json` are the one source of the
  documentation: `scripts/gen-meta.mjs` makes the custom elements manifest
  and the VS Code data from them (a test checks they list every attribute).
- `types/cdoc.d.ts` the hand-written types, copied to dist/.
- Tokens: `npm run sync-tokens -- <lm-files>/web/tokens.css [--icons <lm-files>/web/icons.svg]`
  writes `src/css/tokens.css` (and `public/icons.svg`); commit the result.

## Release

1. Bump `version` in `package.json`, add the changes to `CHANGELOG.md`.
2. `scripts/release.sh [path/to/lm-files]` builds and copies `dist/` into
   `<lm-files>/server/ui/<version>/` (defaults to `$LM_FILES` or
   `~/repos/lm-files`; refuses to overwrite a version that is there).
3. Commit and deploy lm-files; pages then link `/ui/<version>/`.

## Licence

MIT, © 2026 Capricode. Schibsted Grotesk: SIL Open Font License 1.1
(`dist/fonts/OFL.txt`).
