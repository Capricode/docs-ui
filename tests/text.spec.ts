import { test, type Page } from "@playwright/test";
import { expect, mount, open } from "./helpers";

// A store in the page that logs every write and takes 80 ms per write, so
// writes to one block overlap if the element doesn't serialize them.
async function withStore(page: Page, text: string, attrs = ""): Promise<void> {
  await mount(page, `<cdoc-text label="Notes" ${attrs}></cdoc-text>`);
  await page.evaluate(async (initial) => {
    const { fromText } = await import("/ui/1.6.0/cdoc.js" as string);
    const recs = new Map<string, unknown>((fromText(initial) as unknown[]).map((d, i) => ["s" + i, d]));
    const subs = new Set<(r: unknown[]) => void>();
    const all = () => [...recs].map(([id, data]) => ({ id, data }));
    const busy = new Map<string, number>();
    const w = window as any;
    w.log = [];
    w.overlap = 0;
    const write = async (id: string, op: () => void, entry: unknown[]) => {
      w.log.push(entry);
      busy.set(id, (busy.get(id) ?? 0) + 1);
      if (busy.get(id)! > 1) w.overlap++;
      await new Promise((r) => setTimeout(r, 80));
      op();
      busy.set(id, busy.get(id)! - 1);
      subs.forEach((cb) => cb(all()));
    };
    w.store = {
      list: async () => all(),
      subscribe(cb: (r: unknown[]) => void) { subs.add(cb); return () => subs.delete(cb); },
      set: (id: string, data: any) => write(id, () => recs.set(id, data), ["set", id, data.type, data.text ?? ""]),
      delete: (id: string) => write(id, () => recs.delete(id), ["delete", id]),
      all,
    };
    document.querySelector("cdoc-text")!.store = w.store;
  }, text);
  await expect(page.locator("cdoc-text .cdoc-blk").first()).toBeVisible();
}

const blocks = (page: Page) => page.evaluate(() => (window as any).store.all().map((r: any) => [r.data.type, r.data.text ?? ""]).sort());
const settle = (page: Page) => page.waitForFunction(() => {
  const el = document.querySelector("cdoc-text")!;
  return el.records.every((r) => JSON.stringify(r.data) === JSON.stringify((window as any).store.all().find((x: any) => x.id === r.id)?.data));
});

test.beforeEach(async ({ page }) => { await open(page); });

test("shows the store's blocks in order", async ({ page }) => {
  await withStore(page, "# Briefing\nArrive at 7:00.\n- Two cameras\n[x] Truck booked");
  await expect(page.locator("cdoc-text .cdoc-blk")).toHaveCount(4);
  await expect(page.locator("cdoc-text .cdoc-blk").nth(0)).toHaveAttribute("data-type", "h1");
  await expect(page.locator("cdoc-text .cdoc-blk").nth(2)).toHaveAttribute("data-type", "bullet");
  await expect(page.locator("cdoc-text .cdoc-blk").nth(3)).toHaveAttribute("data-type", "todo");
  await expect(page.locator("cdoc-text .cdoc-blk-content").nth(1)).toHaveText("Arrive at 7:00.");
});

test("“- ” at the start turns a block into a bulleted list", async ({ page }) => {
  await withStore(page, "First");
  const first = page.locator("cdoc-text .cdoc-blk-content").first();
  await first.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- milk");
  const second = page.locator("cdoc-text .cdoc-blk").nth(1);
  await expect(second).toHaveAttribute("data-type", "bullet");
  await expect(second.locator(".cdoc-blk-content")).toHaveText("milk");
  await settle(page);
  expect(await blocks(page)).toEqual([["bullet", "milk"], ["p", "First"]]);
});

test("Enter splits a block at the caret", async ({ page }) => {
  await withStore(page, "Load-in gate 3");
  const first = page.locator("cdoc-text .cdoc-blk-content").first();
  await first.click();
  await page.keyboard.press("End");
  for (let i = 0; i < " gate 3".length; i++) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(page.locator("cdoc-text .cdoc-blk-content")).toHaveText(["Load-in", "gate 3"]);
  await settle(page);
  const order = await page.evaluate(() => document.querySelector("cdoc-text")!.records.map((r) => r.data.text));
  expect(order).toEqual(["Load-in", " gate 3"]); // the space stays with the text after the caret
  expect(await blocks(page)).toEqual([["p", " gate 3"], ["p", "Load-in"]]);
});

test("“/” opens the block menu; typing filters it, Enter turns the block", async ({ page }) => {
  await withStore(page, "Intro");
  await page.locator("cdoc-text .cdoc-blk-content").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const menu = page.locator(".cdoc-text-menu[role=listbox]");
  await expect(menu).toBeVisible();
  await expect(menu.locator(".cdoc-text-item").first()).toContainText("Text");
  await page.keyboard.type("quo");
  await expect(menu.locator(".cdoc-text-item .cdoc-text-label")).toHaveText(["Quote"]);
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(page.locator("cdoc-text .cdoc-blk").nth(1)).toHaveAttribute("data-type", "quote");
  await page.keyboard.type("Keep the ice clear");
  await settle(page);
  expect(await blocks(page)).toEqual([["p", "Intro"], ["quote", "Keep the ice clear"]]);
});

