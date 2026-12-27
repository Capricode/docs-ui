import { test } from "@playwright/test";
import { expect, listTexts, mount, open } from "./helpers";

const PEOPLE = [
  { value: "anna", label: "Anna Meier", hint: "Camera", group: "Crew" },
  { value: "lea", label: "Lea Steiner", hint: "Sound", group: "Crew" },
  { value: "tim", label: "Tim Keller", hint: "On holiday", group: "Crew", disabled: true },
  { value: "sara", label: "Sara Rossi", hint: "Director", group: "Freelancers" },
  { value: "jonas", label: "Jonas Weber", hint: "Grip", group: "Freelancers" },
];

test.beforeEach(async ({ page }) => { await open(page); });

test.describe("fixed list", () => {
  test.beforeEach(async ({ page }) => {
    await mount(page, `<form id="f"><label class="cdoc-field"><span>Crew</span><cdoc-combobox id="cb" name="crew" multiple creatable placeholder="Add people"></cdoc-combobox></label></form>`);
    await page.evaluate((people) => {
      const cb = document.querySelector("cdoc-combobox")!;
      cb.options = people;
      (window as any).events = [];
      for (const t of ["cdoc-change", "cdoc-create", "cdoc-search"]) cb.addEventListener(t, (e) => (window as any).events.push([t, (e as CustomEvent).detail]));
    }, PEOPLE);
  });

  test("opens on click, groups the options and filters while typing", async ({ page }) => {
    const input = page.getByRole("combobox", { name: "Crew" });
    await input.click();
    await expect(input).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("cdoc-combobox .cdoc-cb-group")).toHaveText(["Crew", "Freelancers"]);
    expect(await listTexts(page)).toEqual(["Anna Meier", "Lea Steiner", "Tim Keller", "Sara Rossi", "Jonas Weber"]);
    await input.pressSequentially("sou");
    expect(await listTexts(page)).toEqual(["Lea Steiner"]); // matches the hint too
    await input.fill("meier");
    expect(await listTexts(page)).toEqual(["Anna Meier"]);
  });

  test("picks with the mouse, shows chips, sends cdoc-change with the options", async ({ page }) => {
    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: /Sara Rossi/ }).click();
    await page.getByRole("option", { name: /Anna Meier/ }).click();
    await expect(page.locator(".cdoc-cb-chip .cdoc-cb-text")).toHaveText(["Sara Rossi", "Anna Meier"]);
    const events = await page.evaluate(() => (window as any).events.filter((e: any) => e[0] === "cdoc-change"));
    expect(events.at(-1)[1].value).toEqual(["sara", "anna"]);
    expect(events.at(-1)[1].options.map((o: any) => o.label)).toEqual(["Sara Rossi", "Anna Meier"]);
    // Choosing a selected option again removes it.
    await page.getByRole("option", { name: /Sara Rossi/ }).click();
    expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual(["anna"]);
  });

  test("disabled options can't be picked", async ({ page }) => {
    await page.getByRole("combobox").click();
    const tim = page.getByRole("option", { name: /Tim Keller/ });
    await expect(tim).toHaveAttribute("aria-disabled", "true");
    await tim.click();
    expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual([]);
  });

  test("offers to create typed text that matches nothing", async ({ page }) => {
    const input = page.getByRole("combobox");
    await input.click();
    await input.pressSequentially("Mia Huber");
    await expect(page.getByRole("option", { name: "Create “Mia Huber”" })).toBeVisible();
    await page.keyboard.press("Enter");
    const created = await page.evaluate(() => (window as any).events.filter((e: any) => e[0] === "cdoc-create"));
    expect(created).toEqual([["cdoc-create", { text: "Mia Huber" }]]);
    await input.fill("anna meier");
    await expect(page.getByRole("option", { name: /^Create/ })).toHaveCount(0);
  });

  test("keyboard: arrows skip disabled options, Home/End, Enter picks, Backspace removes the last chip, Escape closes", async ({ page }) => {
    const input = page.getByRole("combobox");
    await input.focus();
    await page.keyboard.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-expanded", "true");
    const active = async () => page.locator(`#${await input.getAttribute("aria-activedescendant")} .cdoc-cb-label`).textContent();
    expect(await active()).toBe("Anna Meier");
    await page.keyboard.press("ArrowDown");
    expect(await active()).toBe("Lea Steiner");
    await page.keyboard.press("ArrowDown"); // Tim is disabled
    expect(await active()).toBe("Sara Rossi");
    await page.keyboard.press("End");
    expect(await active()).toBe("Jonas Weber");
    await page.keyboard.press("Home");
    expect(await active()).toBe("Anna Meier");
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual(["anna", "lea"]);
    await page.keyboard.press("Escape");
    await expect(input).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Backspace");
    expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual(["anna"]);
  });

  test("is a form field: FormData, required, reset", async ({ page }) => {
    await page.evaluate(() => {
      const cb = document.querySelector("cdoc-combobox")!;
      cb.setAttribute("value", "lea");
      cb.required = true;
    });
    expect(await page.evaluate(() => [...new FormData(document.querySelector("form")!)])).toEqual([["crew", "lea"]]);
    await page.evaluate(() => { document.querySelector("cdoc-combobox")!.value = ["anna", "sara"]; });
    expect(await page.evaluate(() => new FormData(document.querySelector("form")!).getAll("crew"))).toEqual(["anna", "sara"]);
    await page.evaluate(() => { document.querySelector("cdoc-combobox")!.value = []; });
    expect(await page.evaluate(() => document.querySelector("form")!.checkValidity())).toBe(false);
    await page.evaluate(() => document.querySelector("form")!.reset());
    expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual(["lea"]);
    expect(await page.evaluate(() => document.querySelector("form")!.checkValidity())).toBe(true);
  });

  test("announces result counts in a live region", async ({ page }) => {
    const input = page.getByRole("combobox");
    await input.click();
    await input.pressSequentially("a");
    await expect(page.locator("cdoc-combobox [aria-live]")).toHaveText(/\d+ options?/);
  });
});

