// Properties set before the element was upgraded.
//
// Doc pages are classic scripts that often run before cdoc.js (a module)
// defines the elements: `el.store = …` then lands on the plain element as an
// own property that hides the class's setter. Take each one off and set it
// again through the setter (the "upgrade property" pattern). `props` in the
// order they should be applied (attributes before lists, lists before value).
export function upgradeProperties(el: HTMLElement, props: readonly string[]): void {
  for (const p of props) {
    if (!Object.prototype.hasOwnProperty.call(el, p)) continue;
    const v = (el as unknown as Record<string, unknown>)[p];
    delete (el as unknown as Record<string, unknown>)[p];
    (el as unknown as Record<string, unknown>)[p] = v;
  }
}
