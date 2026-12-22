import { randomUUID } from "node:crypto";
import { expect,test,type Page } from "@playwright/test";
import { openAccountDatabase } from "../../api/src/accounts/database";
import { sessionService } from "../../api/src/accounts/sessions";
import { emailDelivery,mockMail } from "../../api/src/accounts/email";

const pool=openAccountDatabase("test");
const accounts:string[]=[];
test.afterEach(async()=>{
  for(const email of accounts.splice(0)) await pool.transaction(null,async db=>{
    await db.query("DELETE FROM accounts.users WHERE email=$1",[email]);
  });
});
test.afterAll(()=>pool.close());

async function owner(){
  let code="";
  const email=randomUUID()+"@example.invalid", password=randomUUID();
  accounts.push(email);
  const service=sessionService(pool,emailDelivery("http://127.0.0.1:16348",mockMail(m=>{code=m.code;})),
    {reserve:async()=>0,login:async()=>async()=>{},mail:async()=>true});
  const signal=new AbortController().signal;
  await service.register(email,randomUUID(),signal);
  expect(await service.consume("verify_email",code,password,signal)).toBe(true);
  return {email,password};
}
const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
const modal=(p:Page)=>p.getByRole("dialog");
async function login(p:Page,account:Awaited<ReturnType<typeof owner>>){
  await button(p,"Save trip with an account").click();
  await modal(p).getByLabel("Email address").fill(account.email);
  await modal(p).locator('[name="password"]').fill(account.password);
  await modal(p).getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(modal(p)).toBeHidden();
  await expect(button(p,"My trips")).toBeVisible();
}
async function save(p:Page,title:string){
  await button(p,"Save trip").click();
  await modal(p).getByLabel("Trip title").fill(title);
  await button(p,"Confirm save").click();
  await expect(p.getByText("Saved revision 1.")).toBeVisible();
}
async function resume(p:Page,title:string){
  await button(p,"My trips").click();
  const row=modal(p).getByRole("article").filter({hasText:title});
  await row.getByText("Resume").click();
  await expect(p.getByText(/Restored inputs only/)).toBeVisible();
}

