import { test } from "@playwright/test";
import { expect, mount, open } from "./helpers";

// Wednesday, 11 March 2026 (weeks start on Monday in en-GB).
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-03-11T10:00:00"));
  await open(page);
  await page.evaluate(() => { (window as any).events = []; document.addEventListener("cdoc-change", (e) => (window as any).events.push((e as CustomEvent).detail)); });
});

const value = (page: import("@playwright/test").Page) => page.evaluate(() => document.querySelector("cdoc-date-range")!.value);
const events = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).events);

test("picks a range with two clicks and sends cdoc-change", async ({ page }) => {
  await mount(page, `<form><cdoc-date-range name="when" label="Dates"></cdoc-date-range></form>`);
  await page.locator(".cdoc-dr-field").click();
  await expect(page.locator(".cdoc-dr-pop")).toBeVisible();
  await expect(page.locator(".cdoc-dr-month")).toHaveText("March 2026");
  await expect(page.locator("td.cdoc-dr-today")).toHaveText("11");
  await page.locator('td[data-date="2026-03-20"]').click();
  await expect(page.locator(".cdoc-dr-status")).toHaveText("Now pick the last day.");
  await page.locator('td[data-date="2026-03-16"]').click(); // before the first: swapped
  await expect(page.locator(".cdoc-dr-pop")).toBeHidden();
  expect(await value(page)).toEqual({ start: "2026-03-16", end: "2026-03-20" });
  expect(await events(page)).toEqual([{ value: { start: "2026-03-16", end: "2026-03-20" } }]);
  const fd = await page.evaluate(() => [...new FormData(document.querySelector("form")!).entries()]);
  expect(fd).toEqual([["when", "2026-03-16/2026-03-20"]]);
});

test("presets: today, this week, next 7 days", async ({ page }) => {
  await mount(page, `<cdoc-date-range></cdoc-date-range>`);
  const pick = async (name: string) => {
    await page.locator(".cdoc-dr-field").click();
    await page.locator(".cdoc-dr-presets button", { hasText: name }).click();
    return value(page);
  };
  expect(await pick("Today")).toEqual({ start: "2026-03-11", end: "2026-03-11" });
  expect(await pick("This week")).toEqual({ start: "2026-03-09", end: "2026-03-15" });
  expect(await pick("Next 7 days")).toEqual({ start: "2026-03-11", end: "2026-03-17" });
});

test("keyboard: arrows, Page Down, Enter twice; Escape closes and returns focus", async ({ page }) => {
  await mount(page, `<cdoc-date-range></cdoc-date-range>`);
  await page.locator(".cdoc-dr-field").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("td:focus")).toHaveAttribute("data-date", "2026-03-11");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("td:focus")).toHaveAttribute("data-date", "2026-03-19");
  await page.keyboard.press("Enter");
  await page.keyboard.press("PageDown");
  await expect(page.locator(".cdoc-dr-month")).toHaveText("April 2026");
  await expect(page.locator("td:focus")).toHaveAttribute("data-date", "2026-04-19");
  await page.keyboard.press("Home"); // to Monday
  await expect(page.locator("td:focus")).toHaveAttribute("data-date", "2026-04-13");
  await page.keyboard.press("Enter");
  expect(await value(page)).toEqual({ start: "2026-03-19", end: "2026-04-13" });
  await expect(page.locator(".cdoc-dr-field")).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".cdoc-dr-pop")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".cdoc-dr-pop")).toBeHidden();
  await expect(page.locator(".cdoc-dr-field")).toBeFocused();
  expect(await value(page)).toEqual({ start: "2026-03-19", end: "2026-04-13" });
});

test("single: one click picks one day", async ({ page }) => {
  await mount(page, `<form><cdoc-date-range single name="day"></cdoc-date-range></form>`);
  await page.locator(".cdoc-dr-field").click();
  await expect(page.locator(".cdoc-dr-presets button")).toHaveText(["Today", "Tomorrow", "In a week"]);
  await page.locator('td[data-date="2026-03-24"]').click();
  expect(await value(page)).toEqual({ start: "2026-03-24", end: "2026-03-24" });
  const fd = await page.evaluate(() => [...new FormData(document.querySelector("form")!).entries()]);
  expect(fd).toEqual([["day", "2026-03-24"]]);
});

