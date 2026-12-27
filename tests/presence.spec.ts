import { test, type Page } from "@playwright/test";
import { expect, mount, open } from "./helpers";

// Two editors on one page and a fake presence adapter (lm.presence's shape).
async function setup(page: Page, { adapter = true, spacer = 0 } = {}): Promise<void> {
  await mount(page, `${spacer ? `<div style="height:${spacer}px"></div>` : ""}
    <cdoc-text id="notes" collection="notes" label="Notes"></cdoc-text>
    <p id="out" tabindex="-1">Outside</p>
    <cdoc-text id="terms" collection="terms" label="Terms"></cdoc-text>`);
  await page.evaluate(({ adapter }) => {
    const w = window as any;
    const store = (recs: [string, string][]) => ({
      list: async () => recs.map(([id, text], i) => ({ id, data: { type: "p", text, order: i + 1 } })),
      subscribe: () => () => {}, set: async () => {}, delete: async () => {},
    });
    const subs = new Set<(l: unknown[]) => void>(), follows = new Set<(p: unknown) => void>();
    w.sets = [];
    w.fake = {
      set(patch: unknown) { w.sets.push(JSON.parse(JSON.stringify(patch))); },
      subscribe(cb: (l: unknown[]) => void) { subs.add(cb); return () => subs.delete(cb); },
      onFollow(cb: (p: unknown) => void) { follows.add(cb); return () => follows.delete(cb); },
      emit(list: unknown[]) { w.people = list; subs.forEach((cb) => cb(list)); },
      follow(p: unknown) { follows.forEach((cb) => cb(p)); },
    };
    const notes = document.getElementById("notes") as any, terms = document.getElementById("terms") as any;
    notes.store = store([["a", "Load-in through gate 3, then the trucks."], ["b", "Second block"]]);
    terms.store = store([["t1", "Payment within 30 days."]]);
    if (adapter) { notes.presence = w.fake; terms.presence = w.fake; }
  }, { adapter });
  await expect(page.locator("#notes .cdoc-blk-content").first()).toHaveText(/Load-in/);
}

const ANA = { id: "ana", name: "Ana", color: "#0f766e", state: { cdocText: { collection: "notes", block: "a", anchor: 5, focus: 5 } } };
const BEN = { id: "ben", name: "Ben", color: "#9333ea", state: { cdocText: { collection: "terms", block: "t1", anchor: 0, focus: 7 } } };
const GHOST = { id: "cleo", name: "Cleo", color: "#c2410c", state: { cdocText: { collection: "notes", block: "not-yet", anchor: 0, focus: 0 } } };
const ME = { id: "me", name: "Me", mine: true, state: { cdocText: { collection: "notes", block: "a", anchor: 1, focus: 1 } } };
const PAGE_ONLY = { id: "dan", name: "Dan", color: "#1d4ed8", state: { cursor: { x: 1 } } };

test.beforeEach(async ({ page }) => { await open(page); });

