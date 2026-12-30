import { test } from "@playwright/test";
import { expect, listTexts, mount, open } from "./helpers";

test("properties set before cdoc.js defines the elements are kept", async ({ page }) => {
  await page.goto("/demo/bare.html");
  // A classic script that runs before the module: plain elements get the properties.
  await page.evaluate(() => {
    const root = document.getElementById("root")!;
    const cb = document.createElement("cdoc-combobox") as any;
    cb.multiple = true;
    cb.options = [{ value: "anna", label: "Anna Meier" }, { value: "lea", label: "Lea Steiner" }];
    cb.value = ["lea"];
    const searched = document.createElement("cdoc-combobox") as any;
    searched.id = "searched";
    searched.search = async (q: string) => [{ value: "x", label: "Found " + q }];
    searched.selected = [{ value: "x", label: "Known X" }];
    searched.value = "x";
    const dr = document.createElement("cdoc-date-range") as any;
    dr.single = true;
    dr.value = { start: "2027-01-12", end: "2027-01-12" };
    const t = document.createElement("cdoc-text") as any;
    t.readOnly = true;
    t.pickImage = async () => ({ key: "pic" });
    t.imageUrl = (ref: string) => "/img/" + ref;
    t.store = { list: async () => [{ id: "a", data: { type: "p", text: "Before upgrade", order: 1 } }], subscribe: () => () => {}, set: async () => {}, delete: async () => {} };
    root.append(cb, searched, dr, t);
  });
  await page.evaluate(() => import(new URL("/ui/1.6.0/cdoc.js", document.baseURI).href));
  await page.waitForFunction(() => !!customElements.get("cdoc-text"));
  const state = await page.evaluate(() => {
    const [cb, searched] = document.querySelectorAll("cdoc-combobox") as any;
    const dr = document.querySelector("cdoc-date-range") as any;
    const t = document.querySelector("cdoc-text") as any;
    return {
      own: ["options", "value", "search", "selected", "multiple", "store", "pickImage", "imageUrl", "readOnly"].filter((p) => [cb, searched, dr, t].some((el) => Object.prototype.hasOwnProperty.call(el, p))),
      cbValue: cb.value, cbOptions: cb.options.length, searchedValue: searched.value, searchFn: typeof searched.search,
      drValue: dr.value, single: dr.hasAttribute("single"),
      store: !!t.store, pickImage: typeof t.pickImage, imageUrl: t.imageUrl?.("x"), readOnly: t.hasAttribute("readonly"),
    };
  });
  expect(state).toEqual({
    own: [], cbValue: ["lea"], cbOptions: 2, searchedValue: "x", searchFn: "function",
    drValue: { start: "2027-01-12", end: "2027-01-12" }, single: true,
    store: true, pickImage: "function", imageUrl: "/img/x", readOnly: true,
  });
  await expect(page.locator("cdoc-combobox").first().locator(".cdoc-cb-chip .cdoc-cb-text")).toHaveText(["Lea Steiner"]);
  await expect(page.locator("#searched input")).toHaveValue("Known X");
  await expect(page.locator("cdoc-text .cdoc-blk-content")).toHaveText(["Before upgrade"]);
});

// Page CSS with generic class names (unlayered, so it beats cdoc's layers) must not reach the components' insides.
const GENERIC = [
  "check", "label", "hint", "text", "item", "status", "cal", "other", "today", "head", "month", "nav", "presets", "active", "open",
  "missing", "create", "marked", "error", "loading", "empty", "start", "end", "section", "icon", "add", "handle", "on", "sep", "fmt", "plain", "read", "i",
].map((c) => "." + c).join(", ");

test("generic class names in page CSS don't break the components", async ({ page }) => {
  await open(page);
  await page.addStyleTag({ content: `${GENERIC} { all: unset; display: block !important; width: 26px !important; height: 3px !important; overflow: hidden !important; visibility: hidden !important; }` });
  await mount(page, `<label class="cdoc-field"><span>Crew</span><cdoc-combobox multiple creatable></cdoc-combobox></label>
    <cdoc-date-range label="Dates"></cdoc-date-range><cdoc-text label="Notes"></cdoc-text>`);
  // Nothing inside a component carries an unprefixed class.
  await page.evaluate(() => {
    const cb = document.querySelector("cdoc-combobox") as any;
    cb.options = [{ value: "anna", label: "Anna Meier", hint: "Camera", group: "Crew" }, { value: "lea", label: "Lea Steiner", hint: "Sound", group: "Crew", marked: true }];
    cb.value = ["anna"];
    (document.querySelector("cdoc-text") as any).store = { list: async () => [{ id: "a", data: { type: "todo", text: "Check", checked: true, order: 1 } }], subscribe: () => () => {}, set: async () => {}, delete: async () => {} };
  });
  await page.getByRole("combobox", { name: "Crew" }).click();
  await page.keyboard.type("x");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Escape");
  await page.locator(".cdoc-dr-field").click();
  await page.locator(".cdoc-dr-today").click();
  await page.locator("cdoc-text .cdoc-blk-content").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll("cdoc-combobox *, cdoc-date-range *, cdoc-text *, .cdoc-cb-list *, .cdoc-text-menu *, .cdoc-text-bubble *, .cdoc-text-writebar *, cdoc-combobox, cdoc-date-range, cdoc-text"))
      for (const c of el.classList) if (!c.startsWith("cdoc-")) out.push(`${el.localName}.${c}`);
    return [...new Set(out)];
  });
  expect(bad).toEqual([]);
  await page.keyboard.press("Escape");

  // And they still look and work right.
  await page.getByRole("combobox", { name: "Crew" }).click();
  const check = page.locator(".cdoc-cb-option[aria-selected=true] .cdoc-cb-check");
  await expect(check).toBeVisible();
  expect((await check.boundingBox())!.width).toBe(16);
  expect(await listTexts(page)).toEqual(["Anna Meier", "Lea Steiner"]);
  await expect(page.locator(".cdoc-cb-option .cdoc-cb-hint").first()).toBeVisible();
  await page.getByRole("option", { name: /Lea Steiner/ }).click();
  expect(await page.evaluate(() => (document.querySelector("cdoc-combobox") as any).value)).toEqual(["anna", "lea"]);
  await page.keyboard.press("Escape");

  await page.locator(".cdoc-dr-field").click();
  await expect(page.locator(".cdoc-dr-month")).toBeVisible();
  const day = page.locator(".cdoc-dr-today");
  expect((await day.boundingBox())!.height).toBeGreaterThan(20);
  await expect(page.locator(".cdoc-dr-presets button").first()).toBeVisible();
});

