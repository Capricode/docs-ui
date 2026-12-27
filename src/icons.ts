// Icons. Doc pages run in a sandboxed frame with an opaque origin, where an
// external <use href="…/icons.svg#plus"> is blocked (cross-origin) and
// fetch() is not allowed. So the sprite is built into cdoc.js and put into
// the page once, the first time an icon is asked for:
//   <svg class="cdoc-i" data-icon="plus"></svg>
// is filled with <use href="#cdoc-icon-plus">, also for elements added later.
import appSprite from "./icons/app.svg?raw";
import ownSprite from "./icons/cdoc.svg?raw";

const symbols = (svg: string): string => (svg.match(/<symbol[\s\S]*?<\/symbol>/g) || []).join("");
const sprite = `<svg xmlns="http://www.w3.org/2000/svg">${symbols(appSprite)}${symbols(ownSprite)}</svg>`;

const PREFIX = "cdoc-icon-";
let injected = false;

function inject(): void {
  if (injected || !document.body) return;
  injected = true;
  const tpl = document.createElement("template");
  tpl.innerHTML = sprite.replace(/<!--[\s\S]*?-->/g, "").replace(/<symbol id="/g, `<symbol id="${PREFIX}`);
  const svg = tpl.content.querySelector("svg");
  if (!svg) return;
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("data-cdoc-sprite", "");
  svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  document.body.prepend(svg);
}

/** The names of the icons in the sprite. */
export const iconNames = (): string[] => [...sprite.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]);

function fill(svg: Element): void {
  const name = svg.getAttribute("data-icon");
  if (!name) return;
  const href = `#${PREFIX}${name}`;
  const use = svg.querySelector("use");
  if (use?.getAttribute("href") === href) return;
  inject();
  if (!svg.hasAttribute("viewBox")) svg.setAttribute("viewBox", "0 0 24 24");
  if (!svg.hasAttribute("aria-label") && !svg.hasAttribute("role")) svg.setAttribute("aria-hidden", "true");
  const u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  u.setAttribute("href", href);
  svg.replaceChildren(u);
}

/** An icon element: `icon("plus")`. */
export function icon(name: string, cls = "cdoc-i"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("data-icon", name);
  fill(svg);
  return svg;
}

export function watchIcons(): void {
  const scan = (root: ParentNode) => root.querySelectorAll("svg[data-icon]").forEach(fill);
  const start = () => {
    scan(document);
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "attributes") { fill(r.target as Element); continue; }
        for (const n of r.addedNodes) {
          if (n.nodeType !== 1) continue;
          const el = n as Element;
          if (el.matches("svg[data-icon]")) fill(el); else if (el.firstElementChild) scan(el);
        }
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-icon"] });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
}