test("single: the input shows the label; leaving with edited text restores it", async ({ page }) => {
  await mount(page, `<cdoc-combobox label="Lead"></cdoc-combobox><button id="other">x</button>`);
  await page.evaluate((people) => { const cb = document.querySelector("cdoc-combobox")!; cb.options = people; cb.value = "anna"; }, PEOPLE);
  const input = page.getByRole("combobox", { name: "Lead" });
  await expect(input).toHaveValue("Anna Meier");
  await input.click();
  expect(await listTexts(page)).toHaveLength(5); // opening shows every option, not just "Anna Meier"
  await input.fill("Lea");
  await page.keyboard.press("Enter");
  await expect(input).toHaveValue("Lea Steiner");
  expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toBe("lea");
  await input.fill("Sar");
  await page.locator("#other").focus();
  await expect(input).toHaveValue("Lea Steiner");
});

test("reads <option> children as options", async ({ page }) => {
  await mount(page, `<cdoc-combobox label="Type"><option value="live" selected>Live</option><option value="film">Film</option></cdoc-combobox>`);
  expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toBe("live");
  await page.getByRole("combobox").click();
  expect(await listTexts(page)).toEqual(["Live", "Film"]);
});

test.describe("live list", () => {
  test("setting options again keeps the typed text, the highlight and moves it to a neighbour when its option goes", async ({ page }) => {
    await mount(page, `<cdoc-combobox label="People" multiple></cdoc-combobox>`);
    await page.evaluate((people) => { document.querySelector("cdoc-combobox")!.options = people; }, PEOPLE);
    const input = page.getByRole("combobox");
    await input.click();
    await input.pressSequentially("e"); // Anna Meier, Lea Steiner, Tim Keller, Jonas Weber
    await page.keyboard.press("ArrowDown"); // → Lea
    const active = async () => page.locator(`#${await input.getAttribute("aria-activedescendant")} .cdoc-cb-label`).textContent();
    expect(await active()).toBe("Lea Steiner");
    await page.evaluate((people) => {
      const cb = document.querySelector("cdoc-combobox")!;
      cb.options = [...people, { value: "nora", label: "Nora Brunner" }];
    }, PEOPLE);
    await expect(input).toHaveValue("e");
    expect(await active()).toBe("Lea Steiner");
    expect(await listTexts(page)).toContain("Nora Brunner");
    await page.evaluate((people) => { document.querySelector("cdoc-combobox")!.options = [...people.filter((p) => p.value !== "lea"), { value: "nora", label: "Nora Brunner" }]; }, PEOPLE);
    expect(await active()).toBe("Sara Rossi"); // the next one, Tim, is disabled
    await expect(input).toHaveAttribute("aria-expanded", "true");
  });
});

