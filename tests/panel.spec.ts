import { test, type Page } from "@playwright/test";
import { expect, open } from "./helpers";

const openPanel = (page: Page, extra = "") => page.evaluate((extra) => {
  (window as any).changes = [];
  (window as any).closes = 0;
  return import(new URL("/ui/1.6.0/cdoc.js", document.baseURI).href).then(({ sidePanel }) => {
    const opts = {
      title: "Slide 3",
      fields: [{ key: "title", label: "Title", value: "Intro" }, { key: "hidden", label: "Hidden", type: "switch" }, { key: "layout", label: "Layout", type: "select", options: [["a", "A"], ["b", "B"]] }],
      onChange: (v: unknown, k: string) => (window as any).changes.push([k, v]),
      onClose: () => (window as any).closes++,
      footer: [{ label: "Delete slide", danger: true, onClick: () => ((window as any).deleted = true) }],
      ...new Function(`return ({${extra}})`)(),
    };
    (window as any).p = sidePanel(opts);
  });
}, extra);
const changes = (page: Page) => page.evaluate(() => (window as any).changes);

test("fields save as they change: typing after a pause, switches at once, on close what waits", async ({ page }) => {
  await open(page);
  await openPanel(page);
  const p = page.locator(".cdoc-panel");
  await expect(p).toHaveClass(/open/);
  await expect(page.locator("html")).toHaveClass(/cdoc-panel-open/);
  await expect(p.getByRole("heading", { name: "Slide 3" })).toBeVisible();
  await p.getByLabel("Title").fill("Intro!");
  expect(await changes(page)).toEqual([]);
  await expect.poll(() => changes(page)).toEqual([["title", { title: "Intro!", hidden: false, layout: "a" }]]);
  await p.getByRole("switch", { name: "Hidden" }).check();
  expect((await changes(page)).at(-1)).toEqual(["hidden", { title: "Intro!", hidden: true, layout: "a" }]);
  // Typing, then a switch before the pause: the text is saved first.
  await p.getByLabel("Title").fill("Intro 2");
  await p.getByLabel("Layout").selectOption("b");
  expect((await changes(page)).slice(-2).map((c: [string]) => c[0])).toEqual(["title", "layout"]);
  // Typing, then Esc: saved on close.
  await p.getByLabel("Title").fill("Intro 3");
  await page.keyboard.press("Escape");
  expect((await changes(page)).at(-1)[1].title).toBe("Intro 3");
  expect(await page.evaluate(() => (window as any).closes)).toBe(1);
  await expect(page.locator("html")).not.toHaveClass(/cdoc-panel-open/);
  await expect(p).toBeHidden();
});

test("update keeps the field being edited; a second panel replaces the first; footer; ✕", async ({ page }) => {
  await open(page);
  await openPanel(page);
  const p = page.locator(".cdoc-panel");
  await p.getByLabel("Title").fill("Mine");
  await page.evaluate(() => (window as any).p.update({ title: "Theirs", hidden: true }, { title: "Slide 4" }));
  await expect(p.getByLabel("Title")).toHaveValue("Mine");
  await expect(p.getByRole("switch", { name: "Hidden" })).toBeChecked();
  await expect(p.getByRole("heading", { name: "Slide 4" })).toBeVisible();
  await p.getByRole("button", { name: "Delete slide" }).click();
  expect(await page.evaluate(() => (window as any).deleted)).toBe(true);

  await openPanel(page, `title: "Page", fields: [{ key: "slug", label: "Address" }]`);
  await expect(page.locator(".cdoc-panel")).toHaveCount(1);
  await expect(p.getByRole("heading", { name: "Page" })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/cdoc-panel-open/);
  await p.getByRole("button", { name: "Close" }).click();
  await expect(p).toBeHidden();
});

test("wide windows make room beside the page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page);
  await openPanel(page);
  const m = await page.evaluate(() => parseFloat(getComputedStyle(document.body).marginRight));
  expect(m).toBeGreaterThan(300);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

  test("a bottom sheet above the keyboard, closed by dragging its head down", async ({ page }) => {
    await open(page);
    await openPanel(page);
    const p = page.locator(".cdoc-panel");
    const box = () => p.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width) }; });
    await expect.poll(async () => (await box()).bottom).toBe(760);
    expect((await box()).w).toBe(390);
    await page.evaluate(() => document.documentElement.style.setProperty("--lm-keyboard", "300px"));
    await expect.poll(async () => (await box()).bottom).toBe(460);
    await page.evaluate(() => document.documentElement.style.removeProperty("--lm-keyboard"));
    const head = await p.locator(".cdoc-panel-head h2").boundingBox();
    await page.mouse.move(head!.x + 10, head!.y + 5);
    await page.mouse.down();
    await page.mouse.move(head!.x + 10, head!.y + 140, { steps: 5 });
    await page.mouse.up();
    await expect(p).toBeHidden();
    expect(await page.evaluate(() => (window as any).closes)).toBe(1);
  });
});