test("explicit guest handoff, two devices, stale writes, deletion and private logout",async({page,browser,baseURL})=>{
  const account=await owner();
  const device=await browser.newContext({baseURL:baseURL!,viewport:{width:320,height:760}});
  const other=await device.newPage();
  try {
    await page.goto("/audit");
    await button(page,"Custom itinerary").click();
    await button(page,"Load illustrative example").click();
    await button(page,"Check my trip").click();
    await expect(page.locator(".guest-summary")).toBeVisible();
    await login(page,account);
    await page.getByRole("link",{name:"TravelFit home"}).click();
    await expect(page.locator(".landing")).not.toContainText("Create account");
    await page.locator(".landing").getByRole("button",{name:"My trips"}).press("Enter");
    await expect(modal(page)).toContainText("No trips saved yet");
    await button(page,"Close").click();
    await save(page,"Private day");
    await other.goto("/audit");
    await login(other,account);
    await resume(other,"Private day");
    await expect(other.locator(".guest-summary")).toHaveCount(0);
    await expect(other.getByLabel("Budget")).toHaveValue("2000");
    await button(other,"Check my trip").click();
    await expect(other.locator(".guest-summary")).toBeVisible();
    await other.getByLabel("Budget").fill("1000");
    await page.getByLabel("Budget").fill("1800");
    await button(page,"Update trip").click();
    await button(page,"Confirm update").click();
    await expect(page.getByText("Saved revision 2.")).toBeVisible();
    await button(other,"Update trip").click();
    await button(other,"Confirm update").click();
    await expect(modal(other)).toContainText("changed elsewhere");
    await button(other,"Close").click();
    await expect(other.getByLabel("Budget")).toHaveValue("1000");
    await button(other,"My trips").click();
    await expect(modal(other)).toContainText("2026-12-20");
    expect(await modal(other).evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
    other.once("dialog",d=>d.accept());
    await button(other,"Delete").click();
    await expect(modal(other)).toContainText("No trips saved yet");
    await button(other,"Close").click();
    const tab=await device.newPage();
    await tab.goto("/dashboard");
    await button(tab,"New weekend").click();
    await button(tab,"Load synthetic weekend example").click();
    await expect(tab.getByLabel("Daily budget").first()).toBeVisible();
    await button(other,"Account").click();
    await button(other,"Sign out").click();
    await button(other,"Confirm sign out").click();
    await expect(modal(other)).toContainText("Signed out");
    await button(other,"Close").click();
    await expect(button(other,"My trips")).toHaveCount(0);
    await expect(button(tab,"My trips")).toHaveCount(0);
    await expect(tab.getByLabel("Daily budget")).toHaveCount(0);
    await expect(other.getByText(/Private day/)).toHaveCount(0);
    await expect(other.getByLabel("Budget")).toHaveCount(0);
  } finally {await device.close();}
});

test("weekend reload, cancelled restore, expired session and different owner",async({page})=>{
  const account=await owner();
  await page.goto("/audit");
  await login(page,account);
  await button(page,"2–3 days").click();
  await button(page,"Load synthetic weekend example").click();
  await page.getByLabel("Daily budget").first().fill("400");
  await button(page,"Check multi-day trip").click();
  const report=page.getByRole("region",{name:"Multi-day audit"});
  await expect(report).toBeVisible();
  const response=page.waitForResponse(r=>r.url().endsWith("/trips") && r.request().method()==="POST");
  await save(page,"Private weekend");
  const path="/trips/"+(await (await response).json()).id;
  await page.goto(path);
  await expect(page.getByText(/Restored inputs only/)).toBeVisible();
  await expect(report).toHaveCount(0);
  await expect(page.getByLabel("Daily budget").first()).toHaveValue("400");
  await button(page,"Check multi-day trip").click();
  await expect(report).toContainText("Conflict found");
  await button(page,"My trips").click();
  await expect(modal(page)).toContainText("2027-01-03");
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await page.route("**/api/v1/trips/*",async r=>{const res=await r.fetch();await gate;await r.fulfill({response:res});});
  const pending=page.waitForRequest(r=>r.url().endsWith(path));
  await button(page,"Resume").click();
  await pending;
  await button(page,"Close").click();
  await page.getByLabel("Daily budget").first().fill("900");
  release();
  await page.unrouteAll({behavior:"wait"});
  await expect(page.getByLabel("Daily budget").first()).toHaveValue("900");
  await page.context().clearCookies();
  await button(page,"My trips").click();
  await expect(modal(page).getByLabel("Email address")).toBeVisible();
  await expect(modal(page)).toContainText("session expired");
  await button(page,"Close").click();
  await login(page,await owner());
  await page.goto("/dashboard");
  await expect(modal(page)).toContainText("No trips saved yet");
  await page.goto(path);
  await expect(modal(page)).toContainText("Trip unavailable");
  await expect(page.getByText(/Private weekend/)).toHaveCount(0);
});

test("private new drafts and cursor pages keep exact account usage",async({page})=>{
  await page.goto("/audit");
  await login(page,await owner());
  await button(page,"My trips").click();
  await button(page,"New weekend").click();
  await button(page,"Load synthetic weekend example").click();
  await save(page,"Weekend 1");
  for(let i=2;i<=6;i++){
    await button(page,"Update trip").click();
    await modal(page).getByLabel("Trip title").fill("Weekend "+i);
    await button(page,"Save a copy").click();
    await expect(modal(page)).toHaveCount(0);
  }
  await button(page,"My trips").click();
  await expect(modal(page)).toContainText("6 of 20");
  await expect(modal(page).getByRole("article")).toHaveCount(5);
  await button(page,"Next page").press("Enter");
  await expect(modal(page).getByRole("article")).toHaveCount(1);
  await expect(modal(page)).toContainText("Weekend 1");
  await button(page,"Previous page").click();
  await expect(modal(page).getByRole("article")).toHaveCount(5);
  await expect(modal(page)).toContainText("Weekend 6");
});

test("failed session discovery cannot leave a private editor behind the account dialog",async({page})=>{
  const {email,password}=await owner();
  const signed=await sessionService(pool).login(email,password,undefined,new AbortController().signal);
  await page.context().addCookies([{url:"http://127.0.0.1:16348",name:"travelfit_local_session",
    value:signed!.token,httpOnly:true,sameSite:"Lax"}]);
  await page.goto("/audit");
  await button(page,"My trips").click();
  await button(page,"New weekend").click();
  await button(page,"Load synthetic weekend example").click();
  await expect(page.getByLabel("Daily budget").first()).toBeVisible();
  await page.context().clearCookies();
  await page.route("**/auth/session",r=>r.fulfill({status:503,json:{}}));
  await button(page,"Account").click();
  await expect(modal(page)).toContainText("unavailable");
  await button(page,"Close").click();
  await expect(button(page,"My trips")).toHaveCount(0,{timeout:1000});
  await expect(page.getByLabel("Daily budget")).toHaveCount(0);
});

test("lost logout acknowledgement clears the private workspace without claiming success",async({page})=>{
  const {email,password}=await owner();
  const signed=await sessionService(pool).login(email,password,undefined,new AbortController().signal);
  await page.context().addCookies([{url:"http://127.0.0.1:16348",name:"travelfit_local_session",
    value:signed!.token,httpOnly:true,sameSite:"Lax"}]);
  await page.goto("/dashboard");
  await button(page,"New weekend").click();
  await button(page,"Load synthetic weekend example").click();
  await page.route("**/auth/logout",async route=>{
    const response=await route.fetch();
    expect(response.status()).toBe(200);
    await route.abort();
  });
  await button(page,"Account").click();
  await button(page,"Sign out").click();
  await button(page,"Confirm sign out").click();
  await expect(modal(page).getByRole("alert")).toContainText("Could not confirm");
  await button(page,"Close").click();
  await expect(page.getByLabel("Daily budget")).toHaveCount(0,{timeout:1000});
  await expect(button(page,"My trips")).toHaveCount(0);
});
