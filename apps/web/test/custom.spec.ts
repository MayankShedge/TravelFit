import { test, expect, type Page } from "@playwright/test";
import { guestAuditRequest, guestAuditResponse } from "@travelfit/contracts";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const custom = (page: Page) => button(page, "Custom itinerary");
const check = (page: Page) => button(page, "Check my trip");
const example = (page: Page) => button(page, "Load illustrative example");
const post = "**/guest-audits";
async function submit(page: Page) {
  const pending = page.waitForResponse(r => r.url().endsWith("/guest-audits") && r.request().method() === "POST");
  await check(page).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  const request = guestAuditRequest.parse(response.request().postDataJSON());
  const result = guestAuditResponse.parse(await response.json());
  await expect(page.locator(".guest-summary")).toBeVisible();
  return { request, result };
}

test("empty catalogue allows a mobile manual guest trip with keyboard controls", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.route("**/catalogue", r => r.fulfill({ json: { dataset: "real", version: null, items: [] } }));
  await page.goto("/");
  await expect(page.getByText("No attractions available yet")).toBeVisible();
  await custom(page).press("Enter");
  await page.getByLabel("Travel date").fill("2026-12-20");
  await page.getByLabel("Departure").fill("07:00");
  await page.getByLabel("Return by").fill("18:00");
  await page.getByLabel("Budget").fill("400.29");
  const add = button(page, "+ Add visit");
  await add.press("Enter");
  const name = page.getByLabel("Attraction name");
  await expect(name).toBeFocused();
  await name.fill("<img src=x> Garden");
  await page.getByLabel("Planned start").fill("10:00");
  await page.getByRole("combobox", { name: /Admission/ }).selectOption("range");
  await page.getByLabel("Minimum (₹)").fill("0");
  await page.getByLabel("Maximum (₹)").fill("0.29");
  await add.press("Enter");
  await name.nth(1).fill("Garden");
  await button(page, "Move visit 2 up").press("Enter");
  await expect(name.first()).toBeFocused();
  await expect(name.first()).toHaveValue("Garden");
  await button(page, "Remove visit 1").press("Enter");
  await expect(name).toBeFocused();
  const { request, result } = await submit(page);
  expect(request).toMatchObject({ capPaise: 40029, stops: [{ id: "v1", duration: null, feePaise: [0, 29], hours: null }] });
  expect(result.verdict).toBe("needs_confirmation");
  await expect(page.locator(".travel img")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("catalogue outage still allows a real conflict, correction and resubmission", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.route("**/catalogue", r => r.abort());
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("catalogue");
  await custom(page).click();
  await example(page).click();
  const { result } = await submit(page);
  expect(result).toMatchObject({ verdict: "conflict", knownCostPaise: [137500, 147500],
    returnAt: ["2026-12-20T18:15+05:30", "2026-12-20T18:45+05:30"] });
  expect(result.findings).toContainEqual(expect.objectContaining({ code: "AFTER_CLOSE", lateMinutes: 10 }));
  await expect(page.locator(".guest-summary")).toContainText("Ticket sales cutoff unknown");
  const cave = page.locator(".visit").nth(1);
  await cave.locator("summary").press("Enter");
  await cave.getByLabel("Closing time").fill("12:30");
  await expect(page.locator(".guest-summary")).toHaveCount(0);
  await cave.getByRole("combobox", { name: "Ticket sales cutoff", exact: true }).selectOption("none");
  const corrected = await submit(page);
  expect(corrected.request.stops[1]!.hours).toMatchObject({ ticketCutoff: "none" });
  expect(corrected.result.verdict).toBe("meets_checked");
  await cave.getByLabel("Attraction name").fill("New place");
  await expect(page.locator(".guest-summary")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Fare" }).nth(1)).toHaveValue("unknown");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("keeps separate drafts, surfaces errors in collapsed limits and preserves a failed submission", async ({ page }) => {
  await page.goto("/");
  await button(page, "Load four-stop demo").click();
  await custom(page).click();
  await expect(page.locator(".banner")).toHaveCount(0);
  await example(page).click();
  const visit = page.locator(".visit").first();
  await visit.locator("summary").click();
  await visit.getByLabel("Closing time").fill("08:00");
  await visit.locator("summary").click();
  await check(page).click();
  await expect(visit.getByLabel("Closing time")).toBeFocused();
  await visit.getByLabel("Closing time").fill("17:00");
  await button(page, "Catalogue").click();
  await expect(page.getByLabel("Budget")).toHaveValue("1200");
  await custom(page).click();
  await expect(page.getByLabel("Budget")).toHaveValue("2000");
  await page.route(post, r => r.abort(), { times: 1 });
  await check(page).click();
  await expect(page.getByRole("alert")).toContainText("draft is still here");
  await expect(visit.getByLabel("Attraction name")).toHaveValue("Hill garden");
});

for (const action of ["switch", "edit"]) {
  test("rejects a delayed response after " + action, async ({ page }) => {
    await page.goto("/");
    await custom(page).click();
    await example(page).click();
    let resume!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    let calls = 0;
    let delivered = false;
    await page.route(post, async r => {
      calls++;
      const response = await r.fetch();
      await gate;
      await r.fulfill({ response });
      delivered = true;
    });
    await check(page).click();
    await expect(button(page, "Checking trip…")).toBeDisabled();
    await expect.poll(() => calls).toBe(1);
    await page.getByLabel("Budget").press("Enter");
    if (action === "switch") {
      await button(page, "Catalogue").click();
      await custom(page).click();
    } else {
      await page.getByLabel("Budget").fill("100");
    }
    resume();
    await expect.poll(() => delivered).toBe(true);
    await expect(check(page)).toBeEnabled();
    await expect(page.locator(".guest-summary")).toHaveCount(0);
    expect(calls).toBe(1);
  });
}
