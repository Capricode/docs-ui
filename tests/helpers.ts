import { expect, type Page } from "@playwright/test";

/** Opens the bare test page (cdoc.css and cdoc.js) and waits for the elements. */
export async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/demo/test.html${query}`);
  await page.waitForFunction(() => !!customElements.get("cdoc-combobox") && !!customElements.get("cdoc-text"));
}

/** Puts HTML into #root. */
export async function mount(page: Page, html: string): Promise<void> {
  await page.evaluate((h) => { document.getElementById("root")!.innerHTML = h; }, html);
}

export async function listTexts(page: Page, sel = "cdoc-combobox"): Promise<string[]> {
  return page.locator(`${sel} [role=option]:not(.cdoc-cb-create) .cdoc-cb-label`).allTextContents();
}

export { expect };