test("carets show in the editor of their collection, at their offset; others are ignored", async ({ page }) => {
  await setup(page);
  await page.evaluate((list) => (window as any).fake.emit(list), [ANA, BEN, GHOST, ME, PAGE_ONLY]);
  await expect(page.locator("#notes .cdoc-text-who")).toHaveCount(1);
  await expect(page.locator("#terms .cdoc-text-who")).toHaveCount(1);
  await expect(page.locator("#notes .cdoc-text-who")).toHaveAttribute("data-person", "ana");
  await expect(page.locator("#notes .cdoc-text-who-name")).toHaveText("Ana");
  // The bar sits where offset 5 of block a is.
  const { bar, caret } = await page.evaluate(() => {
    const c = document.querySelector('#notes .cdoc-blk[data-id="a"] .cdoc-blk-content')!;
    const t = c.firstChild!;
    const r = document.createRange(); r.setStart(t, 5); r.collapse(true);
    const box = r.getClientRects()[0];
    const b = document.querySelector("#notes .cdoc-text-who-bar")!.getBoundingClientRect();
    return { bar: { x: b.left + b.width / 2, y: b.top, h: b.height }, caret: { x: box.left, y: box.top, h: box.height } };
  });
  expect(Math.abs(bar.x - caret.x)).toBeLessThan(1.5);
  expect(Math.abs(bar.y - caret.y)).toBeLessThan(1.5);
  expect(bar.h).toBeGreaterThan(10);
  expect(await page.locator("#notes .cdoc-text-who").evaluate((el) => getComputedStyle(el).getPropertyValue("--cdoc-who").trim())).toBe("#0f766e");
  // Cleo's block arrives: her caret shows.
  await page.evaluate(() => (document.getElementById("notes") as any).insertAfter("b", { text: "" }));
  const id = await page.evaluate(() => (document.getElementById("notes") as any).records.at(-1).id);
  await page.evaluate(([list, id]) => (window as any).fake.emit((list as any[]).map((p) => p.id === "cleo" ? { ...p, state: { cdocText: { ...p.state.cdocText, block: id } } } : p)), [[ANA, GHOST], id] as const);
  await expect(page.locator("#notes .cdoc-text-who")).toHaveCount(2);
  // People who leave go.
  await page.evaluate(() => (window as any).fake.emit([]));
  await expect(page.locator("cdoc-text .cdoc-text-who")).toHaveCount(0);
});

test("a selection draws a box per line in the person's colour; the caret follows edits", async ({ page }) => {
  await setup(page);
  await page.evaluate((b) => (window as any).fake.emit([b]), BEN);
  const sel = page.locator("#terms .cdoc-text-who-sel");
  await expect(sel).toHaveCount(1);
  const w = await sel.evaluate((el) => el.getBoundingClientRect().width);
  const expected = await page.evaluate(() => { const c = document.querySelector("#terms .cdoc-blk-content")!; const r = document.createRange(); r.setStart(c.firstChild!, 0); r.setEnd(c.firstChild!, 7); return r.getBoundingClientRect().width; });
  expect(Math.abs(w - expected)).toBeLessThan(1.5);
  expect(await sel.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/color\(srgb|rgba|oklab/);
  // Text typed before their caret moves it.
  await page.evaluate((a) => (window as any).fake.emit([a]), ANA);
  const before = await page.locator("#notes .cdoc-text-who-bar").evaluate((el) => el.getBoundingClientRect().left);
  await page.locator("#notes .cdoc-blk-content").first().click();
  await page.keyboard.press("Home");
  await page.keyboard.type("XXXX");
  // Offset 5 is now inside "XXXXLoad-in…": the bar moves to it as the text changes under it.
  await expect.poll(() => page.evaluate(() => {
    const c = document.querySelector('#notes .cdoc-blk[data-id="a"] .cdoc-blk-content')!;
    const r = document.createRange(); r.setStart(c.firstChild!, 5); r.collapse(true);
    const b = document.querySelector("#notes .cdoc-text-who-bar")!.getBoundingClientRect();
    return Math.abs(b.left + b.width / 2 - r.getClientRects()[0].left) < 1.5;
  })).toBe(true);
  expect(await page.locator("#notes .cdoc-text-who-bar").evaluate((el) => el.getBoundingClientRect().left)).not.toBe(before);
});

test("our caret and selection go out under cdocText only, and are cleared on blur", async ({ page }) => {
  await setup(page);
  await page.locator("#notes .cdoc-blk-content").first().click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await expect.poll(() => page.evaluate(() => (window as any).sets.at(-1))).toEqual({ cdocText: { collection: "notes", block: "a", anchor: 0, focus: 3 } });
  const sets = await page.evaluate(() => (window as any).sets as Record<string, unknown>[]);
  expect(sets.every((s) => Object.keys(s).join() === "cdocText")).toBe(true);
  // Quick moves are throttled: far fewer sends than selection changes.
  expect(sets.length).toBeLessThanOrEqual(4);
  await page.locator("#out").click();
  await expect.poll(() => page.evaluate(() => (window as any).sets.at(-1))).toEqual({ cdocText: null });
});

test("moving from one editor to another doesn't clear the new part", async ({ page }) => {
  await setup(page);
  await page.locator("#notes .cdoc-blk-content").first().click();
  await expect.poll(() => page.evaluate(() => (window as any).sets.at(-1)?.cdocText?.collection)).toBe("notes");
  await page.locator("#terms .cdoc-blk-content").first().click();
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => (window as any).sets.at(-1)?.cdocText?.collection)).toBe("terms");
});

