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
    const { bindText } = await import("/ui/1.6.0/lm.js" as string);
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
    const { recordStore } = await import("/ui/1.6.0/lm.js" as string);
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
    const { live } = await import("/ui/1.6.0/lm.js" as string);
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
    const { bindText } = await import(new URL("/ui/1.6.0/lm.js", document.baseURI).href);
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

test("bindQuery: autocomplete over lm.query, paged, labels of earlier values by id", async ({ page }) => {
  await mount(page, `<cdoc-combobox label="Equipment" value="00000000-0000-4000-8000-000000000003"></cdoc-combobox>`);
  await page.evaluate(async () => {
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const docs = [
      { id: id(1), title: "Sony FX6", fields: { type: "equipment", number: "1236" } },
      { id: id(2), title: "Tripod Sachtler", fields: { type: "equipment", number: "17" } },
      { id: id(3), title: "Kabeltrommel Müller", fields: { type: "equipment", number: "400" } },
      ...Array.from({ length: 60 }, (_, i) => ({ id: id(100 + i), title: `Cable ${i + 1}`, fields: { type: "equipment", number: String(500 + i) } })),
      { id: id(9), title: "Sony meeting", fields: { type: "note" } },
    ];
    (window as any).queries = [];
    (window as any).lm.query = async (q: any) => {
      (window as any).queries.push(q);
      const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      let r = docs.filter((d) => !q.where || d.fields.type === q.where["fields.type"]).filter((d) => !q.ids || q.ids.includes(d.id));
      if (q.search) r = r.filter((d) => fold(q.search).split(/\s+/).every((w) => (q.search_in || ["title"]).some((p: string) => fold(String(p === "title" ? d.title : (d.fields as any)[p.slice(7)] ?? "")).includes(w))));
      const page = Object.assign(r.slice(q.offset || 0, (q.offset || 0) + (q.limit || 200)), { total: r.length });
      return page;
    };
    const { bindQuery } = await import("/ui/1.6.0/lm.js" as string);
    bindQuery("cdoc-combobox", { query: { where: { "fields.type": "equipment" }, order_by: "title" }, searchIn: ["title", "fields.number"],
      option: (d: any) => ({ value: d.id, label: d.title, hint: `#${d.fields.number}` }) });
  });
  const input = page.getByRole("combobox", { name: "Equipment" });
  // The value chosen before gets its label by id.
  await expect.poll(() => page.evaluate(() => (window as any).queries.some((q: any) => q.ids))).toBe(true);
  await expect(input).toHaveValue("Kabeltrommel Müller");
  await input.click();
  await expect(page.getByRole("option").first()).toBeVisible();
  // Without text: the query's order; typed text: search and search_in, no order_by.
  let q = await page.evaluate(() => (window as any).queries.at(-1));
  expect([q.order_by, q.search, q.limit, q.offset]).toEqual(["title", undefined, 50, 0]);
  await input.fill("muller");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option").first()).toContainText("Kabeltrommel Müller");
  q = await page.evaluate(() => (window as any).queries.at(-1));
  expect([q.search, q.search_in, q.order_by]).toEqual(["muller", ["title", "fields.number"], undefined]);
  await input.fill("123");
  await expect(page.getByRole("option")).toHaveText([/Sony FX6/]); // number 1236
  await page.getByRole("option", { name: /Sony FX6/ }).click();
  await expect(page.locator("cdoc-combobox")).toHaveJSProperty("value", "00000000-0000-4000-8000-000000000001");
  // Paging: more than one page of cables loads as the list scrolls.
  await input.fill("cable");
  await expect.poll(() => page.evaluate(() => (window as any).queries.filter((x: any) => x.search === "cable").length)).toBeGreaterThan(0);
  await page.locator("cdoc-combobox [role=listbox]").evaluate((l) => l.scrollTo(0, l.scrollHeight));
  await expect.poll(() => page.evaluate(() => (window as any).queries.some((x: any) => x.search === "cable" && x.offset === 50))).toBe(true);
});