test.describe("search", () => {
  test.beforeEach(async ({ page }) => {
    await mount(page, `<cdoc-combobox label="Items" multiple debounce="150"></cdoc-combobox>`);
    await page.evaluate(() => {
      const items = Array.from({ length: 95 }, (_, i) => ({ value: "i" + i, label: `Item ${String(i).padStart(2, "0")}` }));
      const w = window as any;
      w.calls = [];
      w.delays = {} as Record<string, number>;
      w.fail = false;
      document.querySelector("cdoc-combobox")!.search = (q: string, { signal, offset }: { signal: AbortSignal; offset: number }) => {
        const call = { q, offset, aborted: false };
        w.calls.push(call);
        signal.addEventListener("abort", () => { call.aborted = true; });
        return new Promise((resolve, reject) => {
          setTimeout(() => {
            if (w.fail) return reject(new Error("offline"));
            const hits = items.filter((it) => it.label.toLowerCase().includes(q.toLowerCase()));
            resolve({ options: hits.slice(offset, offset + 20), more: offset + 20 < hits.length });
          }, w.delays[q] ?? 20);
        });
      };
    });
  });

  test("loads on open and once after typing pauses (debounce)", async ({ page }) => {
    const input = page.getByRole("combobox");
    await input.click();
    await expect(page.getByRole("option").first()).toHaveText(/Item 00/);
    await input.pressSequentially("item 1", { delay: 30 });
    await expect(page.getByRole("option")).toHaveCount(10);
    const calls = await page.evaluate(() => (window as any).calls.map((c: any) => c.q));
    expect(calls).toEqual(["", "item 1"]);
  });

  test("aborts the call in flight and ignores late answers", async ({ page }) => {
    await page.evaluate(() => { (window as any).delays = { "item 0": 600, "item 9": 20 }; });
    const input = page.getByRole("combobox");
    await input.click();
    await input.fill("item 0");
    await page.waitForFunction(() => (window as any).calls.some((c: any) => c.q === "item 0"));
    await input.fill("item 9");
    await expect(page.getByRole("option")).toHaveCount(5);
    expect((await listTexts(page))[0]).toBe("Item 90");
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => (window as any).calls.find((c: any) => c.q === "item 0").aborted)).toBe(true);
    expect((await listTexts(page))[0]).toBe("Item 90"); // the slow "item 0" answer never replaced it
  });

  test("shows loading only after 300 ms and keeps the last results meanwhile", async ({ page }) => {
    const input = page.getByRole("combobox");
    await input.click();
    await expect(page.getByRole("option")).toHaveCount(20);
    await page.evaluate(() => { (window as any).delays = { "item 5": 900 }; });
    await input.fill("item 5");
    await page.waitForTimeout(250); // debounce passed, answer pending, not yet 300 ms
    await expect(page.locator(".cdoc-cb-status.cdoc-cb-loading")).toHaveCount(0);
    await expect(page.getByRole("option")).toHaveCount(20); // the last results stay
    await expect(page.locator(".cdoc-cb-status.cdoc-cb-loading")).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(10);
    await expect(page.locator(".cdoc-cb-status.cdoc-cb-loading")).toHaveCount(0);
  });

  test("shows an error in the list with a retry", async ({ page }) => {
    await page.evaluate(() => { (window as any).fail = true; });
    const input = page.getByRole("combobox");
    await input.click();
    await expect(page.locator(".cdoc-cb-status.cdoc-cb-error")).toContainText("Couldn't load.");
    await page.evaluate(() => { (window as any).fail = false; });
    await page.locator(".cdoc-cb-retry").click();
    await expect(page.getByRole("option")).toHaveCount(20);
    await expect(input).toBeFocused();
  });

  test("loads the next page at the end of the list", async ({ page }) => {
    const input = page.getByRole("combobox");
    await input.click();
    await expect(page.getByRole("option")).toHaveCount(20);
    await page.locator(".cdoc-cb-list").evaluate((l) => { l.scrollTop = l.scrollHeight; });
    await expect(page.getByRole("option")).toHaveCount(40);
    const offsets = await page.evaluate(() => (window as any).calls.map((c: any) => c.offset));
    expect(offsets).toEqual([0, 20]);
    // Keyboard to the end loads more too.
    await page.keyboard.press("End");
    await expect(page.getByRole("option")).toHaveCount(60);
  });

  test("min-chars waits for enough text", async ({ page }) => {
    await page.evaluate(() => document.querySelector("cdoc-combobox")!.setAttribute("min-chars", "2"));
    const input = page.getByRole("combobox");
    await input.click();
    await expect(page.locator(".cdoc-cb-status")).toHaveText("Type at least 2 characters");
    await input.pressSequentially("it");
    await expect(page.getByRole("option")).toHaveCount(20);
    expect(await page.evaluate(() => (window as any).calls.map((c: any) => c.q))).toEqual(["it"]);
  });
});

