import { expect,test,type Page } from "@playwright/test";
import { multiDayItinerary } from "@travelfit/contracts";

const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
const audit="**/api/v1/guest-multi-day-audits";
async function prepare(p:Page,three=false) {
  await p.goto("/audit");
  await button(p,"2–3 days").click();
  await button(p,"Load synthetic weekend example").click();
  await button(p,"+ Add visit on day 1").click();
  const field=(key:string)=>p.locator('[data-field="'+key+'"]');
  await field("v3name").fill("Moon lake");
  await field("v3start").fill("20:30");
  await field("v3duration").fill("30");
  await field("v3fee").fill("0");
  await p.getByText(/Opening hours & entry/).nth(1).click();
  await field("v3closed").selectOption("open");
  for(const key of ["open","close","lastEntry","ticketCutoff"]) await field("v3"+key).selectOption("none");
  await field("night0").selectOption("stay");
  await field("night0start").fill("22:00");
  await field("night0end").fill("07:00");
  await field("night0cost").fill("0");
  for(const [i,key] of ["v1>v3","v3>v2"].entries()) {
    await field(key+"depart").fill(i?"08:00":"20:00");
    await p.getByText(/Travel time, fare/).nth(i+1).click();
    await field(key+"window").selectOption("point");
    await field(key+"minutes").fill("15");
    await field(key+"fare").fill("50");
  }
  if(three) {
    await p.getByRole("combobox",{name:"Trip length"}).selectOption("3");
    await field("night1").selectOption("stay");
    await field("night1start").fill("20:00");
    await field("night1end").fill("07:00");
    await field("night1cost").fill("10");
    await field("day2").fill("100");
    await field("extra2").fill("0");
    await p.getByLabel("Departure day").last().selectOption("2");
    await p.getByText(/Travel time, fare/).last().click();
    await field("v2>@returnwindow").selectOption("point");
  }
  await button(p,"Check multi-day trip").click();
  await p.getByText("Reorder within days",{exact:true}).click();
  const panel=p.locator(".wk-sequence");
  for(const j of [1,2]) {
    await panel.locator("summary").filter({hasText:new RegExp("^Visit "+j+" .*Locked")}).click();
    await panel.getByLabel(new RegExp("Allow Visit "+j)).check();
  }
  await expect(panel).toContainText("0 of 3 supplied");
  return panel;
}
async function supply(p:Page) {
  const panel=p.locator(".wk-sequence");
  for(let i=0;i<3;i++){
    await panel.locator("summary").filter({hasText:/Missing$/}).first().click();
    await panel.getByLabel("Alternative travel (min)",{exact:true}).nth(i).fill("0");
    await expect(panel).toContainText("Incomplete");
    await panel.getByLabel("Alternative fare (₹)",{exact:true}).nth(i).fill("0");
  }
  await button(p,"Preview weekend order").click();
  await expect(panel).toContainText("Best order under your estimates");
}
async function expectReset(p:Page) {
  const panel=p.locator(".wk-sequence");
  await expect(panel.locator(".wk-comparison, input:checked, .wk-sequence h3")).toHaveCount(0);
  await panel.locator("summary").first().click();
  await expect(panel.locator("summary").filter({hasText:/Locked$/})).toHaveCount(3);
  for(const j of [1,2]) {
    await panel.locator("summary").filter({hasText:new RegExp("^Visit "+j+" .*Locked")}).click();
    await panel.getByLabel(new RegExp("Allow Visit "+j)).check();
  }
  await expect(panel).toContainText("0 of 3 supplied");
  await expect(button(p,"Accept order and recheck")).toHaveCount(0);
}
test("320px missing alternatives, qualified preview and explicit fresh replay",async({page:p})=>{
  await p.setViewportSize({width:320,height:760});
  const panel=await prepare(p);
  await button(p,"Preview weekend order").click();
  await expect(panel).toContainText("Best checked order so far");
  await expect(panel).toContainText("Orders missing connections · 1");
  await button(p,"Dismiss preview").click();
  await supply(p);
  await expect(panel).toContainText("2027-01-02");
  await expect(p.getByLabel("Place name").first()).toHaveValue("Lantern Pavilion");
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const sent=p.waitForRequest(r=>r.method()==="POST" && r.url().endsWith("/guest-multi-day-audits"));
  await button(p,"Accept order and recheck").click();
  const next=multiDayItinerary.parse((await sent).postDataJSON());
  expect(next.stops.map(s=>s.id)).toEqual(["v3","v1","v2"]);
  expect(next.overnights[0]).toMatchObject({kind:"stay",costPaise:[0,0]});
  await expect(p.getByLabel("Place name").first()).toHaveValue("Moon lake");
  await expect(p.locator(".audit-export")).toContainText("Accepted optimization · Best within permitted choices");
  await expectReset(p);
  await expect(p.getByRole("region",{name:"Multi-day audit"})).toContainText("Meets the checked requirements");
});
test("an edit during acceptance cancels replacement and preserves locked slots",async({page:p})=>{
  await prepare(p);
  await supply(p);
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  let arrived!:()=>void;
  const pending=new Promise<void>(resolve=>{arrived=resolve;});
  await p.route(audit,async route=>{
    const response=await route.fetch();
    arrived();
    await gate;
    await route.fulfill({response}).catch(()=>{});
  },{times:1});
  await button(p,"Accept order and recheck").click();
  await pending;
  await p.getByLabel("Whole trip budget").fill("99");
  release();
  await expect(p.locator(".wk-sequence")).toHaveCount(0);
  await button(p,"Check multi-day trip").click();
  await expect(p.getByRole("region",{name:"Multi-day audit"})).toContainText("Conflict found");
  await expect(p.getByLabel("Place name").first()).toHaveValue("Lantern Pavilion");
  await expect(p.getByLabel("Whole trip budget")).toHaveValue("99");
});

