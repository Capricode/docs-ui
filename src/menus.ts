// Menus with the popover attribute (.cdoc-menu): cdoc.css places them under
// their button with CSS anchor positioning; here they get an explicit anchor
// (for browsers without the implicit one), a fixed position where anchor
// positioning is missing, arrow-key movement between items, focus on the
// first item when opened from the keyboard, and they close after a choice.

const ITEM = ":scope > :is(button, a[href], label):not(:disabled, [aria-disabled='true'])";
const anchors = CSS.supports?.("position-area: block-end") ?? false;
const phone = matchMedia("(max-width: 760px)");
let n = 0;
let keyboard = false;
let lastInvoker: HTMLElement | null = null;

function place(menu: HTMLElement, invoker: HTMLElement): void {
  if (phone.matches) { menu.style.removeProperty("top"); menu.style.removeProperty("left"); return; }
  if (anchors) {
    let name = invoker.style.getPropertyValue("anchor-name");
    if (!name) { name = `--cdoc-anchor-${++n}`; invoker.style.setProperty("anchor-name", name); }
    menu.style.setProperty("position-anchor", name);
    return;
  }
  const r = invoker.getBoundingClientRect();
  Object.assign(menu.style, { inset: "auto", margin: "0", position: "fixed" });
  const w = menu.offsetWidth, h = menu.offsetHeight;
  const below = r.bottom + 4 + h <= innerHeight - 8 || r.top < h + 12;
  menu.style.top = `${Math.max(8, below ? r.bottom + 4 : r.top - h - 4)}px`;
  menu.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
}

export function watchMenus(): void {
  document.addEventListener("keydown", () => { keyboard = true; }, true);
  document.addEventListener("pointerdown", () => { keyboard = false; }, true);
  document.addEventListener("click", (e) => {
    const t = (e.target as Element | null)?.closest?.("[popovertarget]") as HTMLElement | null;
    if (t) lastInvoker = t;
    const item = (e.target as Element | null)?.closest?.(".cdoc-menu[popover] > :is(button, a)") as HTMLElement | null;
    if (item && !item.hasAttribute("data-keep-open") && !item.hasAttribute("popovertarget")) {
      const menu = item.parentElement as HTMLElement;
      queueMicrotask(() => { try { menu.hidePopover(); } catch { /* already closed */ } });
    }
  }, true);
  document.addEventListener("toggle", (e) => {
    const menu = e.target as HTMLElement;
    if (!(menu instanceof HTMLElement) || !menu.classList.contains("cdoc-menu")) return;
    if ((e as ToggleEvent).newState !== "open") return;
    const id = menu.id;
    const invoker = (lastInvoker?.getAttribute("popovertarget") === id ? lastInvoker : null)
      ?? (id ? document.querySelector<HTMLElement>(`[popovertarget="${CSS.escape(id)}"]`) : null);
    if (invoker) place(menu, invoker);
    if (keyboard) menu.querySelector<HTMLElement>(ITEM)?.focus();
  }, true);
  document.addEventListener("keydown", (e) => {
    const menu = (e.target as Element | null)?.closest?.(".cdoc-menu[popover]") as HTMLElement | null;
    if (!menu) return;
    const items = [...menu.querySelectorAll<HTMLElement>(ITEM)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    let to = -1;
    if (e.key === "ArrowDown") to = (i + 1) % items.length;
    else if (e.key === "ArrowUp") to = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = items.length - 1;
    if (to < 0 || !items.length) return;
    e.preventDefault();
    items[to].focus();
  });
}
