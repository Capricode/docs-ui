// Development warnings: each one once per page, in the console.
//
// Clear misuse (a value of the wrong type, an attribute that is a typo of a
// known one) always warns, on its first occurrence. Everything else (any
// unknown attribute) only in debug mode: `?cdoc-debug` in the page's URL, or
// `globalThis.CDOC_DEBUG = true` before the components connect.

const seen = new Set<string>();

export function debugMode(): boolean {
  const g = globalThis as { CDOC_DEBUG?: unknown };
  if (g.CDOC_DEBUG === true) return true;
  try { return /[?&]cdoc-debug(?:[=&]|$)/.test(location.search); } catch { return false; }
}

/** Warn once for `key`; `always` for clear misuse, otherwise only in debug mode. */
export function warn(key: string, message: string, always = false): void {
  if (seen.has(key) || (!always && !debugMode())) return;
  seen.add(key);
  console.warn(message);
}

// Attributes every element may carry.
const GLOBAL = new Set([
  "id", "class", "style", "slot", "title", "hidden", "tabindex", "lang", "dir", "role", "part", "exportparts", "is",
  "inert", "autofocus", "accesskey", "translate", "spellcheck", "enterkeyhint", "inputmode", "autocapitalize",
  "popover", "nonce", "form", "draggable", "contenteditable", "itemprop", "itemscope", "itemtype", "itemid", "itemref",
]);

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

/** The known name closest to `name`, if it is close enough to be a typo. */
export function suggest(name: string, known: readonly string[]): string | null {
  let best: string | null = null, score = Infinity;
  for (const k of known) {
    const s = k.startsWith(name) || name.startsWith(k) ? Math.abs(k.length - name.length) * 0.5 : distance(name, k);
    if (s < score) { score = s; best = k; }
  }
  return best && score <= Math.max(2, Math.floor(best.length / 3)) ? best : null;
}

/** Warn about attributes the element doesn't know (with a "did you mean"). */
export function checkAttributes(el: Element, known: readonly string[]): void {
  const tag = el.localName;
  for (const name of el.getAttributeNames()) {
    if (known.includes(name) || GLOBAL.has(name) || /^(aria-|data-|on)/.test(name)) continue;
    const s = suggest(name, known);
    warn(`${tag}@${name}`, `${tag}: unknown attribute "${name}"${s ? ` (did you mean "${s}"?)` : ""}. Known: ${known.join(", ")}.`, !!s);
  }
}

export const typeOf = (v: unknown): string => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
