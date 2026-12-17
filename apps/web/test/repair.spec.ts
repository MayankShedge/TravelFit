import { expect, test, type Page } from "@playwright/test";
import { guestAuditRequest, guestAuditResponse, guestRepairRequest, guestRepairResponse } from "@travelfit/contracts";

const button = (p:Page,name:string) => p.getByRole("button",{name,exact:true});
const field = (p:Page,key:string) => p.locator('[data-field="'+key+'"]');
const delay = (p:Page) => p.getByLabel("Maximum delay for visit 1");
const suggest = (p:Page) => button(p,"Suggest repair");
const accept = (p:Page) => button(p,"Accept suggestion");
const response = (p:Page,path:string) => p.waitForResponse(r => r.url().endsWith(path) && r.request().method()==="POST");
async function capture(p:Page,name:string,selector=".repair") {
  if (process.env.TRAVELFIT_REVIEW) await p.locator(selector).screenshot({path:process.env.TRAVELFIT_REVIEW+"/"+name+".png"});
}

async function conflict(p:Page,kind:"complete"|"partial"|"repeat"="complete") {
  await p.goto("/");
  await button(p,"Custom itinerary").click();
  await button(p,"Load illustrative example").click();
  await field(p,"depart").fill("07:15");
  await field(p,"j0.minutes").selectOption("exact");
  const cave = p.locator(".visit").nth(1);
  await cave.locator("summary").click();
  await field(p,"v1.close.time").fill("12:30");
  if (kind === "partial") await field(p,"budget").fill("100");
  else await field(p,"v1.ticketCutoff").selectOption("none");
  if (kind === "repeat") {
    await field(p,"v1.name").fill("Hill garden");
    for (const i of [1,2]) {
      await field(p,"j"+i+".minutes").selectOption("exact");
      await p.locator(".travel fieldset").nth(i).getByLabel("Duration (min)").fill("20");
      await field(p,"j"+i+".fare").selectOption("exact");
      await p.locator(".travel fieldset").nth(i).getByLabel("Amount (₹)").fill("100");
    }
  }
  const pending = response(p,"/guest-audits");
  await button(p,"Check my trip").click();
  const res = await pending;
  expect(res.status()).toBe(200);
  expect(guestAuditResponse.parse(await res.json()).findings).toContainEqual(
    expect.objectContaining({code:"LATE_ARRIVAL",status:"conflict",lateMinutes:15}));
  await expect(delay(p)).toHaveValue("0");
  await expect(suggest(p)).toBeDisabled();
  return guestAuditRequest.parse(res.request().postDataJSON());
}

async function preview(p:Page,minutes="20") {
  await delay(p).selectOption(minutes);
  const pending = response(p,"/guest-repairs");
  await suggest(p).press("Enter");
  const res = await pending;
  expect(res.status()).toBe(200);
  expect(guestRepairRequest.parse(res.request().postDataJSON()).flexibility)
    .toEqual([{id:"v1",maxDelayMinutes:Number(minutes)}]);
  await expect(p.locator(".suggestion")).toBeFocused();
  return guestRepairResponse.parse(await res.json());
}

test("real complete repair changes one start and freshly audits", async ({page:p}) => {
  const original = await conflict(p);
  const sent = p.waitForRequest(r => r.url().endsWith("/guest-repairs") && r.method()==="POST");
  await capture(p,"01-conflict",".guest-summary");
  await delay(p).selectOption("20");
  await capture(p,"02-permission");
  const result = await preview(p);
  expect((await sent).postDataJSON()).toEqual({itinerary:original,flexibility:[{id:"v1",maxDelayMinutes:20}]});
  expect(result.outcome).toBe("meets_checked");
  expect(result.proposal?.change).toEqual({id:"v1",delayMinutes:15,
    from:original.stops[0]!.start,to:original.date+"T09:15+05:30"});
  expect(result.proposal?.resolved).toContainEqual({code:"LATE_ARRIVAL",path:"stops[0].start"});
  await expect(p.locator(".suggestion")).toContainText("under your assumptions");
  const panel = p.locator(".suggestion");
  for (const text of ["9:00 AM","9:15 AM","Delay of 15 min","Resolved by this change"]) await expect(panel).toContainText(text);
  await expect(field(p,"v0.start")).toHaveValue("09:00");
  await capture(p,"03-suggestion");
  for (const width of [320,390,768,1280]) {
    await p.setViewportSize({width,height:900});
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 390) await capture(p,"06-mobile");
  }
  const pending = response(p,"/guest-audits");
  await accept(p).press("Enter");
  const fresh = await pending;
  const expected = structuredClone(original);
  expected.stops[0]!.start = original.date+"T09:15+05:30";
  expect(fresh.request().postDataJSON()).toEqual(expected);
  const checked = guestAuditResponse.parse(await fresh.json());
  expect(checked.verdict).toBe("meets_checked");
  expect(checked.findings.every(f => f.status === "advisory")).toBe(true);
  // Independent evaluation time may differ. All other public audit fields must agree.
  expect(checked).toEqual({...result.proposal!.candidate,asOf:checked.asOf});
  await expect(p.getByText(/Updated trip checked/)).toBeVisible();
  await expect(field(p,"v0.start")).toHaveValue("09:15");
  await expect(accept(p)).toHaveCount(0);
  await capture(p,"05-accepted",".guest-summary");
});

test("real partial preview preserves budget and unknowns, then invalidates on permission and mode changes",async ({page:p}) => {
  await conflict(p,"partial");
  expect((await preview(p)).outcome).toBe("partial_conflict");
  await expect(p.locator(".suggestion")).toContainText("Remaining conflicts");
  await expect(p.locator(".suggestion")).toContainText("Still unknown");
  await capture(p,"04-partial");
  await delay(p).selectOption("30");
  await expect(accept(p)).toHaveCount(0);
  await button(p,"Catalogue").click();
  await expect(p.locator(".repair")).toHaveCount(0);
  await button(p,"Custom itinerary").click();
  await expect(delay(p)).toHaveValue("0");
});

