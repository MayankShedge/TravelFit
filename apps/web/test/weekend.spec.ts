import { expect, test, type Page } from "@playwright/test";

const endpoint="**/api/v1/guest-multi-day-audits";
const check=(p:Page)=>p.getByRole("button",{name:"Check multi-day trip"}).click();
const report=(p:Page)=>p.getByRole("region",{name:"Multi-day audit"});
async function load(p:Page) {
  await p.goto("/audit");
  await p.getByRole("button",{name:"2–3 days"}).click();
  await p.getByRole("button",{name:"Load synthetic weekend example"}).click();
}
test("320px overnight travel, dated budget conflict, corrections, uncertainty and mode switching",async({page:p})=>{
  await p.setViewportSize({width:320,height:760});
  await load(p);
  const cap=p.getByLabel("Daily budget").first();
  await cap.fill("400");
  await check(p);
  await expect(report(p)).toContainText("Conflict found");
  await expect(report(p)).toContainText("₹850 – ₹950");
  await report(p).getByText(/Schedule projections/).click();
  await expect(report(p)).toContainText("2027-01-03 06:00");
  await report(p).getByRole("button",{name:/Review Budget/}).click();
  await expect(cap).toBeFocused();
  await cap.fill("800");
  await expect(report(p)).toHaveCount(0);
  await check(p);
  await expect(report(p)).toContainText("Meets the checked requirements");
  await p.getByLabel("Night 1 ·").selectOption("unknown");
  await check(p);
  await expect(report(p)).toContainText("Needs confirmation");
  await report(p).getByRole("button",{name:/Review Night/}).first().click();
  await expect(p.getByLabel("Night 1 ·")).toBeFocused();
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await p.getByRole("button",{name:"Single day"}).click();
  await expect(p.getByRole("button",{name:"Custom itinerary"})).toBeVisible();
  await p.getByRole("button",{name:"2–3 days"}).click();
  await expect(cap).toHaveValue("800");
});

test("three days with a stay, explicit zero, unknown fare and navigation into collapsed controls",async({page:p})=>{
  await load(p);
  await p.getByRole("combobox",{name:"Trip length"}).selectOption("3");
  await p.getByLabel("Night 2 ·").selectOption("stay");
  await p.getByLabel("Stay starts").fill("20:00");
  await p.getByLabel("Ends next morning").fill("08:00");
  await p.getByLabel("Stay cost (₹)",{exact:true}).fill("0");
  await p.getByLabel("Daily budget").last().fill("100");
  await p.getByLabel("Additional expenses (₹)",{exact:true}).last().fill("0");
  await p.getByLabel("Departure day").last().selectOption("2");
  await p.getByText(/Travel time, fare/).last().click();
  await p.getByLabel("When do these estimates").last().selectOption("point");
  await p.getByLabel("Fare (₹)",{exact:true}).last().fill("");
  await p.getByText(/Travel time, fare/).last().click();
  await check(p);
  await expect(report(p)).toContainText("2027-01-04 16:00");
  await report(p).getByRole("button",{name:/Review Visit 2.*Return/}).click();
  await expect(p.getByLabel("Fare (₹)",{exact:true}).last()).toBeFocused();
  await p.getByLabel("Fare (₹)",{exact:true}).last().fill("0");
  await check(p);
  await expect(report(p)).toContainText("Meets the checked requirements");
});

test("manual entry, missing field focus and recoverable 413",async({page:p})=>{
  await p.goto("/audit");
  await p.getByRole("button",{name:"2–3 days"}).click();
  await check(p);
  await expect(p.getByLabel("First date")).toBeFocused();
  await p.getByLabel("First date").fill("2028-02-28");
  await p.getByLabel("Return by").fill("12:00");
  await p.getByText("+ Add visit on day 1").click();
  await p.getByLabel("Place name").fill("Synthetic hill");
  await p.getByLabel("Visit start").fill("12:00");
  await p.getByLabel("Departure time").first().fill("10:00");
  await p.getByLabel("Departure time").last().fill("11:00");
  await p.route(endpoint,route=>route.fulfill({status:413,json:{requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab",
    code:"BODY_TOO_LARGE",message:"Too large"}}),{times:1});
  await check(p);
  await expect(p.getByRole("alert")).toContainText("16 KiB");
  await expect(p.getByLabel("Place name")).toHaveValue("Synthetic hill");
  await check(p);
  await expect(report(p)).toContainText("2028-02-29");
  await expect(report(p)).toContainText("Daily subtotals exclude unassigned charges");
});

