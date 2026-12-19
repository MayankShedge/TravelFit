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
  await expect(p.locator(".visit a[href*=wikidata]")).toHaveCount(3);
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
  const help=p.locator(".assistance");
  await expect(p.locator(".visit a[href*=csmvs]")).toHaveCount(2);
  await expect(p.locator(".visit a[href*=mumbaicity]")).toHaveAttribute("rel","noopener noreferrer");
  await help.getByText("Visit 3 · "+museum,{exact:true}).press("Enter");
  await help.getByRole("button",{name:/Last admission · Visit 3/}).press("Enter");
  await expect(p.locator('[data-field="v2.lastEntry"]')).toBeFocused();
  await expect(p.locator('[data-field="v0.lastEntry"]')).toBeHidden();
  await help.getByText("Visit 1 → Visit 2",{exact:true}).press("Enter");
  await help.getByRole("button",{name:"Travel time · Visit 1 → Visit 2"}).press("Enter");
  await expect(p.locator('[data-field="j1.minutes"]')).toBeFocused();
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await p.getByLabel("Attraction name").first().fill("My own stop");
  await expect(p.locator(".visit a[href*=csmvs]")).toHaveCount(1);
  await expect(p.locator(".visit a[href*=wikidata]")).toHaveCount(2);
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

test("missing details shortcuts preserve zero, absent restrictions and the audited draft",async({page:p})=>{
  await p.setViewportSize({width:375,height:860});
  await p.goto("/");
  await button(p,"Custom itinerary").click();
  const field=(key:string)=>p.locator('[data-field="'+key+'"]');
  await field("date").fill("2026-12-20");
  await field("depart").fill("07:00");
  await field("deadline").fill("18:00");
  await field("budget").fill("500");
  await browse(p).click();
  await button(p,"Add Gateway of India").click();
  await field("v0.start").fill("09:00");
  await button(p,"Check my trip").click();
  const help=p.locator(".assistance");
  await help.getByRole("button",{name:/Ticket sales cutoff/}).press("Enter");
  await expect(field("v0.ticketCutoff")).toBeFocused();
  await expect(field("v0.ticketCutoff")).toHaveValue("unknown");
  await field("v0.ticketCutoff").selectOption("none");
  await field("v0.fee").selectOption("exact");
  const amount=p.locator(".admission").getByLabel("Amount (₹)");
  await amount.fill("0");
  await button(p,"Check my trip").click();
  await expect(help).toBeVisible();
  await expect(help.getByRole("button",{name:/Ticket sales cutoff|Admission price/})).toHaveCount(0);
  await help.evaluate(e=>e.scrollIntoView({block:"center"}));
  await capture(p,"assistance-mobile");
  await help.getByRole("button",{name:/Visit duration/}).press("Enter");
  await expect(field("v0.duration")).toBeFocused();
  await expect(amount).toHaveValue("0");
  await expect(field("v0.ticketCutoff")).toHaveValue("none");
  await expect(field("v0.start")).toHaveValue("09:00");
  await expect(field("budget")).toHaveValue("500");
  await expect(p.locator("#report-title")).toContainText("Needs confirmation");
});

test("illustrative user inputs on a reference remain uncertain through repair and optimization",async({page:p})=>{
  await p.goto("/");
  await button(p,"Custom itinerary").click();
  const field=(key:string)=>p.locator('[data-field="'+key+'"]');
  await field("date").fill("2026-12-20");
  await field("depart").fill("07:00");
  await field("deadline").fill("18:00");
  await field("budget").fill("500");
  await browse(p).click();
  await button(p,"Add Gateway of India").click();
  await field("v0.start").fill("09:00");
  await field("j0.minutes").selectOption("exact");
  await p.locator(".travel fieldset").first().getByLabel("Duration (min)").fill("125");
  await button(p,"Check my trip").click();
  await p.getByLabel("Maximum delay for visit 1").selectOption("10");
  await button(p,"Suggest repair").click();
  await button(p,"Accept suggestion").click();
  await expect(field("v0.start")).toHaveValue("09:05");
  await expect(p.locator("#report-title")).toContainText("Needs confirmation");
  await expect(p.locator(".assistance")).toContainText("Admission price");
  await expect(button(p,"Travel time · Origin → Visit 1")).toHaveCount(0);
  await p.locator(".optimizer > summary").press("Enter");
  await p.getByLabel("Shared from").fill("07:00");
  await p.getByLabel("Shared until").fill("18:00");
  await button(p,"Confirm for all journeys").click();
  await button(p,"Preview options").click();
  await expect(p.getByText("No option confirmed yet")).toBeVisible();
  await expect(button(p,"Accept and recheck")).toHaveCount(0);
  await expect(field("j0.minutes")).toHaveValue("exact");
  await expect(p.locator(".visit a[href*=mumbaicity]")).toHaveCount(1);
});
