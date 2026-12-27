import { test } from "@playwright/test";
import { expect, mount, open } from "./helpers";

// A fake page runtime with the parts of lm that lm.js uses.
test.beforeEach(async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const data = new Map<string, Map<string, unknown>>();
    const subs = new Map<string, Set<(r: unknown[]) => void>>();
    const coll = (name: string) => {
      if (!data.has(name)) { data.set(name, new Map()); subs.set(name, new Set()); }
      const m = data.get(name)!, s = subs.get(name)!;
      const all = () => [...m].map(([id, d]) => ({ id, data: d }));
      return {
        list: async () => all(),
        subscribe(cb: (r: unknown[]) => void) { s.add(cb); return () => s.delete(cb); },
        async set(id: string, d: unknown) { m.set(id, d); s.forEach((cb) => cb(all())); },
        async delete(id: string) { m.delete(id); s.forEach((cb) => cb(all())); },
      };
    };
    coll("notes").set("n1", { type: "h2", text: "Load-in", order: 1 });
    (window as any).lm = { ready: Promise.resolve(), canEdit: false, db: { collection: coll }, refs: {}, comments: { open: (p: unknown) => ((window as any).opened = p) } };
  });
});

test("bindText: the collection's blocks, read-only for viewers, comment anchors", async ({ page }) => {
  await mount(page, `<cdoc-text label="Notes"></cdoc-text>`);
  await page.evaluate(async () => {
    const { bindText } = await import("/ui/1.3.0/lm.js" as string);
    bindText("cdoc-text", "notes");
  });
  const c = page.locator("cdoc-text .cdoc-blk-content").first();
  await expect(c).toHaveText("Load-in");
  await expect(page.locator("cdoc-text")).toHaveAttribute("collection", "notes");
  await expect(c).not.toHaveAttribute("contenteditable", "true");
  await page.evaluate(() => (window as any).lm.db.collection("notes").set("n2", { type: "p", text: "Gate 3", order: 2 }));
  await expect(page.locator("cdoc-text .cdoc-blk-content")).toHaveText(["Load-in", "Gate 3"]);
});

test("recordStore writes through to the collection", async ({ page }) => {
  await mount(page, `<cdoc-text label="Notes"></cdoc-text>`);
  await page.evaluate(async () => {
    (window as any).lm.canEdit = true;
    const { recordStore } = await import("/ui/1.3.0/lm.js" as string);
    document.querySelector("cdoc-text")!.store = recordStore("notes");
  });
  await page.locator("cdoc-text .cdoc-blk-content").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- crew");
  await expect.poll(() => page.evaluate(async () => (await (window as any).lm.db.collection("notes").list()).map((r: any) => [r.data.type, r.data.text]).sort())).toEqual([["bullet", "crew"], ["h2", "Load-in"]]);
});

test("live: draws once per frame and waits while someone types", async ({ page }) => {
  await mount(page, `<div id="box"><input name="q"><button>b</button></div>`);
  await page.evaluate(async () => {
    const { live } = await import("/ui/1.3.0/lm.js" as string);
    (window as any).draws = 0;
    (window as any).draw = live(document.getElementById("box")!, () => (window as any).draws++);
  });
  await page.evaluate(() => { const d = (window as any).draw; d(); d(); d(); });
  await expect.poll(() => page.evaluate(() => (window as any).draws)).toBe(1);
  await page.locator("input").focus();
  await page.evaluate(() => (window as any).draw());
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => (window as any).draws)).toBe(1);
  await page.locator("button").focus();
  await expect.poll(() => page.evaluate(() => (window as any).draws)).toBe(2);
});

test("bindText: editable() decides, refresh() asks again; options pass through", async ({ page }) => {
  await mount(page, `<cdoc-text></cdoc-text>`);
  await page.evaluate(async () => {
    const w = window as any;
    w.lm.canEdit = true;
    w.accepted = true;
    const { bindText } = await import(new URL("/ui/1.3.0/lm.js", document.baseURI).href);
    w.binding = bindText("cdoc-text", "notes", { editable: () => !w.accepted, placeholder: "Terms", label: "Quote terms", empty: "No terms", collection: false, pickImage: false });
  });
  const el = page.locator("cdoc-text");
  const c = page.locator("cdoc-text .cdoc-blk-content").first();
  await expect(c).toHaveText("Load-in");
  await expect(c).not.toHaveAttribute("contenteditable", "true"); // an accepted quote stays locked though lm.canEdit
  await expect(el).toHaveAttribute("placeholder", "Terms");
  await expect(el).toHaveAttribute("aria-label", "Quote terms");
  await expect(el).toHaveAttribute("empty", "No terms");
  expect(await el.getAttribute("collection")).toBeNull();
  expect(await page.evaluate(() => (document.querySelector("cdoc-text") as any).pickImage)).toBeNull();
  await page.evaluate(() => { (window as any).accepted = false; (window as any).binding.refresh(); });
  await expect(c).toHaveAttribute("contenteditable", "true");
});
