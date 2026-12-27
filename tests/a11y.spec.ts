import { test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "./helpers";

for (const theme of ["light", "dark"]) {
  test(`demo page has no axe violations (${theme})`, async ({ page }) => {
    await page.goto(`/demo/?theme=${theme}`);
    await page.waitForFunction(() => !!customElements.get("cdoc-text"));
    await page.waitForTimeout(300);
    const res = await new AxeBuilder({ page }).exclude(".demo-swatches").analyze();
    const found = res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(", ")}`);
    expect(found).toEqual([]);
  });
}

for (const theme of ["light", "dark"]) test(`open combobox and date range have no axe violations (${theme})`, async ({ page }) => {
  await page.goto(`/demo/?theme=${theme}`);
  await page.waitForFunction(() => !!customElements.get("cdoc-text"));
  await page.locator("#cb-crew input").first().click();
  let res = await new AxeBuilder({ page }).include("#cb-crew").analyze();
  expect(res.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await page.locator("#dr .cdoc-dr-field").click();
  res = await new AxeBuilder({ page }).include("#dr").analyze();
  expect(res.violations.map((v) => v.id)).toEqual([]);
});
