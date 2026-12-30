import { test } from "@playwright/test";
import { expect, mount, open } from "./helpers";

const LIST = `<ul id="l" style="list-style:none;padding:0">${["a", "b", "c", "d"].map((id) =>
  `<li data-id="${id}" style="display:flex;align-items:center;height:40px"><button type="button" class="cdoc-handle" data-id="${id}" aria-label="Move ${id}"><svg class="cdoc-i" data-icon="grip"></svg></button>${id}</li>`).join("")}</ul>`;

async function setup(page: import("@playwright/test").Page) {
  await open(page);
  await mount(page, LIST);
  await page.evaluate(async () => {
    const { sortable } = await import(new URL("/ui/1.5.0/cdoc.js", document.baseURI).href);
    (window as any).moves = [];
    (window as any).s = sortable(document.getElementById("l"), { item: "li", onMove: (f: number, t: number) => (window as any).moves.push([f, t]) });
  });
}
const order = (page: import("@playwright/test").Page) => page.locator("#l li").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id).join(""));

test("dragging a handle moves the item and calls onMove once", async ({ page }) => {
  await setup(page);
  const h = page.locator('.cdoc-handle[data-id="a"]');
  const b = await h.boundingBox();
  await page.mouse.move(b!.x + 5, b!.y + 5);
  await page.mouse.down();
  await expect(page.locator("#l")).toHaveClass(/cdoc-sorting/);
  expect(await page.evaluate(() => (window as any).s.active)).toBe(true);
  const d = await page.locator('li[data-id="d"]').boundingBox();
  await page.mouse.move(b!.x + 5, d!.y + d!.height + 5, { steps: 8 });
  await page.mouse.up();
  expect(await order(page)).toBe("bcda");
  expect(await page.evaluate(() => (window as any).moves)).toEqual([[0, 3]]);
  await expect(page.locator(".cdoc-dragging")).toHaveCount(0);
});

test("Alt+arrows move by one, keep the focus and announce the place", async ({ page }) => {
  await setup(page);
  await page.locator('.cdoc-handle[data-id="c"]').focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await order(page)).toBe("acbd");
  await expect(page.locator('.cdoc-handle[data-id="c"]')).toBeFocused();
  await expect(page.locator("[aria-live].cdoc-sr-only")).toHaveText("Moved to place 2 of 4.");
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Alt+ArrowDown"); // at the end: nothing
  expect(await order(page)).toBe("abdc");
  expect(await page.evaluate(() => (window as any).moves)).toEqual([[2, 1], [1, 2], [2, 3]]);
});

test("moved and keepFocus", async ({ page }) => {
  await setup(page);
  const r = await page.evaluate(async () => {
    const { moved, keepFocus } = await import(new URL("/ui/1.5.0/cdoc.js", document.baseURI).href);
    const l = document.getElementById("l")!;
    (l.querySelector('.cdoc-handle[data-id="b"]') as HTMLElement).focus();
    keepFocus(l, ".cdoc-handle", () => { l.innerHTML = l.innerHTML; });
    return { moved: moved(["a", "b", "c"], 0, 2), focus: (document.activeElement as HTMLElement).dataset.id };
  });
  expect(r).toEqual({ moved: ["b", "c", "a"], focus: "b" });
});
