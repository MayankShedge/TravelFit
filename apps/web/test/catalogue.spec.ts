import { createClient } from "../src/client";
import { example } from "../../../packages/contracts/test/example";
import { test, expect } from "@playwright/test";

for (const width of [1366, 390]) {
  test("real synthetic catalogue, keyboard and layout at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: Error[] = [];
    page.on("pageerror", error => errors.push(error));
    await page.goto("/audit");
    await expect(page.getByRole("status")).toHaveText("Connected");
    await expect(page.getByText("Synthetic demo")).toBeVisible();
    await expect(page.getByText("tf23_demo", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Trip Auditor" })).toBeVisible();
    const rows = page.locator("summary");
    await expect(rows).toHaveCount(4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const cards = await page.locator(".card").evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
    expect(cards[0] === cards[1]).toBe(width > 768);
    await rows.first().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("Opening hours").first()).toBeVisible();
    await page.getByLabel("Filter by destination").selectOption({ label: "Synthetic South" });
    await expect(rows).toHaveCount(2);
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(rows).toHaveCount(4);
    expect(errors).toEqual([]);
  });
}

test("loading, empty, dependency failure, retry and persistent demo label", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  await page.route("**/api/v1/catalogue", async route => {
    await gate;
    calls++;
    if (calls === 1) return route.fulfill({ json: { dataset: "synthetic", version: null, items: [] } });
    if (calls === 2) return route.fulfill({ status: 503, json: {
      code: "DATABASE_UNAVAILABLE", message: "Unavailable", requestId: "1ae785bd-85d3-40be-92e1-654f15ca7fa9",
    } });
    return route.continue();
  });
  await page.goto("/audit");
  await expect(page.getByText("Loading destinations…")).toBeVisible();
  const refresh = page.getByRole("button", { name: "Refresh" });
  await expect(refresh).toBeDisabled();
  await expect(page.getByRole("button", { name: "Custom itinerary" })).toBeEnabled();
  release();
  await expect(page.getByText("No attractions available yet")).toBeVisible();
  await refresh.click();
  await expect(page.getByRole("alert")).toContainText("service is unavailable");
  await expect(page.getByText("Synthetic demo")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("summary")).toHaveCount(4);
  expect(calls).toBe(3);
});

test("typed client treats evaluated conflicts as successful results", async () => {
  const client = createClient("http://127.0.0.1:14318");
  const signal = new AbortController().signal;
  expect((await client.live(signal)).data.status).toBe("live");
  expect((await client.ready(signal)).data.status).toBe("ready");
  const result = await client.audit(example, signal);
  expect(result.requestId).toBeTruthy();
  expect(result.data).toMatchObject({
    dataset: "synthetic", verdict: "conflict", version: example.version, knownCostPaise: [125000, 125000],
  });
});