test("real insufficient permission gives a bounded explanation and dismissal",async ({page:p}) => {
  await conflict(p);
  expect((await preview(p,"14")).outcome).toBe("exhausted");
  await expect(p.locator(".suggestion")).toContainText("within your limits");
  await expect(accept(p)).toHaveCount(0);
  await button(p,"Dismiss").press("Enter");
  await expect(suggest(p)).toBeFocused();
  await expect(field(p,"v0.start")).toHaveValue("09:00");
});

test("real repeated name repair keeps the edit on failed fresh audit (mock 503)",async ({page:p}) => {
  const original = await conflict(p,"repeat");
  await preview(p);
  await expect(p.locator(".suggestion")).toContainText("Visit 1 · Hill garden");
  await p.route("**/guest-audits",r => r.fulfill({status:503,json:{
    code:"AUDIT_BUSY",message:"Busy",requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab"}}),{times:1});
  const submissions: unknown[] = [];
  p.on("request",r => {
    if (r.url().endsWith("/guest-audits") && r.method()==="POST") submissions.push(r.postDataJSON());
  });
  await accept(p).evaluate(el => { (el as HTMLButtonElement).click(); (el as HTMLButtonElement).click(); });
  await expect(p.getByText(/retry the updated audit/)).toBeVisible();
  await expect(field(p,"v0.start")).toHaveValue("09:15");
  await expect(field(p,"v1.start")).toHaveValue("11:00");
  await expect(p.locator(".guest-summary")).toHaveCount(0);
  const expected = structuredClone(original);
  expected.stops[0]!.start = original.date+"T09:15+05:30";
  expect(submissions).toEqual([expected]);
  await button(p,"Check my trip").click();
  await expect(p.getByText(/Updated trip checked/)).toBeVisible();
  expect(submissions).toEqual([expected,expected]);
});

test("intercepted rate limit, cancellation and late response after budget edit",async ({page:p}) => {
  await conflict(p);
  await delay(p).selectOption("20");
  let attempts = 0;
  const stale = barrier();
  const held = barrier();
  const released = barrier();
  const gate = barrier();
  const done = barrier();
  const started = barrier();
  await p.route("**/guest-repairs",async route => {
    attempts++;
    if (attempts===1) return route.fulfill({status:429,headers:{"Retry-After":"42","Access-Control-Expose-Headers":"Retry-After"},json:{
      code:"RATE_LIMITED",message:"Busy",requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab"}});
    if (attempts===2) {
      held.resolve();
      await stale.promise;
      try { await route.fulfill({status:503,json:{
        code:"REQUEST_TIMEOUT",message:"Late",requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab"}}); }
      finally { released.resolve(); }
      return;
    }
    const real = await route.fetch();
    started.resolve();
    await gate.promise;
    try { await route.fulfill({response:real}); } finally { done.resolve(); }
  });
  await suggest(p).click();
  await expect(p.locator(".repair [role=alert]")).toContainText("42 seconds");
  expect(attempts).toBe(1);
  await suggest(p).evaluate(el => { (el as HTMLButtonElement).click(); (el as HTMLButtonElement).click(); });
  await held.promise;
  await expect(p.locator(".repair [role=status]")).toContainText("Checking permitted delays");
  await delay(p).selectOption("21");
  await suggest(p).press("Enter");
  await started.promise;
  stale.resolve();
  await released.promise;
  await expect(p.locator(".repair [role=alert]")).toHaveCount(0);
  await expect(suggest(p)).toBeDisabled();
  await field(p,"budget").fill("123");
  gate.resolve();
  await done.promise;
  await expect(p.getByText(/Itinerary changed/)).toBeVisible();
  await expect(accept(p)).toHaveCount(0);
  expect(attempts).toBe(3);
});

function barrier() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return {promise,resolve};
}

test("ten locked occurrences support keyboard selection, literal names and replacement",async ({page:p}) => {
  await p.setViewportSize({width:320,height:800});
  await p.goto("/");
  await button(p,"Custom itinerary").click();
  await field(p,"date").fill("2026-12-20");
  await field(p,"depart").fill("06:00");
  await field(p,"deadline").fill("22:00");
  await field(p,"budget").fill("500");
  for (let i=0;i<10;i++) {
    await button(p,"+ Add visit").click();
    await expect(field(p,"v"+i+".name")).toBeFocused();
    await field(p,"v"+i+".name").fill("<img src=x>"+"A".repeat(89));
    await field(p,"v"+i+".start").fill(String(8+i).padStart(2,"0")+":00");
    await p.locator(".visit summary").nth(i).click();
    await field(p,"v"+i+".open").selectOption("time");
    await field(p,"v"+i+".open.time").fill("18:00");
  }
  await button(p,"Check my trip").click();
  await expect(p.locator(".repair select")).toHaveCount(10);
  await expect(p.locator(".repair img")).toHaveCount(0);
  const last = p.getByLabel("Maximum delay for visit 10",{exact:true});
  // Native select type-ahead chooses the first “Up to” option without opening a platform menu.
  await last.press("u");
  await expect(last).toHaveValue("1");
  await expect(p.getByLabel("Maximum delay for visit 1",{exact:true})).toHaveValue("0");
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await button(p,"Remove visit 10").click();
  await expect(p.locator(".repair")).toHaveCount(0);
  await button(p,"Load illustrative example").click();
  await button(p,"Replace draft").click();
  await expect(p.locator(".visit")).toHaveCount(4);
  await expect(p.locator(".repair")).toHaveCount(0);
});