test("three-day sequencing retains both stays and day three return through keyboard acceptance",async({page:p})=>{
  const panel=await prepare(p,true);
  await supply(p);
  await expect(panel.locator(".wk-comparison")).toBeFocused();
  await expect(panel).toContainText("2027-01-04 16:00");
  const sent=p.waitForRequest(r=>r.method()==="POST" && r.url().endsWith("/guest-multi-day-audits"));
  await button(p,"Accept order and recheck").press("Enter");
  const plan=multiDayItinerary.parse((await sent).postDataJSON());
  expect(plan.stops.map(v=>[v.id,v.start.slice(0,16)])).toEqual([
    ["v3","2027-01-02T19:00"],["v1","2027-01-02T20:30"],["v2","2027-01-03T09:00"]]);
  expect(plan.overnights).toMatchObject([{kind:"stay",costPaise:[0,0]},{kind:"stay",costPaise:[1000,1000]}]);
  expect(plan.deadline).toBe("2027-01-04T17:00+05:30");
  await expect(p.getByLabel("Place name").first()).toHaveValue("Moon lake");
  await expect(p.locator(".audit-export")).toContainText("Accepted optimization · Best within permitted choices");
  await expectReset(p);
  await expect(p.getByRole("region",{name:"Multi-day audit"})).toContainText("Meets the checked requirements");
});

test("renamed endpoints cannot leak stale estimates into weekend sequencing",async({page:p})=>{
  await prepare(p);
  await p.getByLabel("Place name").first().fill("Edited");
  await button(p,"Check multi-day trip").click();
  await p.getByText("Reorder within days",{exact:true}).click();
  const sent=p.waitForRequest("**/guest-multi-day-sequences");
  await button(p,"Preview weekend order").click();
  const {itinerary}= (await sent).postDataJSON();
  for(const leg of itinerary.legs.slice(0,2)) expect(leg).toMatchObject({duration:null,costPaise:null,departures:null});
  expect(itinerary.legs[2]).toMatchObject({duration:[15,15],costPaise:[5000,5000]});
});
