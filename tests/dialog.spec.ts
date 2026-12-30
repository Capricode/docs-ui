import { test } from "@playwright/test";
import { expect, open } from "./helpers";

const start = (page: import("@playwright/test").Page, opts: string) =>
  page.evaluate((o) => {
    (window as any).result = undefined;
    import(new URL("/ui/1.5.0/cdoc.js", document.baseURI).href).then(({ formDialog }) =>
      formDialog(new Function(`return (${o})`)()).then((v: unknown) => { (window as any).result = v; }));
  }, opts);
const result = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).result);

test("formDialog: fields, required check, values; Esc cancels", async ({ page }) => {
  await open(page);
  await start(page, `{ title: "New page", ok: "Create", fields: [
    { key: "title", label: "Title", required: true },
    { key: "count", label: "Count", type: "number", value: 3 },
    { key: "kind", label: "Kind", type: "select", options: [["a", "A"], ["b", "B"]], value: "b" },
    { key: "nav", label: "In the menu", type: "switch", value: true },
  ] }`);
  const d = page.locator("dialog.cdoc-dialog[open]");
  await expect(d.getByRole("heading", { name: "New page" })).toBeVisible();
  await expect(d.getByLabel("Title")).toBeFocused();
  await d.getByRole("button", { name: "Create" }).click();
  await expect(d.locator(".cdoc-error").first()).toHaveText("Title is required.");
  await expect(d.getByLabel("Title")).toHaveAttribute("aria-invalid", "true");
  await d.getByLabel("Title").fill("About us");
  await expect(d.locator(".cdoc-error").first()).toHaveText("");
  await d.getByLabel("Title").press("Enter");
  await expect(d).toHaveCount(0);
  expect(await result(page)).toEqual({ title: "About us", count: 3, kind: "b", nav: true });

  await start(page, `{ title: "Again", fields: [{ key: "t", label: "T" }] }`);
  await expect(page.locator("dialog.cdoc-dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => (window as any).result)).toBe(null);
});

test("formDialog: body, values and validate of your own; translated labels", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    (window as any).result = undefined;
    import(new URL("/ui/1.5.0/cdoc.js", document.baseURI).href).then(({ formDialog }) => {
      const body = document.createElement("input");
      body.id = "own";
      formDialog({ title: "Eigenes", className: "mine", ok: "Anlegen", cancel: "Abbrechen", closeLabel: "Schliessen", body,
        values: () => ({ own: body.value }), validate: () => (body.value ? true : "fehlt"),
        fields: [{ key: "a", label: "A", required: true }], missing: (l: string) => `${l} fehlt noch.` })
        .then((v: unknown) => { (window as any).result = v; });
    });
  });
  const d = page.locator("dialog.cdoc-dialog[open]");
  await expect(d.getByRole("button", { name: "Schliessen" })).toBeVisible();
  await expect(d).toHaveClass("cdoc-dialog mine");
  await d.getByRole("button", { name: "Anlegen" }).click();
  await expect(d.locator(".cdoc-error").first()).toHaveText("A fehlt noch.");
  await d.getByLabel("A").fill("x");
  await d.getByRole("button", { name: "Anlegen" }).click();
  await expect(d).toBeVisible(); // validate said no
  await page.locator("#own").fill("y");
  await d.getByRole("button", { name: "Anlegen" }).click();
  await expect(d).toHaveCount(0);
  expect(await result(page)).toEqual({ a: "x", own: "y" });
});

test("confirmDialog: danger starts on Cancel; OK is true, ✕ false", async ({ page }) => {
  await open(page);
  const ask = (o: string) => page.evaluate((o) => {
    (window as any).result = undefined;
    import(new URL("/ui/1.5.0/cdoc.js", document.baseURI).href).then(({ confirmDialog }) =>
      confirmDialog(new Function(`return (${o})`)()).then((v: boolean) => { (window as any).result = v; }));
  }, o);
  await ask(`{ title: "Delete it?", ok: "Delete", danger: true }`);
  const d = page.locator("dialog.cdoc-dialog[open]");
  await expect(d.getByRole("button", { name: "Cancel" })).toBeFocused();
  await expect(d.getByRole("button", { name: "Delete" })).toHaveClass(/danger/);
  await d.getByRole("button", { name: "Delete" }).click();
  await expect.poll(() => result(page)).toBe(true);
  await ask(`{ title: "Sure?" }`);
  await d.getByRole("button", { name: "Close" }).click();
  await expect.poll(() => result(page)).toBe(false);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

  test("the sheet sits above the keyboard, and the field is focused after the slide", async ({ page }) => {
    await open(page);
    await start(page, `{ title: "New page", fields: [{ key: "title", label: "Title" }] }`);
    const d = page.locator("dialog.cdoc-dialog[open]");
    await expect(d).toBeVisible();
    // During the slide the dialog itself holds the focus, then the field.
    await expect(d.getByLabel("Title")).toBeFocused();
    const box = () => d.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; });
    await expect.poll(async () => (await box()).bottom).toBe(760);
    await page.evaluate(() => document.documentElement.style.setProperty("--lm-keyboard", "300px"));
    await expect.poll(async () => (await box()).bottom).toBe(460);
    expect((await box()).top).toBeGreaterThanOrEqual(0);
  });
});
