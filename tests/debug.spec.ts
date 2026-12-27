import { test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { expect, mount, open } from "./helpers";

function collect(page: Page): string[] {
  const out: string[] = [];
  page.on("console", (m) => { if (m.type() === "warning") out.push(m.text()); });
  return out;
}

test("a typo of a known attribute always warns, with a did-you-mean, once", async ({ page }) => {
  const warnings = collect(page);
  await open(page);
  await mount(page, `<cdoc-combobox multipel></cdoc-combobox><cdoc-combobox multipel></cdoc-combobox><cdoc-date-range singel></cdoc-date-range><cdoc-text placeholdr="x"></cdoc-text>`);
  await expect.poll(() => warnings.length).toBe(3);
  expect(warnings[0]).toContain('cdoc-combobox: unknown attribute "multipel" (did you mean "multiple"?)');
  expect(warnings.some((w) => w.includes('"singel" (did you mean "single"?)'))).toBe(true);
  expect(warnings.some((w) => w.includes('"placeholdr" (did you mean "placeholder"?)'))).toBe(true);
});

test("other unknown attributes warn only in debug mode", async ({ page }) => {
  const warnings = collect(page);
  await open(page);
  await mount(page, `<cdoc-combobox colour="red"></cdoc-combobox>`);
  await page.waitForTimeout(50);
  expect(warnings).toEqual([]);

  await open(page, "?cdoc-debug");
  await mount(page, `<cdoc-combobox colour="red" data-x="1" aria-describedby="h"></cdoc-combobox>`);
  await expect.poll(() => warnings.length).toBe(1);
  expect(warnings[0]).toMatch(/^cdoc-combobox: unknown attribute "colour"\. Known: multiple, /);
});

test("values of the wrong type warn (multiple without an array, options not an array, search not a function)", async ({ page }) => {
  const warnings = collect(page);
  await open(page);
  await mount(page, `<cdoc-combobox multiple></cdoc-combobox><cdoc-combobox id="one"></cdoc-combobox>`);
  await page.evaluate(() => {
    const [many, one] = document.querySelectorAll("cdoc-combobox");
    (many as any).value = "anna";
    (one as any).value = ["anna", "lea"];
    (one as any).options = { anna: "Anna" };
    (one as any).search = "people";
    (document.createElement("cdoc-text") as any).store = {};
  });
  await expect.poll(() => warnings.length).toBe(5);
  expect(warnings).toEqual([
    'cdoc-combobox: with "multiple", value is an array of strings (got string: "anna").',
    'cdoc-combobox: without "multiple", value is one string (got an array); add the "multiple" attribute to pick several.',
    "cdoc-combobox: options must be an array of { value, label } (got object).",
    "cdoc-combobox: search must be a function (query, { signal, offset }) => options (got string).",
    "cdoc-text: store must be { list(), subscribe(cb), set(id, data), delete(id) } (got object without list, subscribe, set, delete).",
  ]);
  // A string for a multiple combobox is taken as one value rather than lost.
  expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual(["anna"]);
});

test("the metadata lists exactly the attributes each element observes", async ({ page }) => {
  await open(page);
  const observed = await page.evaluate(() => Object.fromEntries(["cdoc-combobox", "cdoc-date-range", "cdoc-text"].map((t) => [t, [...((customElements.get(t) as any).observedAttributes as string[])].sort()])));
  const meta = JSON.parse(readFileSync(new URL("../meta/components.json", import.meta.url), "utf8"));
  for (const [tag, attrs] of Object.entries(observed)) {
    const listed = (meta.elements ?? meta)[tag].attributes.map((a: { name: string }) => a.name).sort();
    expect(listed, tag).toEqual(attrs);
  }
});