test.describe("values without options", () => {
  test("selected gives labels; resolve is asked once; unknown values stay, marked missing", async ({ page }) => {
    await mount(page, `<cdoc-combobox label="People" multiple></cdoc-combobox>`);
    await page.evaluate(() => {
      const cb = document.querySelector("cdoc-combobox")!;
      const w = window as any;
      w.asked = [];
      cb.search = async () => [];
      cb.selected = [{ value: "a", label: "Anna (given)" }];
      cb.resolve = async (values: string[]) => { w.asked.push(values); return values.filter((v) => v === "b").map((v) => ({ value: v, label: "Beat (resolved)" })); };
      cb.value = ["a", "b", "gone"];
    });
    await expect(page.locator(".cdoc-cb-chip .cdoc-cb-text")).toHaveText(["Anna (given)", "Beat (resolved)", "gone"]);
    await expect(page.locator('.cdoc-cb-chip[data-value="gone"]')).toHaveClass(/missing/);
    await expect(page.locator('.cdoc-cb-chip[data-value="b"]')).not.toHaveClass(/missing/);
    expect(await page.evaluate(() => (window as any).asked)).toEqual([["b", "gone"]]);
    // Re-rendering doesn't ask again, and the component never drops the value.
    await page.evaluate(() => { const cb = document.querySelector("cdoc-combobox")!; cb.placeholder = "x"; cb.options = null as any; });
    expect(await page.evaluate(() => (window as any).asked.length)).toBe(1);
    expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual(["a", "b", "gone"]);
    const opts = await page.evaluate(() => document.querySelector("cdoc-combobox")!.selectedOptions);
    expect(opts[2]).toMatchObject({ value: "gone", missing: true });
  });

  test("a live option that goes away keeps its value, marked missing with its last label", async ({ page }) => {
    await mount(page, `<cdoc-combobox label="Vehicles" multiple></cdoc-combobox>`);
    await page.evaluate(() => {
      const cb = document.querySelector("cdoc-combobox")!;
      cb.options = [{ value: "v1", label: "Sprinter" }, { value: "v2", label: "Truck" }];
      cb.value = ["v1", "v2"];
      cb.options = [{ value: "v1", label: "Sprinter" }];
    });
    await expect(page.locator('.cdoc-cb-chip[data-value="v2"]')).toHaveClass(/missing/);
    await expect(page.locator('.cdoc-cb-chip[data-value="v2"] .cdoc-cb-text')).toHaveText("Truck");
    expect(await page.evaluate(() => document.querySelector("cdoc-combobox")!.value)).toEqual(["v1", "v2"]);
  });
});
