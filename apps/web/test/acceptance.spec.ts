import { expect, test, type Locator } from "@playwright/test";
import { auditRequest, auditResponse } from "@travelfit/contracts";

async function exact(group: Locator, label: string, value: string) {
  await group.getByRole("combobox", { name: label }).selectOption("exact");
  await group.getByRole("textbox", { name: label === "Travel time" ? /Duration/ : /Amount/ }).fill(value);
}

test("manual trip at 320px handles a real conflict, correction, failed refresh and recovery", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Connected");
  await page.getByLabel("Travel date").fill("2026-12-20");
  await page.getByLabel("Departure").fill("09:00");
  await page.getByLabel("Return by").fill("10:30");
  const budget = page.getByLabel("Budget");
  await budget.fill("-1");
  await page.getByRole("button", { name: /Add visit/ }).click();
  await page.getByLabel("Attraction", { exact: true }).selectOption("tf23_A");
  await page.getByLabel("Planned start").fill("09:30");
  await page.getByLabel("Stay (min)").fill("45");
  const check = page.getByText("Check my trip", { exact: true });
  await check.click();
  await expect(budget).toBeFocused();
  await expect(budget).toHaveAccessibleDescription(/two decimal places/);
  await budget.fill("250");
  for (const [name, fare] of [[/^Outbound ·/, "10.01"], [/^Return ·/, "20"]] as const) {
    const group = page.getByRole("group", { name });
    await exact(group, "Travel time", "30");
    await exact(group, "Fare", fare);
  }
  await exact(page.getByRole("group", { name: "Additional expenses" }), "Other costs", "0");
  const sent = page.waitForResponse(r => r.url().endsWith("/audits") && r.request().method() === "POST");
  await check.click();
  const response = await sent;
  expect(auditRequest.parse(response.request().postDataJSON()).legs[0]?.costPaise).toEqual([1001, 1001]);
  const result = auditResponse.parse(await response.json());
  expect(result.findings).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "OVER_CAP", overrunPaise: 3001 }),
    expect.objectContaining({ code: "RETURN_LATE", lateMinutes: 15 }),
  ]));
  const report = page.locator(".report");
  await expect(report).toContainText("over budget by at least ₹30.01");
  await expect(report).toContainText("Return is at least 15 minutes late");
  await report.getByText("Evidence & sources").press("Enter");
  await report.getByText(/Assumptions & estimates/).press("Enter");
  await expect(report.locator(".advisory").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await report.getByText("Review budget").press("Enter");
  await expect(budget).toBeFocused();
  expect((await budget.boundingBox())!.y).toBeGreaterThan((await page.locator(".banner").boundingBox())!.height);
  await budget.fill("280.01");
  await expect(report).toHaveCount(0);
  await page.getByLabel("Return by").fill("10:45");
  await page.route("**/catalogue", route => route.abort(), { times: 1 });
  await page.getByText("Refresh", { exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("connection");
  await expect(budget).toHaveValue("280.01");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("status")).toHaveText("Connected");
  await check.click();
  await expect(report).toContainText("Meets the checked requirements");
});

test("recovers from offline startup, malformed audit JSON and busy service without duplicating POST", async ({ page }) => {
  await page.route("**/catalogue", route => route.abort(), { times: 1 });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("connection");
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByText("Load four-stop demo").click();
  let posts = 0;
  page.on("request", request => { if (request.method() === "POST") posts++; });
  const check = page.getByText("Check my trip", { exact: true });
  await page.route("**/audits", route => route.fulfill({ contentType: "application/json", body: "{" }), { times: 1 });
  await check.click();
  await expect(page.getByRole("alert")).toContainText("could not be verified");
  await page.route("**/audits", route => route.fulfill({ status: 503, json: {
    code: "AUDIT_BUSY", message: "hidden test detail", requestId: "1ae785bd-85d3-40be-92e1-654f15ca7fa9",
  } }), { times: 1 });
  await check.click();
  await expect(page.getByRole("alert")).toContainText("busy");
  await expect(page.getByRole("alert")).not.toContainText("hidden test detail");
  await expect(page.getByLabel("Budget")).toHaveValue("1200");
  await check.click();
  await expect(page.locator(".report")).toContainText("Conflict found");
  expect(posts).toBe(3);
});
