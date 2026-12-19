import { expect, test, type Page } from "@playwright/test";
import { guestAuditRequest, guestAuditResponse } from "@travelfit/contracts";

const browse = (p: Page) => p.getByRole("button",{name:/Browse places/});
const button = (p: Page,name:string) => p.getByRole("button",{name,exact:true});
async function capture(p:Page,name:string) {
  if (process.env.TRAVELFIT_REVIEW) await p.screenshot({path:process.env.TRAVELFIT_REVIEW+"/"+name+".png"});
}

for (const width of [320,1280]) test("reference visits stay independent and unknown at "+width,async({page:p})=>{
  await p.setViewportSize({width,height:900});
  await p.goto("/");
  await button(p,"Custom itinerary").press("Enter");
  await p.getByLabel("Travel date").fill("2026-12-20");
  await p.getByLabel("Departure").fill("07:00");
  await p.getByLabel("Return by").fill("18:00");
  await p.getByLabel("Budget").fill("500");
  const museum="Chhatrapati Shivaji Maharaj Vastu Sangrahalaya";
  for (const [i,name] of [museum,"Gateway of India",museum].entries()) {
    await browse(p).press("Enter");
    await expect(p.getByText(/598 m apart in a straight line/)).toBeVisible();
    await expect(p.locator(".reference-panel a").first()).toHaveAttribute("href",/Q1071500&oldid=2494849483$/);
    if(i===0) {
      await p.locator(".reference-panel").evaluate(el=>el.scrollIntoView({block:"center"}));
      await capture(p,"south-mumbai-"+width);
    }
    expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await button(p,"Add "+name).press("Enter");
    const input=p.getByLabel("Attraction name").nth(i);
    await expect(input).toBeFocused();
    await expect(input).toHaveValue(name);
    await p.getByLabel("Planned start").nth(i).fill(["09:00","11:00","13:00"][i]!);
  }
  await expect(p.locator(".visit a")).toHaveCount(3);
  const response=p.waitForResponse(r=>r.url().endsWith("/guest-audits") && r.request().method()==="POST");
  await button(p,"Check my trip").click();
  const res=await response;
  expect(res.status()).toBe(200);
  const trip=guestAuditRequest.parse(res.request().postDataJSON());
  expect(trip.stops.map(s=>s.id)).toEqual(["v1","v2","v3"]);
  for (const stop of trip.stops) expect(stop).toMatchObject({duration:null,feePaise:null,hours:null});
  for (const leg of trip.legs) expect(leg).toEqual({duration:null,costPaise:null});
  expect(guestAuditResponse.parse(await res.json()).verdict).toBe("needs_confirmation");
  await expect(p.locator("#report-title")).toContainText("Needs confirmation");
  await p.getByLabel("Attraction name").first().fill("My own stop");
  await expect(p.locator(".visit a")).toHaveCount(2);
  await expect(p.locator("#report-title")).toHaveCount(0);
});

test("closing a delayed lookup and failing a new one leaves manual editing available",async({page:p})=>{
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  let count=0;
  await p.route("**/references",async route=>{
    if (++count===1) {
      const response=await route.fetch();
      await hold;
      await route.fulfill({response});
    } else await route.abort();
  });
  await p.goto("/");
  await button(p,"Custom itinerary").click();
  await browse(p).click();
  await expect.poll(()=>count).toBe(1);
  await p.getByRole("button",{name:/Hide places/}).click();
  await browse(p).click();
  await expect(p.getByText(/Places unavailable/)).toBeVisible();
  release();
  await button(p,"+ Add visit").click();
  await p.getByLabel("Attraction name").fill("Manual");
  await expect(p.getByText(/Places unavailable/)).toBeVisible();
  await expect(p.getByLabel("Attraction name")).toHaveValue("Manual");
  await expect(p.locator(".reference-panel")).toHaveCount(0);
});