test("a count in a section head outside a section keeps its space", async ({ page }) => {
  await open(page);
  await mount(page, `<div class="cdoc-section-head"><h3>Tasks due <span class="count">8</span></h3></div><div class="cdoc-section-head"><h3>Tasks due<span class="count">8</span></h3></div>`);
  const ml = await page.locator(".cdoc-section-head .count").nth(1).evaluate((el) => getComputedStyle(el).marginLeft);
  expect(parseFloat(ml)).toBeGreaterThan(0);
});

test("the new icons are in the sprite and draw", async ({ page }) => {
  await open(page);
  await mount(page, ["printer", "calendar", "phone", "map-pin", "mail"].map((n) => `<svg class="cdoc-i" data-icon="${n}"></svg>`).join(""));
  const sizes = await page.evaluate(async () => {
    const { iconNames } = await import(new URL("/ui/1.6.0/cdoc.js", document.baseURI).href);
    await new Promise((r) => requestAnimationFrame(r));
    return { names: iconNames(), boxes: [...document.querySelectorAll("#root .cdoc-i use")].map((u) => { const b = (u as SVGGraphicsElement).getBBox(); return b.width > 10 && b.height > 10; }) };
  });
  for (const n of ["printer", "calendar", "phone", "map-pin", "mail"]) expect(sizes.names).toContain(n);
  expect(sizes.boxes).toEqual([true, true, true, true, true]);
});

test("cdoc.css styles the components' insides with prefixed classes only", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../dist/cdoc.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const bad = new Set<string>();
  for (const m of css.matchAll(/([^{}]+)\{/g)) {
    const sel = m[1].trim();
    if (sel.startsWith("@") || !/cdoc-combobox|cdoc-date-range|cdoc-text|\.cdoc-cb-|\.cdoc-dr-|\.cdoc-blk/.test(sel)) continue;
    for (const c of sel.replace(/\[[^\]]*\]/g, "").matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) if (!c[1].startsWith("cdoc-")) bad.add(`${c[1]} in ${sel}`);
  }
  expect([...bad]).toEqual([]);
});

test("printing uses the light palette, also in the dark theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  await mount(page, `<p id="t" style="color: var(--color-text)">Text</p><p id="m" class="cdoc-muted">Muted</p><span class="cdoc-pill ok" id="p">Paid</span>`);
  const colours = () => page.evaluate(() => ["t", "m", "p"].map((id) => getComputedStyle(document.getElementById(id)!).color).concat(getComputedStyle(document.getElementById("p")!).backgroundColor));
  const dark = await colours();
  expect(dark[0]).toBe("rgb(237, 237, 234)"); // the dark theme on screen
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  expect(await colours()).toEqual(["rgb(28, 28, 26)", "rgb(107, 107, 102)", "rgb(23, 112, 63)", "rgb(230, 243, 236)"]);
  // data-theme="dark" too.
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
  expect((await colours())[0]).toBe("rgb(28, 28, 26)");
  await page.emulateMedia({ media: "screen" });
  expect((await colours())[0]).toBe("rgb(237, 237, 234)");
});

test("figures are proportional; cdoc-tnum opts in to tabular ones", async ({ page }) => {
  await open(page);
  await mount(page, `<table class="cdoc-table"><tr><td class="num" id="a">CHF 6'718.40</td></tr></table><span class="cdoc-num" id="b">1'200</span><div class="cdoc-kpi"><span class="value" id="c">CHF 48,200</span></div><span class="cdoc-tnum" id="d">00:12:07</span>`);
  const fvn = await page.evaluate(() => ["a", "b", "c", "d"].map((id) => getComputedStyle(document.getElementById(id)!).fontVariantNumeric));
  expect(fvn).toEqual(["normal", "normal", "normal", "tabular-nums"]);
  expect(await page.locator("#a").evaluate((el) => getComputedStyle(el).textAlign)).toBe("right");
});
