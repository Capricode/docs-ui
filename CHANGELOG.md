# Changelog

All notable changes to cdoc. Versions follow semantic versioning; a released
version never changes (pages link `/ui/<version>/`).

## 1.6.0 — 2026-12-30

- **`sidePanel({ title, fields, body, onChange, footer })`** (cdoc.js), class
  `cdoc-panel`: one panel beside the page for what's being set, saved as it
  changes (typing 500 ms after the last key). Room beside the page from
  1100px, over its right side below, a bottom sheet on phones (half height,
  full while typing, above the keyboard, dragged down to close). One at a
  time; `update()` keeps a field being edited. `closeSidePanel`,
  `currentSidePanel`.
- **`sortable` `grid: true`**: items in wrapping rows (thumbnails), placed by
  x and y, Alt+←/→ too. The click that ends a drag no longer reaches the
  item (in a grid or a list). Near its edges it scrolls the list's nearest
  scrolling box (not only the window).

## 1.5.0 — 2026-12-30

- **`formDialog({ title, fields, … })` and `confirmDialog({ title, danger, … })`**
  (cdoc.js): cdoc's dialog made in code instead of `prompt()` and
  `confirm()`: fields (text, textarea, number, email, url, date, select,
  checkbox, switch) with required checks, content of your own (`body`,
  `values`, `validate`), labels to translate. Resolve to the values or null,
  true or false.
- **`sortable(list, { item, handle, onMove })`, `moved`, `keepFocus`**
  (cdoc.js): reorder a list by its handles, dragged with mouse, touch or pen,
  or Alt+↑/↓ on a focused handle (said to screen readers). New class
  `cdoc-handle`, icon `grip`.
- **Fix**: on phones `.cdoc-dialog` (the bottom sheet) sits above the
  on-screen keyboard (`--lm-keyboard`, set by the page runtime); it covers
  the doc's frame without shrinking it, so a sheet with a focused field
  ended up behind the keyboard, on iOS out of sight. `formDialog` also waits
  for the sheet to slide in before focusing its first field.

## 1.4.0 — 2026-12-27

- **`bindQuery(combobox, { query, searchIn, option, limit, from })`**
  (lm.js): autocomplete over docs. The `<cdoc-combobox>` searches `lm.query`
  (`search` and `search_in`, Capricode Docs from 2026-12-27: every typed word
  in one of the fields, case and accents ignored, best matches first) as the
  viewer types, pages as the list scrolls (`more`), and finds the labels of
  values chosen before by id (`resolve`). Without text, the query's own
  order. `from: "children"` searches the doc's own children instead.

## 1.3.1 — 2026-12-27

- **Fix**: `<cdoc-text>` offers Comment (selection bubble, phone write bar,
  block and cell menus, ⌘⌥M) only where the viewer can comment: not when the
  runtime says `lm.comments.available` is false (view links, published
  pages, previews). Runtimes without the flag: as before.

## 1.3.0 — 2026-12-27

- **`selectionBar(el, { show, gap })`** (cdoc.js): a bar of the page's own by
  selected text, placed steadily: shown once the selection is made (not
  while the mouse is still dragging it), above the selection's first line
  from its non-empty line rects, below its last line only without room in
  the visible part of the frame (`lm.ui.viewport`), on that side while
  shown, following the text on scroll and hidden while it's out of sight.
  `show(range)` updates the buttons and returns false to hide;
  `update()`, `hide()`, `destroy()`.
- **Fix**: `<cdoc-text>`'s formatting bubble no longer jumps around. It
  followed every selection change while dragging and was placed by the
  range's bounding box, which a selection ending at the start of the next
  line stretches across the whole width; it now uses `selectionBar`.

## 1.2.0 — 2026-12-27

- **Tables in `<cdoc-text>`**: a block `{ type: "table", order, rows, cols,
  cells, header? }` (rows and columns are maps with fractional orders,
  cells keyed `"<rowId>:<colId>"` with inline HTML). "Table" in the "/"
  menu (3×3) and `|a|b|` + Enter; each cell a text box with inline
  formatting, Tab / Shift+Tab, arrows in and out, Enter for a line break;
  row and column handles and the focused cell's menu button (Shift+F10):
  insert, move, delete, "Header row"; column widths by dragging a border
  (double-click resets); paste of HTML tables and TSV as a table block or
  into the grid from a cell; copy of chosen cells as an HTML table and TSV;
  comments per cell (`…/cells/<row>:<col>`); read-only, print (header
  repeated on each page) and sideways scrolling on phones.
