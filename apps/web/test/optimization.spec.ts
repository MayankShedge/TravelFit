import { test,expect,type Page } from "@playwright/test";
import { guestAuditRequest, guestAuditResponse, guestOptimizationResponse } from "@travelfit/contracts";
import { previewGuestOptimization, previewValidatedSequence } from "../../api/src/audits/optimization";
import { auditGuest } from "../../api/src/audits/guest";
import { asOf } from "../../api/test/repair.fixture";

const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
const field=(p:Page,name:string)=>p.locator('[data-field="'+name+'"]');
const preview=(p:Page)=>button(p,"Preview options");
const accept=(p:Page)=>button(p,"Accept and recheck");
const opt="**/guest-optimizations";
const audit="**/guest-audits";
async function capture(p:Page,file:string,selector=".optimizer") {
  if (process.env.TRAVELFIT_REVIEW) await p.locator(selector).screenshot({path:process.env.TRAVELFIT_REVIEW+"/"+file+".png"});
}
async function setup(p:Page, exactOutbound=false, repeat=false) {
  await p.goto("/audit");
  await button(p,"Custom itinerary").click();
  await button(p,"Load illustrative example").click();
  if (repeat) {
    await p.locator(".visit").nth(2).locator("summary").first().click();
    await field(p,"v2.name").fill("Hill garden");
    for (const i of [2,3]) {
      const leg=p.locator(".travel fieldset").nth(i);
      await leg.getByLabel("Travel time (min)").fill("20");
      await leg.getByLabel("Fare (₹)").fill("100");
    }
  }
  if (exactOutbound) {
    await p.locator(".travel fieldset").first().getByRole("button",{name:"Use single for Travel time"}).click();
    await p.locator(".travel fieldset").first().getByLabel("Travel time (min)").fill("150");
  }
  await button(p,"Check my trip").click();
  if (exactOutbound) {
    await p.getByRole("button",{name:/Jump to findings/}).press("Enter");
    await expect(p.getByRole("heading",{name:"What to review"})).toBeFocused();
  }
  await p.locator(".optimizer > summary").press("Enter");
  await p.getByLabel("Preference for 2. Cave walk").selectOption("optional");
  await p.getByLabel("Priority for 2. Cave walk").fill("7");
  await p.getByLabel("Shared from").fill("06:30");
  await p.getByLabel("Shared until").fill("19:00");
  await button(p,"Confirm for all journeys").click();
}
async function shortcut(p:Page,end="10:00",file?:string) {
  await preview(p).click();
  await expect(p.getByText("No option confirmed yet")).toBeVisible();
  if (file) await capture(p,file);
  await p.getByRole("button",{name:/Add shortcut 1. Hill garden → 3. Local museum/}).click();
  await p.locator(".opt-shortcut").getByLabel("Travel time (min)").fill("30");
  await p.locator(".opt-shortcut").getByLabel("Fare (₹)").fill("0");
  await p.getByLabel("Shortcut 1 from").fill("09:00");
  await p.getByLabel("Shortcut 1 until").fill(end);
}
async function mock(p:Page) {
  await p.route(opt,r=>r.fulfill({json:previewGuestOptimization(r.request().postDataJSON(),asOf)}));
}
for (const mobile of [false,true]) test("real preview, explicit acceptance and fresh replay "+(mobile?"mobile":"desktop"),async({page:p})=>{
  if (mobile) await p.setViewportSize({width:375,height:820});
  await setup(p);
  const suffix=mobile?"-mobile":"";
  await capture(p,"preferences"+suffix);
  await shortcut(p,"10:00","missing"+suffix);
  await capture(p,"shortcut"+suffix);
  const pending=p.waitForResponse(r=>r.url().endsWith("/guest-optimizations") && r.request().method()==="POST");
  await preview(p).press("Enter");
  const response=await pending;
  expect(response.status()).toBe(200);
  const result=guestOptimizationResponse.parse(await response.json());
  expect(result.status).toBe("proven_optimum");
  await expect(p.locator(".opt-result")).toBeFocused();
  await expect(p.locator(".visit")).toHaveCount(4);
  await capture(p,"comparison"+suffix);
  await p.getByText("Selected journeys and departure windows").click();
  await capture(p,"preview"+suffix);
  const printText=()=>p.evaluate(()=>{
    window.dispatchEvent(new Event("beforeprint"));
    const body=document.querySelector(".print-audit")!.textContent;
    window.dispatchEvent(new Event("afterprint"));
    return body;
  });
  expect(await printText()).toContain("Cave walk");
  expect(await printText()).not.toContain("Accepted optimization");
  if (mobile) expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const next=p.waitForRequest(r=>r.url().endsWith("/guest-audits") && r.method()==="POST");
  await accept(p).press("Enter");
  const sent=guestAuditRequest.parse((await next).postDataJSON());
  expect(sent.stops.map(s=>s.id)).toEqual(["v1","v3","v4"]);
  expect(sent.legs[1]).toEqual({duration:[30,30],costPaise:[0,0]});
  expect(sent.extrasPaise).toEqual([20000,30000]);
  await expect(p.getByText(/Fresh audit complete/)).toBeVisible();
  await expect(p.locator(".visit")).toHaveCount(3);
  await expect(p.getByText(/Accepted alternative journey/)).toContainText("09:00 – 10:00");
  await capture(p,"accepted"+suffix,".guest-summary .overview");
  const acceptedText=await printText();
  expect(acceptedText).not.toContain("Cave walk");
  expect(acceptedText).toContain("Accepted optimization · Best within permitted choices");
  if (mobile) return;
  await field(p,"depart").fill("06:20");
  await field(p,"budget").fill("1100");
  const revised=p.waitForResponse(r=>r.url().endsWith("/guest-audits"));
  await button(p,"Check my trip").click();
  const responseAfterEdit=await revised;
  expect(responseAfterEdit.request().postDataJSON().legs).toEqual(Array(4).fill({duration:null,costPaise:null}));
  expect(await responseAfterEdit.json()).toMatchObject({knownCostPaise:[25000,35000],costComplete:false,returnAt:null});
  await expect(p.locator("#report-title")).toContainText("Needs confirmation");
  await expect(p.locator(".travel fieldset").first().getByLabel("Fare (₹)")).toHaveValue("400");
  await p.getByRole("button",{name:/Confirm journey 1 estimates for .*06:20/}).click();
  const confirmed=p.waitForRequest(audit);
  await button(p,"Check my trip").click();
  expect((await confirmed).postDataJSON().legs).toEqual(sent.legs);
  await expect(p.locator("#report-title")).toContainText("Conflict");
});

