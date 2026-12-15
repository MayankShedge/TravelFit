import { expect, test, type Page } from "@playwright/test";
import { auditRequest, auditResponse } from "@travelfit/contracts";

async function loadExample(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Load four-stop demo" }).click();
}

for (const width of [1366, 390]) {
  test("four-stop conflict and manual correction at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await loadExample(page);
    await expect(page.locator(".visit")).toHaveCount(4);
    await expect(page.locator(".travel fieldset")).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath("editor-" + width + ".png"), fullPage: true });
    const submit = page.getByRole("button", { name: "Check my trip" });
    const first = page.waitForResponse(response => response.url().endsWith("/audits") && response.request().method() === "POST");
    await submit.click();
    const response = await first;
    expect(response.status()).toBe(200);
    const payload = auditRequest.parse(response.request().postDataJSON());
    expect(payload.legs[4]!.costPaise).toBeNull();
    expect(payload.stops.every(stop => stop.duration === "catalogue")).toBe(true);
    expect(auditResponse.parse(await response.json()).verdict).toBe("conflict");
    await expect(page.getByText("Conflict found")).toBeVisible();
    await expect(page.getByText(/1:55 PM – 2:15 PM/)).toBeVisible();
    await page.getByLabel("Budget").fill("1250");
    await expect(page.getByText("Conflict found")).toHaveCount(0);
    await page.getByLabel("Return by").fill("14:15");
    const home = page.getByRole("group", { name: /^Return ·/ });
    await home.getByRole("combobox", { name: /Fare/ }).selectOption("exact");
    await home.getByRole("textbox", { name: /Amount/ }).fill("0");
    await submit.click();
    await expect(page.getByText("Meets the checked requirements")).toBeVisible();
    await expect(page.getByLabel("Budget")).toHaveValue("1250");
    await page.screenshot({ path: info.outputPath("corrected-" + width + ".png") });
  });
}

test("keyboard controls, required inputs, repeated visits and reordering", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Check my trip" }).click();
  await expect(page.getByLabel("Travel date")).toBeFocused();
  const add = page.getByRole("button", { name: /Add visit/ });
  for (let i = 0; i < 2; i++) {
    await add.press("Enter");
    const select = page.getByRole("combobox", { name: "Attraction" }).nth(i);
    await expect(select).toBeFocused();
    await select.press("s");
    await expect(select).toHaveValue("tf23_A");
    await page.getByLabel("Planned start").nth(i).fill(i ? "12:00" : "11:00");
  }
  await page.getByLabel("Move visit 2 up").press("Enter");
  await expect(page.getByLabel("Planned start").first()).toHaveValue("12:00");
  await page.getByLabel("Remove visit 1").press("Enter");
  await expect(page.locator(".visit")).toHaveCount(1);
  await expect(page.locator(".journey-fields")).toHaveCount(2);
});

test("locks duplicate submits, cancels obsolete checks and ignores a late response", async ({ page }) => {
  await loadExample(page);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let requests = 0;
  await page.route("**/audits", async route => {
    requests++;
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "Check my trip" }).click();
  await expect(page.getByRole("button", { name: "Checking trip…" })).toBeDisabled();
  await expect.poll(() => requests).toBe(1);
  await page.getByLabel("Budget").press("Enter");
  await page.getByLabel("Budget").fill("1300");
  release();
  await expect(page.getByRole("button", { name: "Check my trip" })).toBeEnabled();
  await expect(page.getByText("Conflict found")).toHaveCount(0);
  expect(requests).toBe(1);
});

test("keeps draft through failures and switches release only on confirmation", async ({ page }) => {
  await loadExample(page);
  const budget = page.getByLabel("Budget");
  await budget.fill("1234.50");
  const submit = page.getByRole("button", { name: "Check my trip" });
  for (const [status, code] of [[0, ""], [422, "INVALID_ITINERARY"], [429, "RATE_LIMITED"],
    [503, "DATABASE_UNAVAILABLE"], [409, "RELEASE_UNAVAILABLE"]] as const) {
    await page.route("**/audits", route => status ? route.fulfill({ status, json: {
      code, message: "Test", requestId: "1ae785bd-85d3-40be-92e1-654f15ca7fa9",
    } }) : route.abort(), { times: 1 });
    await submit.click();
    await expect(page.getByRole("alert")).toContainText("Your draft is still here");
    await expect(budget).toHaveValue("1234.50");
    await expect(page.locator(".visit")).toHaveCount(4);
  }
  await page.route("**/catalogue", async route => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({ json: { ...data, version: "next", items: data.items.slice(1) } });
  });
  await page.getByRole("button", { name: "Refresh available versions" }).click();
  await expect(page.getByText(/Catalogue tf23_demo/)).toBeVisible();
  await page.getByRole("button", { name: "Use version next" }).click();
  await expect(budget).toHaveValue("1234.50");
  await submit.click();
  await expect(page.getByText("Select an available attraction.")).toBeVisible();
});

test("real catalogue never enables demo loading", async ({ page }) => {
  await page.route("**/catalogue", async route => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...await response.json(), dataset: "real" } });
  });
  await page.goto("/");
  await expect(page.getByLabel("Budget")).toBeVisible();
  await expect(page.getByText("Load four-stop demo")).toHaveCount(0);
});

test("submits a manually entered single visit and preserves the draft after a timeout", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Travel date").fill("2026-12-20");
  await page.getByLabel("Departure").fill("09:00");
  await page.getByLabel("Return by").fill("14:00");
  await page.getByLabel("Budget").fill("500.29");
  await page.getByRole("button", { name: /Add visit/ }).click();
  await page.getByLabel("Attraction", { exact: true }).selectOption("tf23_A");
  await page.getByLabel("Planned start").fill("09:30");
  await page.getByLabel("Stay (min)").fill("44");
  await page.getByText("Load four-stop demo").click();
  await page.getByText("Keep my entries").click();
  const submit = page.getByRole("button", { name: "Check my trip" });
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  await page.route("**/audits", async route => {
    await gate;
    await route.abort();
  }, { times: 1 });
  await submit.click();
  await expect(page.getByRole("alert")).toContainText("timed out", { timeout: 9000 });
  resume();
  await expect(page.getByLabel("Budget")).toHaveValue("500.29");
  const response = page.waitForResponse(r => r.url().endsWith("/audits") && r.request().method() === "POST");
  await submit.click();
  const result = await response;
  expect(result.status()).toBe(200);
  expect(auditRequest.parse(result.request().postDataJSON())).toMatchObject({
    capPaise: 50029, stops: [{ id: "tf23_A", duration: 44 }],
    legs: [{ costPaise: null, duration: null }, { costPaise: null, duration: null }],
  });
  await expect(page.locator(".feedback .status")).toBeVisible();
});