test("lm.js: two bound editors and the page's own part merge into one lm.presence state", async ({ page }) => {
  await setup(page, { adapter: false });
  await page.evaluate(async () => {
    const w = window as any;
    w.states = [];
    const subs = new Set<(l: unknown[]) => void>();
    const coll = (name: string) => ({ list: async () => (name === "notes" ? [{ id: "a", data: { type: "p", text: "Load-in through gate 3", order: 1 } }] : [{ id: "t1", data: { type: "p", text: "Payment within 30 days.", order: 1 } }]), subscribe: () => () => {}, set: async () => {}, delete: async () => {} });
    w.lm = { ready: Promise.resolve(), canEdit: true, db: { collection: coll }, refs: {}, presence: { set: (s: unknown) => w.states.push(JSON.parse(JSON.stringify(s))), subscribe: (cb: any) => { subs.add(cb); return () => subs.delete(cb); } } };
    const { bindText, setPresence } = await import(new URL("/ui/1.3.1/lm.js", document.baseURI).href);
    setPresence("cursor", { x: 10, y: 20 });
    bindText("#notes", "notes");
    bindText("#terms", "terms");
  });
  await expect.poll(() => page.evaluate(() => (window as any).states.at(-1))).toEqual({ cursor: { x: 10, y: 20 } });
  await page.locator("#notes .cdoc-blk-content").first().click();
  await page.keyboard.press("Home");
  await expect.poll(() => page.evaluate(() => (window as any).states.at(-1))).toEqual({ cursor: { x: 10, y: 20 }, cdocText: { collection: "notes", block: "a", anchor: 0, focus: 0 } });
  await page.locator("#terms .cdoc-blk-content").first().click();
  await page.keyboard.press("End");
  await expect.poll(() => page.evaluate(() => (window as any).states.at(-1))).toEqual({ cursor: { x: 10, y: 20 }, cdocText: { collection: "terms", block: "t1", anchor: 23, focus: 23 } });
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => (window as any).states.at(-1).cdocText.collection)).toBe("terms");
  await page.evaluate(async () => (await import(new URL("/ui/1.3.1/lm.js", document.baseURI).href)).setPresence("cursor", { x: 11, y: 20 }));
  await page.locator("#out").click();
  await expect.poll(() => page.evaluate(() => (window as any).states.at(-1))).toEqual({ cursor: { x: 11, y: 20 } });
});