test("real uncovered shortcut, explicit dismissal and individual overrides",async({page:p})=>{
  await setup(p);
  await mock(p);
  await shortcut(p,"09:59");
  await p.unroute(opt);
  await preview(p).click();
  await expect(p.getByText(/Reconfirm departure windows/)).toBeVisible();
  await capture(p,"uncertain");
  await expect(accept(p)).toHaveCount(0);
  await button(p,"Dismiss preview").click();
  await expect(p.locator(".visit")).toHaveCount(4);
  await p.locator("summary").filter({hasText:/Individual windows/}).click();
  await p.getByLabel("Journey 1 until").fill("06:30");
  await expect(p.getByLabel("Journey 2 until")).toHaveValue("19:00");
  await field(p,"alt0.fare").fill("0.29");
  await expect(p.getByLabel("Shortcut 1 from")).toHaveValue("");
  await expect(p.getByLabel("Shortcut 1 until")).toHaveValue("");
  await expect(p.getByLabel("Journey 2 until")).toHaveValue("19:00");
});

test("failed and uncovered replays preserve the original and require reconfirmation",async({page:p})=>{
  await setup(p);
  await mock(p);
  await shortcut(p);
  await preview(p).click();
  await p.route(audit,r=>r.fulfill({status:503,json:{code:"AUDIT_BUSY",message:"Busy",
    requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab"}}),{times:1});
  await accept(p).click();
  await expect(p.getByText(/original itinerary is unchanged/)).toBeVisible();
  await expect(p.locator(".visit")).toHaveCount(4);
  await preview(p).click();
  await p.route(audit,r=>{
    const result=auditGuest(r.request().postDataJSON(),asOf).response;
    result.schedule.stops[0]!.completion![1]="2026-12-20T10:01+05:30";
    return r.fulfill({json:result});
  });
  await accept(p).click();
  await expect(p.getByText(/Reconfirm departure windows/)).toBeVisible();
  await expect(p.locator(".visit")).toHaveCount(4);
  await expect(p.getByText(/Fresh audit complete/)).toHaveCount(0);
  await capture(p,"reconfirm",".opt-warning");
});

test("rate limit, stale preview, dismissal and stale acceptance never replace edits",async({page:p})=>{
  await setup(p);
  await mock(p);
  await p.route(opt,r=>r.fulfill({status:429,headers:{"Retry-After":"17","Access-Control-Expose-Headers":"Retry-After"},json:{
    code:"RATE_LIMITED",message:"Wait",requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab"}}),{times:1});
  await preview(p).click();
  await expect(p.getByText(/Wait 17 seconds/)).toBeVisible();
  const gate=barrier();
  await p.route(opt,async r=>{
    const json=previewGuestOptimization(r.request().postDataJSON(),asOf);
    await gate.promise;
    await r.fulfill({json});
  },{times:1});
  const pending=p.waitForRequest(opt);
  await preview(p).click();
  await pending;
  await button(p,"Cancel").click();
  await p.getByLabel("Priority for 2. Cave walk").fill("80");
  gate.resolve();
  await shortcut(p);
  await preview(p).click();
  await button(p,"Dismiss preview").click();
  await expect(p.locator(".visit")).toHaveCount(4);
  await expect(p.getByLabel("Priority for 2. Cave walk")).toHaveValue("80");
  await preview(p).click();
  const delay=barrier();
  let calls=0;
  await p.route(audit,async r=>{
    calls++;
    const json=auditGuest(r.request().postDataJSON(),asOf).response;
    await delay.promise;
    await r.fulfill({json});
  });
  const sent=p.waitForRequest(audit);
  await accept(p).evaluate(el=>{(el as HTMLButtonElement).click();(el as HTMLButtonElement).click();});
  await sent;
  await field(p,"budget").fill("3456");
  delay.resolve();
  await expect(p.getByText(/Itinerary changed/)).toBeVisible();
  await expect(p.locator(".visit")).toHaveCount(4);
  await expect(field(p,"budget")).toHaveValue("3456");
  expect(calls).toBe(1);
});

function barrier() {
  let resolve!:()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  return {resolve,promise};
}

test("distinguishes a qualified selection from a locked infeasible itinerary",async({page:p})=>{
  await setup(p);
  await mock(p);
  await p.getByLabel("Preference for 2. Cave walk").selectOption("mandatory");
  await preview(p).click();
  await expect(p.getByText("No selection meets your requirements")).toBeVisible();
  await expect(accept(p)).toHaveCount(0);
  await button(p,"Edit preferences").click();
  await p.getByLabel("Preference for 2. Cave walk").selectOption("optional");
  await p.getByLabel("Priority for 2. Cave walk").fill("7");
  await shortcut(p);
  await p.getByLabel("Preference for 4. Lake viewpoint").selectOption("optional");
  await p.getByLabel("Priority for 4. Lake viewpoint").fill("1");
  await preview(p).click();
  await expect(p.getByText(/A checked option/)).toBeVisible();
  await expect(p.getByText("Best match for your priorities")).toHaveCount(0);
  await expect(accept(p)).toBeVisible();
});

test("edits invalidate a qualified preview and a later departure needs reconfirmation",async({page:p})=>{
  await setup(p);
  await mock(p);
  await shortcut(p);
  await preview(p).click();
  await button(p,"Edit preferences").click();
  await p.getByLabel("Priority for 2. Cave walk").fill("100");
  await expect(accept(p)).toHaveCount(0);
  await p.getByLabel("Preference for 1. Hill garden").selectOption("optional");
  await p.getByLabel("Preference for 3. Local museum").selectOption("optional");
  await p.getByLabel("Preference for 4. Lake viewpoint").selectOption("optional");
  await expect(p.getByText("Keep at least one mandatory visit.")).toBeVisible();
  for (const name of ["1. Hill garden","3. Local museum","4. Lake viewpoint"]) {
    await p.getByLabel("Preference for "+name).selectOption("mandatory");
  }
  await preview(p).click();
  await accept(p).click();
  await expect(p.getByText(/Fresh audit complete/)).toBeVisible();
  await field(p,"v0.start").fill("09:01");
  await button(p,"Check my trip").click();
  await expect(p.getByText(/Reconfirm departure windows for journey 2/)).toBeVisible();
  await expect(p.locator("#report-title")).toContainText("Needs confirmation");
  await expect(p.getByText(/Fresh audit complete/)).toHaveCount(0);
});

test("320px keyboard workflow qualifies repair and edited transport after acceptance",async({page:p})=>{
  await p.setViewportSize({width:320,height:800});
  await setup(p,true);
  await mock(p);
  const width=async()=>expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const priority=p.getByLabel("Priority for 2. Cave walk");
  await priority.fill("101");
  await preview(p).press("Enter");
  await expect(priority).toHaveAttribute("aria-invalid","true");
  await expect(priority).toHaveAccessibleDescription("Enter a priority from 1 to 100.");
  await priority.fill("7");
  await width();
  await shortcut(p,"10:00","missing-320");
  await width();
  await preview(p).press("Enter");
  await expect(p.locator(".opt-result")).toBeFocused();
  await width();
  await capture(p,"comparison-320");
  await accept(p).press("Enter");
  await expect(p.getByText(/Fresh audit complete/)).toBeVisible();
  await button(p,"Catalogue").click();
  await button(p,"Custom itinerary").click();
  await expect(p.getByText(/Accepted alternative journey/)).toContainText("09:00 – 10:00");
  // Exact 150 minutes moves arrival from 09:00 to 09:05.
  await field(p,"depart").fill("06:35");
  await button(p,"Check my trip").click();
  await p.getByLabel("Maximum delay for visit 1").selectOption("30");
  await button(p,"Suggest repair").click();
  await expect(p.getByText("Delay needs journey confirmation")).toBeVisible();
  await width();
  await button(p,"Accept suggestion").click();
  await expect(p.locator("#report-title")).toContainText("Needs confirmation");
  await expect(p.getByText(/Reconfirm departure windows for journey 2/)).toBeVisible();
  await capture(p,"repair-320",".guest-summary .overview");
  await p.locator(".travel fieldset").nth(1).getByLabel("Fare (₹)").fill("10");
  await button(p,"Check my trip").click();
  await expect(p.locator("#report-title")).toContainText("Needs confirmation");
  await width();
});

test("superseded preview, unavailable API and inconsistent shortcuts leave the draft intact",async({page:p})=>{
  await setup(p);
  await mock(p);
  await shortcut(p);
  for (const failure of ["offline","invalid","inconsistent","reversed"]) {
    await p.route(opt,r=>{
      if (failure==="offline") return r.abort();
      if (failure==="invalid") return r.fulfill({json:{status:"proven_optimum"}});
      const json=previewGuestOptimization(r.request().postDataJSON(),asOf);
      const edge=json.recommendation!.journeys[1]!;
      if (failure==="reversed") [edge.from,edge.to]=[edge.to,edge.from];
      else edge.costPaise=[1,1];
      return r.fulfill({json});
    },{times:1});
    await preview(p).click();
    await expect(p.locator(".optimizer [role=alert]")).toContainText("original itinerary is unchanged");
    await expect(accept(p)).toHaveCount(0);
    await expect(p.locator(".visit")).toHaveCount(4);
    await expect(p.locator(".opt-shortcut").getByLabel("Fare (₹)")).toHaveValue("0");
  }
  for (const close of [true,false]) {
    const started=barrier(),release=barrier(),done=barrier();
    await p.route(opt,async r=>{
      const json=previewGuestOptimization(r.request().postDataJSON(),asOf);
      started.resolve();
      await release.promise;
      await r.fulfill({json});
      done.resolve();
    },{times:1});
    await preview(p).click();
    await started.promise;
    if (close) await p.locator(".optimizer > summary").press("Enter");
    else await field(p,"budget").fill("3000");
    release.resolve();
    await done.promise;
    if (close) {
      await p.locator(".optimizer > summary").press("Enter");
      await expect(preview(p)).toBeVisible();
    }
    await expect(accept(p)).toHaveCount(0);
  }
  await expect(field(p,"budget")).toHaveValue("3000");
  await expect(p.locator(".visit")).toHaveCount(4);
});

async function partialShortcut(p:Page,width:number,repeat=false) {
  await p.setViewportSize({width,height:850});
  let requests=0;
  p.on("request",r=>{if(r.url().endsWith("/guest-optimizations") && r.method()==="POST") requests++;});
  await setup(p,false,repeat);
  const counts=p.getByRole("region",{name:"Alternative journeys"}).getByRole("status");
  await expect(counts).toHaveText("1 missing · 0 incomplete · 0 supplied");
  await p.getByRole("button",{name:"Add shortcut 1. Hill garden → 3. "+(repeat?"Hill garden":"Local museum")}).press("Enter");
  const shortcut=p.locator(".opt-shortcut");
  const minutes=shortcut.getByLabel("Travel time (min)");
  await expect(minutes).toBeFocused();
  await minutes.fill("20");
  await shortcut.getByRole("button",{name:"Add range for Travel time"}).click();
  await shortcut.getByLabel(/Travel time · Maximum/).fill("30");
  const confirm=async()=>{
    await p.getByLabel("Shortcut 1 from").fill("09:00");
    await p.getByLabel("Shortcut 1 until").fill("10:00");
  };
  await confirm();
  await expect(counts).toHaveText("0 missing · 1 incomplete · 0 supplied");
  await expect(shortcut).toContainText("Unknown fare");
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(requests).toBe(0);
  return {counts,shortcut,confirm};
}

for (const width of [320,1280]) test("proactive coverage and editable unknown fare at "+width,async({page:p})=>{
  const {counts,shortcut,confirm}=await partialShortcut(p,width);
  await mock(p);
  const sent=p.waitForRequest(r=>r.url().endsWith("/guest-optimizations") && r.method()==="POST");
  await preview(p).click();
  expect((await sent).postDataJSON().alternatives[0]).toMatchObject({duration:[20,30],costPaise:null});
  await button(p,"Edit preferences").click();
  await shortcut.getByLabel("Fare (₹)").fill("0");
  await expect(p.getByLabel("Shortcut 1 from")).toHaveValue("");
  await confirm();
  await expect(counts).toHaveText("0 missing · 0 incomplete · 1 supplied");
  await p.getByLabel("Preference for 2. Cave walk").selectOption("mandatory");
  await expect(shortcut).toHaveCount(0);
  await expect(counts).toHaveCount(0);
});

test("limits initial suggestions and exposes remaining directed pairs on demand",async({page:p})=>{
  await setup(p);
  for(const name of ["1. Hill garden","3. Local museum"]) {
    await p.getByLabel("Preference for "+name).selectOption("optional");
    await p.getByLabel("Priority for "+name).fill("5");
  }
  const add=p.getByRole("button",{name:/^Add shortcut /});
  await expect(add).toHaveCount(3);
  await p.getByText("More missing shortcuts (3)").press("Enter");
  await expect(add).toHaveCount(6);
  await add.last().click();
  await p.getByRole("button",{name:/Remove shortcut/}).click();
  await expect(p.getByRole("region",{name:"Alternative journeys"})).toBeFocused();
});

// Separate server group keeps the real per-client optimization quota intact.
for (const width of [320,1280]) test("@coverage real partial evidence to accepted repeat visit at "+width,async({page:p})=>{
  const {counts,shortcut,confirm}=await partialShortcut(p,width,true);
  const post=(path:string)=>p.waitForResponse(r=>r.url().endsWith(path) && r.request().method()==="POST");
  const compare=async()=>{
    const pending=post("/guest-optimizations");
    await preview(p).click();
    const response=await pending;
    expect(response.status()).toBe(200);
    return guestOptimizationResponse.parse(await response.json());
  };
  const partial=await compare();
  expect(partial).toMatchObject({status:"none_found",search:{complete:true,evidenceLimited:true},
    suppliedUnknown:[{from:"v1",to:"v3",costUnknown:true,durationUnknown:false}]});
  await expect(p.getByText("No option confirmed yet")).toBeVisible();
  await expect(p.getByText(/Some times, costs or restrictions/)).toBeVisible();
  await expect(p.getByText(/The search limit/)).toHaveCount(0);
  await expect(accept(p)).toHaveCount(0);
  await button(p,"Edit preferences").click();
  await shortcut.getByLabel("Fare (₹)").fill("0");
  await expect(p.getByLabel("Shortcut 1 until")).toHaveValue("");
  await confirm();
  await expect(counts).toHaveText("0 missing · 0 incomplete · 1 supplied");
  const result=await compare();
  expect(result.status).toBe("proven_optimum");
  const proposal=result.recommendation!;
  expect(proposal.selected).toEqual(["v1","v3","v4"]);
  expect(proposal.journeys[1]).toMatchObject({from:"v1",to:"v3",duration:[20,30],costPaise:[0,0]});
  await expect(p.locator(".visit")).toHaveCount(4);
  const pending=post("/guest-audits");
  await accept(p).press("Enter");
  const response=await pending;
  expect(response.status()).toBe(200);
  const sent=guestAuditRequest.parse(response.request().postDataJSON());
  expect(sent.stops.map(s=>s.id)).toEqual(proposal.selected);
  expect(sent.legs[1]).toEqual({duration:[20,30],costPaise:[0,0]});
  const fresh=guestAuditResponse.parse(await response.json());
  expect(fresh).toEqual({...proposal.audit,asOf:fresh.asOf});
  await expect(p.getByText(/Fresh audit complete/)).toBeVisible();
  await expect(p.locator(".visit")).toHaveCount(3);
  for (const [i,name] of ["Hill garden","Hill garden","Lake viewpoint"].entries()) {
    await expect(field(p,"v"+i+".name")).toHaveValue(name);
  }
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});

async function sequenceSetup(p:Page) {
  await p.goto("/audit");
  await button(p,"Custom itinerary").click();
  await button(p,"Load illustrative example").click();
  await p.locator(".visit").nth(1).locator("summary").first().click();
  await field(p,"v1.ticketCutoff").selectOption("none");
  await button(p,"Check my trip").click();
  await p.locator(".optimizer > summary").press("Enter");
  await button(p,"Reorder visits").click();
  await expect(p.locator(".movement summary").filter({hasText:"Locked"})).toHaveCount(4);
  await p.getByLabel("Shared from").fill("06:30");
  await p.getByLabel("Shared until").fill("19:00");
  await button(p,"Confirm for all journeys").click();
  for (const i of [0,1]) {
    const row=p.locator(".movement").nth(i);
    await row.locator("summary").press("Enter");
    await row.getByRole("checkbox").first().press("Space");
    if (!i) await expect(p.locator(".opt-coverage")).toHaveCount(0);
  }
  await expect(p.locator(".coverage-counts")).toContainText("3 missing");
}

for (const width of [320,1280]) test("@sequence real permission, evidence and accepted order at "+width,async({page:p})=>{
  await p.setViewportSize({width,height:850});
  await sequenceSetup(p);
  await preview(p).click();
  await expect(p.getByText("No option confirmed yet")).toBeVisible();
  await expect(p.getByText(/Some orders lack usable estimates/)).toBeVisible();
  await expect(accept(p)).toHaveCount(0);
  await button(p,"Edit preferences").click();
  for (const [i,pair] of ["Origin → 2. Cave walk","1. Hill garden → 3. Local museum","2. Cave walk → 1. Hill garden"].entries()) {
    await button(p,"Add journey "+pair).click();
    const leg=p.locator(".opt-shortcut").nth(i);
    await leg.getByLabel("Travel time (min)").fill(["120","15","0"][i]!);
    if (i===1) {
      await leg.getByRole("button",{name:"Add range for Travel time"}).click();
      await leg.getByLabel(/Travel time · Maximum/).fill("25");
    }
    await leg.getByLabel("Fare (₹)").fill("0");
    await leg.getByLabel(/estimate \d from/).fill("06:30");
    await leg.getByLabel(/estimate \d until/).fill("19:00");
  }
  await expect(p.locator(".coverage-counts")).toContainText("3 supplied");
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const sent=p.waitForRequest(r=>r.url().endsWith("/guest-sequences") && r.method()==="POST");
  await preview(p).press("Enter");
  expect((await sent).postDataJSON().permissions).toEqual([["v1","v2"],["v2","v1"]]);
  await expect(p.getByText("Best order under your estimates")).toBeVisible();
  await expect(p.locator(".opt-compare section").last().locator("li").first()).toContainText("Cave walk");
  await expect(p.getByText(/Maximum expense ·/)).toContainText("₹600 less");
  await expect(field(p,"v0.name")).toHaveValue("Hill garden");
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const pending=p.waitForResponse(r=>r.url().endsWith("/guest-audits") && r.request().method()==="POST");
  await accept(p).press("Enter");
  const res=await pending;
  const replay=guestAuditRequest.parse(res.request().postDataJSON());
  expect(replay.stops.map(s=>s.id)).toEqual(["v2","v1","v3","v4"]);
  expect(replay.stops.map(s=>s.start.slice(11,16))).toEqual(["09:00","11:00","13:30","15:30"]);
  expect(replay.legs[1]).toEqual({duration:[0,0],costPaise:[0,0]});
  expect(replay.legs[2]?.duration).toEqual([15,25]);
  expect(guestAuditResponse.parse(await res.json()).verdict).toBe("meets_checked");
  await expect(p.getByText(/Fresh audit complete/)).toBeVisible();
  await expect(field(p,"v0.name")).toHaveValue("Cave walk");
});

test("@sequence editing the itinerary while a preview is pending keeps the latest draft",async({page:p})=>{
  await sequenceSetup(p);
  const started=barrier(),release=barrier(),done=barrier();
  await p.route("**/guest-sequences",async route=>{
    const json=previewValidatedSequence(route.request().postDataJSON(),asOf);
    started.resolve();
    await release.promise;
    await route.fulfill({json});
    done.resolve();
  });
  await preview(p).click();
  await started.promise;
  await field(p,"budget").fill("5555");
  release.resolve();
  await done.promise;
  await expect(accept(p)).toHaveCount(0);
  await expect(field(p,"budget")).toHaveValue("5555");
});

test("@sequence eight visits explain the real search cap and missing evidence separately",async({page:p})=>{
  await p.goto("/audit");
  await button(p,"Custom itinerary").click();
  await button(p,"Load illustrative example").click();
  for (let i=4;i<8;i++) {
    await button(p,"+ Add visit").click();
    await field(p,"v"+i+".name").fill("Repeated stop");
    await field(p,"v"+i+".start").fill((12+i)+":00");
  }
  await button(p,"Check my trip").click();
  await p.locator(".optimizer > summary").press("Enter");
  await button(p,"Reorder visits").click();
  for (const row of await p.locator(".movement").all()) {
    await row.locator("summary").press("Enter");
    for (const box of await row.getByRole("checkbox").all()) await box.press("Space");
  }
  await expect(p.locator(".coverage-counts")).toContainText("63 missing");
  await p.getByLabel("Shared from").fill("06:30");
  await p.getByLabel("Shared until").fill("19:00");
  await button(p,"Confirm for all journeys").click();
  await preview(p).click();
  await expect(p.getByText(/751 of 40320 permitted orders checked/)).toBeVisible();
  await expect(p.getByText(/The search limit/)).toBeVisible();
  await expect(p.getByText(/Some orders lack usable estimates/)).toBeVisible();
  await expect(p.getByText("No option confirmed yet")).toBeVisible();
  await expect(accept(p)).toHaveCount(0);
});
