import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "America/Los_Angeles" });

async function example(page: Page) {
  await page.goto("/");
  await page.getByText("Load four-stop demo").click();
}

for (const width of [1366, 390]) {
  test("review each finding and correct the report at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await example(page);
    const check = page.getByRole("button", { name: "Check my trip" });
    await check.click();
    const report = page.locator(".report");
    await expect(report.locator(".metrics")).toContainText("₹1,250");
    await expect(report.locator(".metrics")).toContainText("Budget ₹1,200 · Partial subtotal");
    await expect(report.locator(".metrics")).toContainText("Return by 2:00 PM");
    await expect(report.locator(".metrics")).toContainText("1:55 PM – 2:15 PM");
    await expect(report.locator(".timeline")).toContainText("Depart · 9:00 AM");
    await expect(report.locator(".finding.conflict")).toHaveCount(1);
    await expect(report.locator(".finding.unknown")).toHaveCount(2);
    await expect(report.getByText(/over budget by at least ₹50/)).toBeVisible();
    await expect(report.getByText(/Return may be 15 minutes late/)).toBeVisible();
    await expect(report.locator(".finding").getByText(/Return fare · Unknown/)).toBeVisible();
    await expect(page.getByText("Synthetic demo", { exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await report.screenshot({ style: ".banner { position: static !important; }", path: info.outputPath("conflict-" + width + ".png") });

    const evidence = report.getByText("Evidence & sources");
    await evidence.press("Enter");
    await expect(report.getByText(/Source/).filter({ hasText: "tf23_primary" }).first()).toBeVisible();
    await evidence.press("Enter");
    await report.getByText("Review return deadline").click();
    await expect(page.getByLabel("Return by")).toBeFocused();
    await report.getByText("Review return fare").click();
    const fare = page.getByRole("group", { name: /^Return ·/ }).getByRole("combobox", { name: "Fare" });
    await expect(fare).toBeFocused();
    await report.getByText("Review budget").press("Enter");
    await expect(page.getByLabel("Budget")).toBeFocused();
    await page.getByLabel("Budget").fill("1250");
    await expect(report).toHaveCount(0);
    await expect(page.getByText(/Itinerary changed/)).toBeVisible();
    await fare.selectOption("exact");
    await page.getByRole("group", { name: /^Return ·/ }).getByRole("textbox", { name: /Amount/ }).fill("0");
    await page.getByLabel("Return by").fill("14:15");
    await check.click();
    await expect(report).toContainText("Meets the checked requirements");
    await expect(report).toContainText("does not guarantee");
    await expect(report.locator(".costs div").filter({ hasText: "Return fare" })).toContainText("₹0");
    await expect(report.locator(".metrics")).toContainText("All submitted costs included");
    await expect(report.locator(".finding.conflict")).toHaveCount(0);
    await report.screenshot({ style: ".banner { position: static !important; }", path: info.outputPath("passed-" + width + ".png") });
    await report.getByText(/Assumptions & estimates/).press("Enter");
    await expect(report.locator(".advisory").first()).toBeVisible();
  });
}

test("real edge release distinguishes free, unknown, conflicting, expired and absent claims", async ({ page }) => {
  // Pin only this test's GET to an existing eligible synthetic version. POST is unmodified.
  await page.route("**/api/v1/catalogue", async route => {
    const response = await route.fetch({ url: route.request().url() + "?version=tf23_edges" });
    await route.fulfill({ response });
  });
  await page.goto("/");
  await page.getByLabel("Travel date").fill("2026-12-20");
  await page.getByLabel("Departure").fill("09:00");
  await page.getByLabel("Return by").fill("14:00");
  await page.getByLabel("Budget").fill("1200");
  for (const [i, id] of ["tf23_A", "tf23_B", "tf23_C", "tf23_D"].entries()) {
    await page.getByRole("button", { name: /Add visit/ }).click();
    const visit = page.locator(".visit").nth(i);
    await visit.getByLabel("Attraction").selectOption(id);
    await visit.getByLabel("Visit duration").selectOption("catalogue");
    await visit.getByLabel("Planned start").fill(["09:30","10:30","11:30","12:30"][i]!);
  }
  await page.getByText("Check my trip").click();
  const report = page.locator(".report");
  await expect(report).toContainText("Needs confirmation");
  await expect(report.locator(".metrics strong").last()).toHaveText("Unknown");
  await expect(report.locator(".costs dd").first()).toHaveText("₹0");
  await expect(report.locator(".costs dd").nth(1)).toHaveText("Unknown");
  await expect(report.locator(".costs dd").nth(2)).toHaveText("Conflicting evidence");
  await report.getByText("Evidence & sources").press("Enter");
  const details = report.locator(".provenance");
  await expect(details).toContainText("No claim reference supplied");
  await expect(details).toContainText("Expired evidence");
  await expect(details).toContainText("Sources disagree · ₹1");
  await expect(details).toContainText("Sources disagree · ₹2");
  await report.getByText("Review visit 3 · visit duration").click();
  await expect(page.getByLabel("Visit duration").nth(2)).toBeFocused();
});

test("range crossing the budget stays a possible overrun", async ({ page }) => {
  await example(page);
  await page.getByLabel("Budget").fill("1260");
  await page.getByLabel("Return by").fill("14:15");
  const home = page.getByRole("group", { name: /^Return ·/ });
  await home.getByRole("combobox", { name: "Fare" }).selectOption("range");
  await home.getByLabel("Minimum (₹)").fill("0");
  await home.getByLabel("Maximum (₹)").fill("30");
  await page.getByText("Check my trip").click();
  const report = page.locator(".report");
  await expect(report).toContainText("₹1,250 – ₹1,280");
  await expect(report).toContainText("Possible budget overrun");
  await expect(report).toContainText("Known costs could exceed your budget by up to ₹20");
  await expect(report.locator(".finding.conflict")).toHaveCount(0);
});

test("a late projected return shows the next IST date without changing the travel date", async ({ page }) => {
  await example(page);
  const home = page.getByRole("group", { name: /^Return ·/ });
  await home.getByLabel("Minimum (min)").fill("650");
  await home.getByLabel("Maximum (min)").fill("670");
  await page.getByText("Check my trip").click();
  const report = page.locator(".report");
  await expect(report.locator(".metrics")).toContainText("2026-12-21 12:05 AM – 2026-12-21 12:25 AM");
  await expect(report.locator(".timeline")).toContainText("2026-12-21");
  await expect(report.getByText("Late return", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Travel date")).toHaveValue("2026-12-20");
});
