// cdoc.js: the web components of the cdoc UI package for Capricode Docs doc
// pages. Import it once (it registers the elements); style comes from
// cdoc.css, which every component needs.
//
//   <link rel="stylesheet" href="/ui/1.6.0/cdoc.css">
//   <script type="module" src="/ui/1.6.0/cdoc.js"></script>
import { CdocCombobox } from "./combobox";
import { CdocDateRange } from "./date-range";
import { CdocText } from "./text/editor";
import { fromText } from "./text/html";
import { icon, iconNames, watchIcons } from "./icons";
import { watchMenus } from "./menus";
import { debugMode } from "./debug";
import { selectionBar } from "./selection-bar";
import { formDialog, confirmDialog } from "./dialog";
import { sortable, moved, keepFocus } from "./sortable";
import { sidePanel, closeSidePanel, currentSidePanel } from "./panel";

export { CdocCombobox, CdocDateRange, CdocText, fromText, icon, iconNames, debugMode, selectionBar, formDialog, confirmDialog, sortable, moved, keepFocus, sidePanel, closeSidePanel, currentSidePanel };
export type { SidePanel, SidePanelOptions, SidePanelButton } from "./panel";
export type { DialogField, DialogFieldType, FormDialogOptions, ConfirmDialogOptions } from "./dialog";
export type { Sortable, SortableOptions } from "./sortable";
export type { SelectionBar, SelectionBarOptions } from "./selection-bar";
export type { ComboboxOption, ComboboxSearch, ComboboxResolve, ComboboxChangeDetail, ComboboxCreateDetail, ComboboxSearchDetail } from "./combobox";
export type { DateRangeValue, DateRangePreset, DateRangeChangeDetail } from "./date-range";
export type { TextBlock, TextRecord, TextStore, TextChangeDetail } from "./text/editor";
export type { TextPresenceAdapter, TextPresencePart, PresencePerson } from "./text/presence";
export type { TableBlock, TableData } from "./text/table";

export const version = __CDOC_VERSION__;

const define = (name: string, cls: CustomElementConstructor) => {
  const have = customElements.get(name);
  if (!have) customElements.define(name, cls);
  else if (have !== cls) console.warn(`cdoc: <${name}> is already defined by another script (two versions of cdoc.js on one page?); keeping the first.`);
};

const g = globalThis as { __cdoc?: string };
if (g.__cdoc && g.__cdoc !== version) console.warn(`cdoc: cdoc.js ${version} loaded after ${g.__cdoc}; link one version per page.`);
if (!g.__cdoc) {
  g.__cdoc = version;
  define("cdoc-combobox", CdocCombobox);
  define("cdoc-date-range", CdocDateRange);
  define("cdoc-text", CdocText);
  watchIcons();
  watchMenus();
  if (debugMode()) console.info(`cdoc ${version}: debug warnings on`);
}