test("min and max: days outside can't be picked or reached", async ({ page }) => {
  await mount(page, `<cdoc-date-range min="2026-03-10" max="2026-03-20"></cdoc-date-range>`);
  await page.locator(".cdoc-dr-field").click();
  await expect(page.locator('td[data-date="2026-03-09"]')).toHaveAttribute("aria-disabled", "true");
  await page.locator('td[data-date="2026-03-09"]').click({ force: true });
  await expect(page.locator(".cdoc-dr-status")).toBeHidden();
  await page.keyboard.press("PageDown");
  await expect(page.locator("td:focus")).toHaveAttribute("data-date", "2026-03-20");
});

test("attributes start/end, required, clear and reset", async ({ page }) => {
  await mount(page, `<form><cdoc-date-range name="when" required start="2026-05-04" end="2026-05-08"></cdoc-date-range></form>`);
  await expect(page.locator(".cdoc-dr-field .cdoc-dr-text")).not.toHaveText("");
  expect(await page.evaluate(() => document.querySelector("form")!.checkValidity())).toBe(true);
  await expect(page.locator(".cdoc-dr-clear")).toBeHidden(); // required: no clear button
  await page.evaluate(() => { document.querySelector("cdoc-date-range")!.value = null; });
  expect(await page.evaluate(() => document.querySelector("form")!.checkValidity())).toBe(false);
  await page.evaluate(() => document.querySelector("form")!.reset());
  expect(await value(page)).toEqual({ start: "2026-05-04", end: "2026-05-08" });
});

test("closes on a click outside", async ({ page }) => {
  await mount(page, `<p id="out">outside</p><cdoc-date-range></cdoc-date-range>`);
  await page.locator(".cdoc-dr-field").click();
  await expect(page.locator(".cdoc-dr-pop")).toBeVisible();
  await page.locator("#out").click();
  await expect(page.locator(".cdoc-dr-pop")).toBeHidden();
});

test("the field's name comes from its label; the dates are its description", async ({ page }) => {
  await mount(page, `
    <label class="cdoc-field" id="l1"><span>Event dates</span><cdoc-date-range start="2026-03-16" end="2026-03-20"></cdoc-date-range></label>
    <div class="cdoc-field" id="l2"><span>Delivery</span><cdoc-date-range single></cdoc-date-range><span class="cdoc-hint">Weekdays only</span></div>
    <p id="ext">Load-out</p><div id="l3"><cdoc-date-range aria-labelledby="ext" single start="2026-03-21"></cdoc-date-range></div>
    <div id="l4"><cdoc-date-range aria-label="Holidays"></cdoc-date-range></div>
    <div id="l5"><cdoc-date-range></cdoc-date-range></div>`);
  const field = (id: string) => page.locator(`#${id} .cdoc-dr-field`);
  await expect(field("l1")).toHaveAccessibleName("Event dates");
  await expect(field("l1")).toHaveAccessibleDescription(/16.*20 Mar 2026/);
  await expect(field("l2")).toHaveAccessibleName("Delivery");
  await expect(field("l2")).toHaveAccessibleDescription("Pick a date");
  await expect(field("l3")).toHaveAccessibleName("Load-out");
  await expect(field("l3")).toHaveAccessibleDescription("21 Mar 2026");
  await expect(field("l4")).toHaveAccessibleName("Holidays");
  await expect(field("l5")).toHaveAccessibleName("Dates");
  await expect(page.locator("#l1 .cdoc-dr-clear")).toHaveAccessibleName("Clear event dates");
  // Picking changes the description, not the name.
  await field("l2").click();
  await page.locator('td[data-date="2026-03-24"]').click();
  await expect(field("l2")).toHaveAccessibleName("Delivery");
  await expect(field("l2")).toHaveAccessibleDescription("24 Mar 2026");
});
