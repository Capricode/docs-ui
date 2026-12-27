# Changelog

All notable changes to cdoc. Versions follow semantic versioning; a released
version never changes (pages link `/ui/<version>/`).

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
