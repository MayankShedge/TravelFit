import {test,expect} from "@playwright/test";

for(const width of [320,390,768,1280]){
  test("landing navigation, demos and retained edits at "+width,async({page})=>{
    await page.setViewportSize({width,height:850});
    await page.route("**/api/v1/auth/session",r=>r.fulfill({json:{authenticated:false,csrfToken:"123."+"a".repeat(43)}}));
    await page.goto("/");
    const header=page.locator("header").first();
    await expect(header.getByRole("button",{name:"Sign in"})).toBeVisible();
    await expect(page.locator("#home-title")).toBeVisible();
    if(width<961) await header.getByRole("button",{name:"Menu"}).click();
    await header.locator("nav").getByText("Create account").click();
    await expect(page.getByRole("dialog").locator('[name="password"]')).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator("#faq summary").last().press("Enter");
    await expect(page.locator("#faq details[open]")).toContainText("Brevo");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);
    await page.getByText("Explore a demo").click();
    await page.getByRole("button",{name:/Compare changes/}).click();
    await expect(page.locator("#instruction")).toContainText("Step 4");
    await page.getByText("Day trip demo").click();
    await expect(page).toHaveURL(/\/audit$/);
    await expect(page.locator(".example-note:visible")).toContainText("Synthetic example");
    await page.getByLabel("Budget").fill("333");
    const home=page.getByRole("link",{name:"TravelFit home"});
    await home.click();
    await page.getByText("Day trip demo").click();
    await page.getByText("Keep my entries").click();
    await home.click();
    await page.getByText("Weekend demo").click();
    await expect(page.locator(".example-note:visible")).toContainText("Synthetic weekend");
    await home.click();
    await page.locator(".vista").getByText("Check my trip").click();
    await page.getByText("Single day",{exact:true}).click();
    await expect(page.getByLabel("Budget")).toHaveValue("333");
  });
}