- **Presence**: in a table the part has `cell` (offsets in that cell) and
  carets draw inside cells. Empty editors: a part sent from the placeholder
  block says `empty: true`, and a caret in a block we don't know shows at
  the start of our own placeholder while we have no records (two empty
  editors each make up their own block id).
- Fixes: dragging a block by its handle (the handle's class had been
  renamed in 1.0.0, so drag never started); the placeholder of a lone empty
  block shows without focus again (same rename).
- Types: `CdocTextBlock` is `CdocTextTextBlock | CdocTextTableBlock`;
  `CdocTextPresencePart` has `cell?` and `empty?`.
- Demo: a crew table in the crew notes.

## 1.1.0 — 2026-12-27

- **Other people's carets in `<cdoc-text>`** (the Note template's presence,
  for several editors on one page): `el.presence = { set, subscribe,
  onFollow? }` shows the others' carets, selections and names in their
  colours in the editors of the same `collection`, and sends ours under
  the state key `cdocText` only (`{ collection, block, anchor, focus }`,
  throttled, cleared on leaving unless another editor took over).
  Following someone keeps their caret in view.
- **lm.js**: `bindText` wires `lm.presence` (option `presence: false`);
  `setPresence(key, value)`, `presenceState()` and `presenceAdapter()` merge
  the parts of the viewer's state (editors' and the page's own) into the one
  object lm.presence.set takes.
- Demo: two editors with a fake presence adapter, "Simulate typing" and
  "Follow Tim".

## 1.0.0 — 2026-12-27

First release.

- **cdoc.css**: the app's tokens (synced from Capricode Docs `web/tokens.css`),
  light and dark (system, or `data-theme`), compact on desktop and 44px
  targets / 16px inputs on phones and touch screens; base styles under
  `body.cdoc`; parts for pages, controls, forms, tabs, tables, pills, chips,
  avatars, KPIs, cards, facts, lists, layouts, boards, dialogs (bottom sheets
  on phones), menus (action sheets on phones), disclosures, empty states and
  notices; utilities and print styles; all in cascade layers so page CSS wins.
- **Schibsted Grotesk** self-hosted (variable, upright and italic, latin and
  latin-ext) with a metric-adjusted fallback.
- **`<cdoc-combobox>`**: fixed, live or searched options (debounce, abort,
  delayed loading, errors with retry, paging, min-chars), labels for values
  without options (`selected`, `resolve`, missing values kept and marked),
  single and multiple, create, groups, hints, disabled options, form field,
  keyboard and ARIA with a live region.
- **`<cdoc-date-range>`**: month view, presets, single days, min/max,
  keyboard, locale-aware weeks and dates, form field, bottom sheet on phones.
- **`<cdoc-text>`**: the Note template's block editor on any store
  (`list`, `subscribe`, `set`, `delete`) with one write per block at a time.
- **lm.js**: `recordStore`, `live`, `bindText` for the page runtime.
- Icons from the app's sprite (`<svg class="cdoc-i" data-icon="…">`), menus
  placed next to their button with keyboard support.
- Console warnings for misuse (always) and unknown attributes (`?cdoc-debug`).
- `cdoc.d.ts`, `custom-elements.json` and VS Code custom data, generated
  from one description of the components and classes.
- Properties set on an element before cdoc.js defines it (classic scripts
  run before the module) are applied when it upgrades.
- Every class inside the components is prefixed (`cdoc-cb-`, `cdoc-dr-`,
  `cdoc-text-`, `cdoc-blk-`), so page CSS with generic names doesn't reach in;
  `<cdoc-text class="cdoc-text-compact">` (was `.compact`).
- `bindText(el, collection, { editable, placeholder, label, empty,
  collection, pickImage, imageUrl })`, returning a binding with `refresh()`.
- Printing always uses the light palette, also in the dark theme.
- Proportional figures everywhere (Schibsted's tabular set also widens
  `.` `,` `:` `'`); `cdoc-tnum` opts in for timers and counters.
- `<cdoc-date-range>` takes its name from its label (like the combobox);
  the dates are its value and description.
- Icons `printer`, `calendar`, `phone`, `map-pin`, `mail` (cdoc's own,
  next to the app's sprite).
