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
  await page.goto("/audit");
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
  await page.getByRole("button", { name: "Add range for Admission" }).click();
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
  await page.goto("/audit");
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
  await expect(page.getByRole("textbox", { name: "Fare" }).nth(1)).toHaveValue("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("keeps separate drafts, surfaces errors in collapsed limits and preserves a failed submission", async ({ page }) => {
  await page.goto("/audit");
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
    await page.goto("/audit");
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

test.describe("Submitted guest reports", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("navigates independent operating findings and rechecks every correction in IST", async ({ page }) => {
    await page.goto("/audit");
    await custom(page).click();
    await example(page).click();
    const report = page.locator(".report");
    const cave = page.locator(".visit").nth(1);
    const { result } = await submit(page);
    await expect(report.locator(".finding")).toHaveCount(result.findings.length);
    await expect(report).toContainText("Based on your assumptions only");
    await expect(report).toContainText("Illustrative example");
    await expect(report).toContainText("6:15 PM – 6:45 PM");
    await expect(report).toContainText("Exit is at least 10 minutes late");
    await expect(report).toContainText("Ticket sales cutoff unknown");
    await report.getByText("Assessment details").press("Enter");
    await expect(report).toContainText(result.asOf);
    await expect(report).toContainText(result.inputVersion);
    await expect(report).toContainText(result.rulesVersion);
    await expect(report).not.toContainText("Catalogue");
    await report.locator(".timeline summary").nth(1).press("Enter");
    await expect(report.locator(".timeline details[open]").getByText("Assumed unrestricted")).toBeVisible();
    await report.locator(".finding.conflict button").press("Enter");
    const close = cave.getByLabel("Closing time");
    await expect(close).toBeFocused();
    await close.fill("12:30");
    await expect(report).toHaveCount(0);
    expect((await submit(page)).result.verdict).toBe("needs_confirmation");
    await cave.locator("summary").press("Enter");
    await report.locator(".finding.unknown button").press("Enter");
    const cutoff = cave.getByRole("combobox", { name: "Ticket sales cutoff", exact: true });
    await expect(cutoff).toBeFocused();
    await cutoff.selectOption("time");
    const time = cave.getByLabel("Ticket sales cutoff time");
    await time.fill("10:55");
    expect((await submit(page)).result.verdict).toBe("conflict");
    await expect(report).toContainText("Ticket purchase is at least 5 minutes late");
    await report.locator(".finding.conflict button").click();
    await expect(time).toBeFocused();
    await time.fill("11:00");
    expect((await submit(page)).result.verdict).toBe("meets_checked");
    await expect(report).toContainText("does not guarantee feasibility or safety");
    await button(page, "Catalogue").click();
    await expect(report).toHaveCount(0);
    await custom(page).click();
    await expect(report).toContainText("Meets the checked requirements");
  });

  test("shows an exact minimum overrun and a next-day return without hiding the cutoff gap", async ({ page }) => {
    await page.goto("/audit");
    await custom(page).click();
    await example(page).click();
    await page.getByLabel("Budget").fill("1374.99");
    const travel = page.locator(".travel fieldset").nth(4);
    await travel.getByLabel("Minimum (min)").fill("480");
    await travel.getByLabel("Maximum (min)").fill("500");
    await submit(page);
    const report = page.locator(".report");
    await expect(report).toContainText("over budget by at least ₹0.01");
    await expect(report).toContainText("2026-12-21 12:15 AM");
    await expect(report).toContainText("Ticket sales cutoff unknown");
    await report.getByText("Review budget", { exact: false }).click();
    await expect(page.getByLabel("Budget")).toBeFocused();
    await report.getByText("Review return deadline").click();
    await expect(page.getByLabel("Return by")).toBeFocused();
  });

  test("ten manual visits keep repeated names, unknowns, zero and ranges separate on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/audit");
    await custom(page).click();
    await page.getByLabel("Travel date").fill("2026-12-20");
    await page.getByLabel("Departure").fill("06:00");
    await page.getByLabel("Return by").fill("20:00");
    await page.getByLabel("Budget").fill("200");
    for (let i = 0; i < 10; i++) {
      await button(page, "+ Add visit").click();
      const visit = page.locator(".visit").nth(i);
      // Adding a visit schedules focus on the next animation frame.
      await expect(visit.getByLabel("Attraction name")).toBeFocused();
      await visit.getByLabel("Attraction name").fill(i === 0 ? "<img src=x>" + "X".repeat(89) : "Park");
      await visit.getByLabel("Planned start").fill(String(8 + i).padStart(2, "0") + ":00");
    }
    const free = page.locator(".visit").nth(1);
    await free.getByLabel("Admission (₹)").fill("0");
    const paid = page.locator(".visit").nth(2);
    await paid.getByRole("button", { name: "Add range for Admission" }).click();
    await paid.getByLabel("Minimum (₹)").fill("1.01");
    await paid.getByLabel("Maximum (₹)").fill("2.99");
    await expect(free.getByLabel("Admission (₹)")).toHaveValue("0");
    const { result } = await submit(page);
    const report = page.locator(".report");
    await expect(report.locator(".finding")).toHaveCount(result.findings.length);
    await expect(report.locator("img")).toHaveCount(0);
    await expect(report).not.toContainText("Illustrative");
    await expect(report).toContainText("Partial subtotal");
    await expect(report).toContainText("Projected arrival · Unknown");
    await expect(report.locator(".timeline h4").nth(9)).toHaveText("9. Park");
    const rows = report.locator(".costs dd");
    await expect(rows.nth(0)).toHaveText("Unknown");
    await expect(rows.nth(1)).toHaveText("₹0");
    await expect(rows.nth(2)).toHaveText("₹1.01 – ₹2.99");
    for (const [name, field] of [["visit 1 · entry fee", "v0.fee"], ["visit 2 · visit duration", "v1.duration"],
      ["outbound travel time", "j0.minutes"], ["visit 4 · opening hours", "v3.closed"]] as const) {
      await report.getByRole("button", { name: "Review " + name, exact: true }).press("Enter");
      await expect(page.locator('[data-field="' + field + '"]')).toBeFocused();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test("retains the guest draft after invalid data, rejected requests and timeout", async ({ page }) => {
    await page.goto("/audit");
    await custom(page).click();
    await example(page).click();
    for (const [status, code, message] of [[200, "bad", "could not be verified"], [422, "INVALID_ITINERARY", "Check the times"],
      [429, "RATE_LIMITED", "Too many checks"], [503, "AUDIT_BUSY", "busy"]] as const) {
      await page.route(post, r => r.fulfill({ status, json: { code, message: "Error",
        requestId: "df556dc0-728b-4871-8351-c0d51c06b9ab" } }), { times: 1 });
      await check(page).click();
      await expect(page.getByRole("alert")).toContainText(message);
      await expect(page.getByLabel("Attraction name").nth(1)).toHaveValue("Cave walk");
    }
    await page.route(post, async route => {
      await new Promise(resolve => setTimeout(resolve, 5300));
      await route.abort();
    }, { times: 1 });
    await check(page).click();
    await expect(page.getByRole("alert")).toContainText("timed out", { timeout: 7000 });
    await expect(page.getByLabel("Budget")).toHaveValue("2000");
    await expect(page.locator(".report")).toHaveCount(0);
  });
});

test("keyboard entry keeps range drafts separate from submitted single values", async ({page})=>{
  await page.goto("/audit");
  await custom(page).click();
  await example(page).click();
  const field=(key:string)=>page.locator('[data-field="'+key+'"]');
  const outbound=page.locator(".travel fieldset").first();
  const fare=field("j0.fare");
  await fare.fill("0.29");
  await outbound.getByRole("button",{name:"Add range for Fare"}).press("Enter");
  const high=field("j0.fare.high");
  await check(page).click();
  await expect(high).toBeFocused();
  await high.fill("0.28");
  await expect(high).toHaveAccessibleDescription(/at least/);
  await high.fill("1.49");
  await outbound.getByRole("button",{name:"Use single for Fare"}).press("Enter");
  await expect(high).toHaveCount(0);
  await expect(outbound).toContainText("Previous maximum 1.49 is excluded");
  await field("v0.duration").clear();
  await field("extras").fill("0");
  await field("extras.high").fill("0");
  const first=await submit(page);
  expect(first.request.legs[0]!.costPaise).toEqual([29,29]);
  expect(first.request.stops[0]!.duration).toBeNull();
  await outbound.getByRole("button",{name:"Restore range for Fare"}).press("Enter");
  await expect(page.locator(".guest-summary")).toHaveCount(0);
  await expect(high).toHaveValue("1.49");
  await expect(fare).toHaveValue("0.29");
  await field("v0.duration").fill("20");
  await field("j1.fare").clear();
  await field("v0.fee").fill("0.001");
  await check(page).click();
  await expect(field("v0.fee")).toBeFocused();
  await field("v0.fee").fill("0");
  const second=await submit(page);
  expect(second.request.legs[0]!.costPaise).toEqual([29,149]);
  expect(second.request.legs[1]!.costPaise).toBeNull();
  expect(second.request.stops[0]!).toMatchObject({duration:20,feePaise:[0,0]});
});