test("an in-flight edit prevents a late result replacing the revised draft",async({page:p})=>{
  await load(p);
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{ release=resolve; });
  await p.route(endpoint,async route=>{
    const response=await route.fetch();
    await gate;
    await route.fulfill({response}).catch(()=>{});
  },{times:1});
  const started=p.waitForRequest(r=>r.method()==="POST" && r.url().endsWith("/guest-multi-day-audits"));
  await check(p);
  await started;
  await p.getByLabel("Whole trip budget").fill("1");
  release();
  await expect(report(p)).toHaveCount(0);
  await check(p);
  await expect(report(p)).toContainText("Conflict found");
});

test("a delayed departure misses the overnight commitment despite a cross-midnight estimate window",async({page:p})=>{
  await load(p);
  await p.getByLabel("Break after visit").first().fill("300");
  await p.getByText(/Travel time, fare/).nth(1).click();
  await p.getByLabel("When do these estimates").nth(1).selectOption("range");
  await p.getByLabel("Valid from").fill("23:00");
  await p.getByLabel("Valid until").fill("01:00");
  await check(p);
  await expect(p.getByLabel("Valid until")).toBeFocused();
  await p.getByLabel("Ends next day").check();
  await check(p);
  await expect(report(p)).toContainText("Journey cannot cover the committed midnight");
  await expect(report(p)).toContainText("2027-01-02");
});

test("ten visits audit with an explicit eight-visit optimization boundary",async({page:p})=>{
  await load(p);
  const add=p.getByText("+ Add visit on day 2");
  for(let i=0;i<8;i++){
    await add.click();
    const time=String(10+i).padStart(2,"0")+":00";
    await p.getByLabel("Place name").last().fill("Synthetic stop");
    await p.getByLabel("Visit start").last().fill(time);
    await p.getByLabel("Departure time").nth(i+2).fill(time);
  }
  await expect(add).toBeDisabled();
  await p.getByLabel("Departure time").last().fill("18:00");
  await p.getByLabel("Return by").fill("19:00");
  await check(p);
  await expect(report(p)).toBeVisible();
  await expect(p.getByText("Reordering supports up to eight visits. Auditing supports ten.")).toBeVisible();
  await expect(p.getByRole("button",{name:"Preview weekend order"})).toHaveCount(0);
});

for(const edit of ["place","departure","date"]) test("weekend evidence after changing "+edit,async({page:p})=>{
  await load(p);
  if(edit==="place") await p.getByLabel("Place name").first().fill("New destination");
  if(edit==="departure") await p.getByLabel("Departure time").first().fill("16:00");
  if(edit==="date") {
    await p.getByLabel("First date").fill("2027-02-02");
    await check(p);
    await expect(p.getByRole("button",{name:"Confirm dated assumptions",exact:true})).toBeVisible();
    await expect(report(p)).toHaveCount(0);
    await p.getByRole("button",{name:"Confirm dated assumptions",exact:true}).click();
  }
  const sent=p.waitForRequest(endpoint);
  await check(p);
  const {legs}= (await sent).postDataJSON();
  const unknown={duration:null,costPaise:null,departures:null};
  if(edit==="date") {
    expect(legs[0].departures[0]).toContain("2027-02-02");
    await expect(report(p)).toContainText("Meets the checked requirements");
    return;
  }
  expect(legs[0]).toMatchObject(unknown);
  expect(legs[1]).toMatchObject(edit==="place"?unknown:{duration:[390,420],costPaise:[45000,45000]});
  expect(legs[2]).toMatchObject({duration:[30,30],costPaise:[5000,5000]});
  await expect(report(p)).toContainText("Needs confirmation");
  await p.getByText(/Travel time, fare/).first().click();
  await expect(p.locator('[data-field="@origin>v1fare"]')).toHaveValue("50");
  await p.getByLabel("When do these estimates apply?").first().selectOption("point");
  const retry=p.waitForRequest(endpoint);
  await check(p);
  expect((await retry).postDataJSON().legs[0]).toMatchObject({duration:[30,30],costPaise:[5000,5000]});
});

test("editing departure inside a range keeps its original bounds and explicit zero",async({page:p})=>{
  await load(p);
  await p.getByText(/Travel time, fare/).first().click();
  await p.getByLabel("When do these estimates").first().selectOption("range");
  await p.getByLabel("Valid from").fill("17:00");
  await p.getByLabel("Valid until").fill("18:30");
  await p.locator('[data-field="@origin>v1fare"]').fill("0");
  await p.getByLabel("Departure time").first().fill("17:30");
  const sent=p.waitForRequest(endpoint);
  await check(p);
  expect((await sent).postDataJSON().legs[0]).toMatchObject({costPaise:[0,0],
    departures:["2027-01-02T17:00+05:30","2027-01-02T18:30+05:30"]});
  await expect(report(p)).toContainText("Meets the checked requirements");
});