test("following someone scrolls their caret into view; null stops", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // jumps instead of a smooth scroll still running when we check
  await setup(page, { spacer: 2500 });
  await page.evaluate(() => scrollTo(0, 0));
  await page.evaluate((a) => (window as any).fake.emit([a]), ANA);
  await page.evaluate((a) => (window as any).fake.follow(a), ANA);
  await expect.poll(() => page.locator("#notes .cdoc-text-who-bar").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; })).toBe(true);
  await page.evaluate(() => (window as any).fake.follow(null));
  await page.evaluate(() => scrollTo(0, 0));
  await page.evaluate((a) => (window as any).fake.emit([{ ...a, state: { cdocText: { ...a.state.cdocText, focus: 9, anchor: 9 } } }]), ANA);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("no adapter: no layer; print hides it; presence without collection warns", async ({ page }) => {
  const warnings: string[] = [];
  page.on("console", (m) => { if (m.type() === "warning") warnings.push(m.text()); });
  await setup(page, { adapter: false });
  await expect(page.locator(".cdoc-text-people")).toHaveCount(0);
  await page.evaluate(() => { const w = window as any; (document.getElementById("notes") as any).presence = w.fake; w.fake.emit([]); });
  await expect(page.locator("#notes .cdoc-text-people")).toHaveCount(1);
  await page.evaluate((a) => (window as any).fake.emit([a]), ANA);
  await expect(page.locator("#notes .cdoc-text-who")).toHaveCount(1);
  const layer = page.locator("#notes .cdoc-text-people");
  expect(await layer.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
  await page.emulateMedia({ media: "print" });
  await expect(layer).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.evaluate(() => { const t = document.createElement("cdoc-text") as any; document.getElementById("root")!.append(t); t.presence = (window as any).fake; });
  await expect.poll(() => warnings.some((w) => w.includes("presence needs the collection attribute"))).toBe(true);
});

test("empty editors: someone's caret in their placeholder block shows in ours; ours says empty", async ({ page }) => {
  await mount(page, `<cdoc-text id="blank" collection="crew" label="Crew"></cdoc-text>`);
  await page.evaluate(() => {
    const w = window as any;
    const subs = new Set<(l: unknown[]) => void>();
    w.sets = [];
    w.fake = {
      set(patch: unknown) { w.sets.push(JSON.parse(JSON.stringify(patch))); },
      subscribe(cb: (l: unknown[]) => void) { subs.add(cb); return () => subs.delete(cb); },
      emit(list: unknown[]) { subs.forEach((cb) => cb(list)); },
    };
    const el = document.getElementById("blank") as any;
    el.store = { list: async () => [], subscribe: () => () => {}, set: async () => {}, delete: async () => {} };
    el.presence = w.fake;
  });
  await expect(page.locator("#blank .cdoc-blk")).toHaveCount(1);
  // Theirs: a block id made up on their side, unknown here.
  await page.evaluate(() => (window as any).fake.emit([{ id: "eva", name: "Eva", color: "#be123c", state: { cdocText: { collection: "crew", block: "b-theirs", anchor: 0, focus: 0, empty: true } } }]));
  await expect(page.locator("#blank .cdoc-text-who")).toHaveCount(1);
  const { bar, box } = await page.evaluate(() => ({
    bar: document.querySelector("#blank .cdoc-text-who-bar")!.getBoundingClientRect().toJSON(),
    box: document.querySelector("#blank .cdoc-blk-content")!.getBoundingClientRect().toJSON(),
  }));
  expect(bar.left).toBeGreaterThanOrEqual(box.left - 1);
  expect(bar.left).toBeLessThan(box.left + 8);
  expect(Math.abs(bar.top - box.top)).toBeLessThan(6);
  // Ours: published with empty: true from the placeholder block.
  await page.locator("#blank .cdoc-blk-content").click();
  await expect.poll(() => page.evaluate(() => (window as any).sets.at(-1)?.cdocText)).toMatchObject({ collection: "crew", anchor: 0, focus: 0, empty: true });
  // Once there are records, an unknown block is just not here (yet).
  await page.keyboard.type("Hi");
  await page.evaluate(() => (document.getElementById("blank") as any).flush());
  await page.evaluate(() => { const el = document.getElementById("blank") as any; el.store = { list: async () => [{ id: "x1", data: { type: "p", text: "Hi", order: 1 } }], subscribe: () => () => {}, set: async () => {}, delete: async () => {} }; });
  await expect(page.locator("#blank .cdoc-blk-content")).toHaveText("Hi");
  await page.evaluate(() => (window as any).fake.emit([{ id: "eva", name: "Eva", state: { cdocText: { collection: "crew", block: "b-theirs", anchor: 0, focus: 0, empty: true } } }]));
  await expect(page.locator("#blank .cdoc-text-who")).toHaveCount(0);
});