test("writes to one block go out one at a time and in order", async ({ page }) => {
  await withStore(page, "A");
  await page.locator("cdoc-text .cdoc-blk-content").first().click();
  await page.keyboard.press("End");
  // Typing writes later (400 ms); Enter and type changes write at once. Make
  // several immediate writes to the same block while earlier ones are in flight.
  await page.keyboard.type("b");
  await page.keyboard.press("Enter");
  await page.keyboard.type("# ");
  await page.keyboard.type("x");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace"); // empty heading → back to text
  await page.keyboard.type("- ");
  await page.keyboard.type("last");
  await settle(page);
  const { log, overlap } = await page.evaluate(() => ({ log: (window as any).log, overlap: (window as any).overlap }));
  expect(overlap).toBe(0);
  const second = log.filter((e: unknown[]) => e[1] !== "s0");
  expect(second.length).toBeGreaterThan(0);
  expect(second.at(-1).slice(2)).toEqual(["bullet", "last"]);
  expect(await blocks(page)).toEqual([["bullet", "last"], ["p", "Ab"]]);
});

test("changes from the store show up; cdoc-change tells the records", async ({ page }) => {
  await withStore(page, "One");
  await page.evaluate(() => {
    (window as any).changes = [];
    document.querySelector("cdoc-text")!.addEventListener("cdoc-change", (e) => (window as any).changes.push((e as CustomEvent).detail.records.length));
  });
  await page.evaluate(() => (window as any).store.set("s9", { type: "h2", text: "From someone else", order: 1e12 }));
  await expect(page.locator("cdoc-text .cdoc-blk-content")).toHaveText(["One", "From someone else"]);
  expect(await page.evaluate(() => (window as any).changes.at(-1))).toBe(2);
});

test("readonly shows the text without editing", async ({ page }) => {
  await withStore(page, "Payment within 30 days.", "readonly");
  const c = page.locator("cdoc-text .cdoc-blk-content").first();
  await expect(c).toHaveText("Payment within 30 days.");
  await expect(c).not.toHaveAttribute("contenteditable", "true");
});

test("empty text with a store shows the placeholder", async ({ page }) => {
  await withStore(page, "", 'placeholder="Write the briefing"');
  await expect(page.locator("cdoc-text .cdoc-blk-content").first()).toHaveAttribute("data-placeholder", /Write the briefing|Type/);
});

test("several changes to one block while a write is in flight: one write at a time, the latest wins", async ({ page }) => {
  await withStore(page, "start");
  await page.evaluate(() => {
    const el = document.querySelector("cdoc-text")!;
    el.change("s0", { text: "one" });
    el.change("s0", { text: "two" });
    el.change("s0", { text: "three" });
  });
  await settle(page);
  const { log, overlap } = await page.evaluate(() => ({ log: (window as any).log, overlap: (window as any).overlap }));
  expect(overlap).toBe(0);
  expect(log.map((e: unknown[]) => e[3])).toEqual(["one", "three"]); // "two" was replaced before it went out
  expect(await blocks(page)).toEqual([["p", "three"]]);
});

test("a block moves by dragging its handle", async ({ page }) => {
  await withStore(page, "One\nTwo\nThree");
  const blocks = page.locator("cdoc-text .cdoc-blk");
  await blocks.nth(2).hover();
  await page.locator("cdoc-text .cdoc-blk").nth(2).locator(".cdoc-blk-handle").dragTo(blocks.nth(0), { targetPosition: { x: 40, y: 2 } });
  await expect(page.locator("cdoc-text .cdoc-blk-content")).toHaveText(["Three", "One", "Two"]);
});

test("the bubble stays put: shown once the mouse is up, above the first line, steady", async ({ page }) => {
  await withStore(page, "A first paragraph with enough words to select\nA second one below it");
  const bubble = page.locator(".cdoc-text-bubble");
  const first = await page.locator("cdoc-text .cdoc-blk-content").first().boundingBox();
  const y = first!.y + first!.height / 2;
  await page.mouse.move(first!.x + 2, y);
  await page.mouse.down();
  await page.mouse.move(first!.x + 80, y, { steps: 4 });
  await page.mouse.move(first!.x + 200, y, { steps: 4 });
  await expect(bubble).toBeHidden(); // not while dragging
  await page.mouse.up();
  await expect(bubble).toBeVisible();
  const placed = (await bubble.boundingBox())!;
  if (first!.y > placed.height + 16) expect(placed.y + placed.height).toBeLessThanOrEqual(first!.y);
  await page.waitForTimeout(200);
  expect(await bubble.boundingBox()).toEqual(placed);
  await page.keyboard.press("ArrowRight");
  await expect(bubble).toBeHidden();
});
