import { expect,test,type Page } from "@playwright/test";

test.use({screenshot:"off",trace:"off"});
const password="synthetic testing phrase";
const email="sample@example.invalid";
const token="t".repeat(43);
const dialog=(p:Page)=>p.getByRole("dialog");
const button=(p:Page,name:string)=>dialog(p).getByRole("button",{name,exact:true});
async function mock(page:Page, signed=false) {
  const calls:string[]=[];
  const state={signed,verified:false,failure:0};
  const session=()=>({authenticated:state.signed,csrfToken:"123."+ (state.signed?"a":"b").repeat(43),
    ...(state.signed ? {email,verified:state.verified} : {})});
  await page.route("**/api/v1/{auth/*,account}",async r=>{
    const req=r.request();
    const action=req.url().split("/").pop()!;
    expect(new URL(req.url()).origin).toBe(new URL(page.url()).origin);
    if(action==="session") return r.fulfill({json:session()});
    calls.push(action);
    expect(req.headers()["x-csrf-token"]).toBe(session().csrfToken);
    expect(req.method()).toBe(action==="account"?"DELETE":"POST");
    if(state.failure) return r.fulfill({status:state.failure,headers:{"Retry-After":"45"},json:{message:"private diagnostic"}});
    const data=req.postDataJSON();
    if(["register","resend-verification","forgot-password"].includes(action)){
      expect(data.email).toBe(email);
      return r.fulfill({status:202,json:{accepted:true}});
    }
    if(action==="verify" || action==="reset-password") expect(data).toEqual({token,newPassword:password});
    if(action==="change-password") expect(data).toEqual({currentPassword:password,newPassword:password+" new"});
    if(action==="account") expect(data).toEqual({currentPassword:password,confirmation:"DELETE"});
    state.signed=action==="login";
    return r.fulfill({json:state.signed ? session() : {authenticated:false}});
  });
  return {calls,state};
}
async function credentials(p:Page) {
  await dialog(p).getByLabel("Email address").fill(email);
  await dialog(p).locator('[name="password"]').fill(password);
}

test("keyboard registration, unverified login, resend and logout preserve the mobile guest draft",async({page})=>{
  await page.setViewportSize({width:320,height:740});
  const {calls}=await mock(page);
  await page.goto("/audit");
  await page.getByRole("button",{name:"Custom itinerary"}).click();
  await page.getByLabel("Budget").fill("416.25");
  await page.getByRole("button",{name:"Sign in"}).press("Enter");
  await button(page,"Create account").click();
  await credentials(page);
  await button(page,"Create account").click();
  await expect(dialog(page)).toContainText("If eligible");
  await expect(dialog(page).getByLabel("Verification code")).toBeVisible();
  await button(page,"Back to sign in").click();
  await credentials(page);
  await button(page,"Sign in").click();
  await expect(dialog(page)).toContainText("Email unverified");
  await expect(button(page,"Enter verification code")).toBeVisible();
  await button(page,"Resend verification").click();
  await button(page,"Resend verification").click();
  await button(page,"Back to account").click();
  await button(page,"Sign out").click();
  await button(page,"Confirm sign out").click();
  await expect(dialog(page)).toContainText("Signed out");
  expect(await dialog(page).evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Budget")).toHaveValue("416.25");
  expect(calls).toEqual(["register","login","resend-verification","logout"]);
  expect(await page.evaluate(()=>localStorage.length)).toBe(0);
});

for(const action of ["verify","reset-password"]){
  test(action+" scrubs the fragment and waits for explicit confirmation",async({page})=>{
    const {calls}=await mock(page);
    await page.goto("/account#"+action+"="+token);
    await dialog(page).locator("summary").press("Enter");
    await button(page,action==="verify" ? "Enter verification code" : "Enter reset code").click();
    const code=dialog(page).locator('[name="token"]');
    await expect(code).toHaveValue("");
    const field=dialog(page).locator('[name="newPassword"]');
    await expect(field).toBeVisible();
    expect(new URL(page.url()).hash).toBe("");
    expect(calls).toEqual([]);
    await code.fill("123456");
    await field.fill(password);
    await field.press("Enter");
    await expect(dialog(page).getByRole("alert")).toContainText("43");
    await expect(code).toBeFocused();
    await expect(code).toHaveAttribute("aria-invalid","true");
    await code.fill(token);
    await field.fill("short");
    await field.press("Enter");
    await expect(dialog(page).getByRole("alert")).toContainText("15");
    expect(calls).toEqual([]);
    await field.fill(password);
    await field.press("Enter");
    await expect(dialog(page)).toContainText(action==="verify" ? "Email verified. Sign in with your new password." : "Password updated. Sign in again.");
    expect(calls).toEqual([action]);
    expect(page.url()).not.toContain(token);
    expect(await page.evaluate(()=>localStorage.length+sessionStorage.length)).toBe(0);
  });
}

test("malformed fragment never submits and recovery is enumeration safe",async({page})=>{
  const {calls}=await mock(page);
  await page.goto("/account#reset-password=bad");
  await dialog(page).locator("summary").click();
  await button(page,"Enter reset code").click();
  await expect(dialog(page).getByLabel("Reset code")).toHaveValue("");
  expect(new URL(page.url()).hash).toBe("");
  await button(page,"Request a new code").click();
  await dialog(page).getByLabel("Email address").fill(email);
  await button(page,"Send reset code").click();
  await expect(dialog(page)).toContainText("If eligible");
  expect(calls).toEqual(["forgot-password"]);
});

test("verified login preserves the current draft and keeps recovery accessible from Account",async({page})=>{
  const {state,calls}=await mock(page);
  state.verified=true;
  await page.goto("/#audit");
  await page.getByRole("button",{name:"Custom itinerary"}).click();
  await page.getByLabel("Budget").fill("416.25");
  const before=page.url();
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await credentials(page);
  await button(page,"Sign in").click();
  await expect(dialog(page)).toBeHidden();
  expect(page.url()).toBe(before);
  await expect(page.getByLabel("Budget")).toHaveValue("416.25");
  await page.getByRole("button",{name:"Account",exact:true}).click();
  await expect(dialog(page)).toContainText("Verified");
  await dialog(page).locator("summary").click();
  await expect(dialog(page)).not.toContainText("Enter verification code");
  await expect(dialog(page)).not.toContainText("Resend verification");
  await button(page,"Enter reset code").click();
  await expect(dialog(page).getByLabel("Reset code")).toBeVisible();
  expect(calls).toEqual(["login"]);
});

test("verified session change, reauthentication and explicit deletion",async({page})=>{
  const {calls,state}=await mock(page,true);
  state.verified=true;
  await page.goto("/account");
  await expect(dialog(page)).toContainText("Verified");
  await button(page,"Change password").click();
  await dialog(page).getByLabel("Current password",{exact:true}).fill(password);
  await dialog(page).getByLabel("New password",{exact:true}).fill(password+" new");
  await button(page,"Change password").click();
  await expect(dialog(page)).toContainText("Password updated");
  await credentials(page);
  await button(page,"Sign in").click();
  await expect(dialog(page)).toBeHidden();
  await page.getByRole("button",{name:"Account",exact:true}).click();
  await button(page,"Delete account").click();
  await dialog(page).getByLabel("Current password",{exact:true}).fill(password);
  await button(page,"Delete account").click();
  await expect(dialog(page).getByRole("alert")).toContainText("DELETE");
  await dialog(page).getByLabel("Type DELETE").fill("DELETE");
  await button(page,"Delete account").click();
  await expect(dialog(page)).toContainText("Account deleted");
  expect(calls).toEqual(["change-password","login","account"]);
});

test("expired session refreshes without replay, throttling and outage stay private",async({page})=>{
  const {calls,state}=await mock(page,true);
  await page.goto("/account");
  await button(page,"Change password").click();
  await dialog(page).getByLabel("Current password",{exact:true}).fill(password);
  await dialog(page).getByLabel("New password",{exact:true}).fill(password+" new");
  state.failure=403;
  await page.route("**/auth/session",r=>r.fulfill({json:{authenticated:false,csrfToken:"123."+"b".repeat(43)}}));
  await button(page,"Change password").click();
  await expect(dialog(page)).toContainText("Session expired");
  state.signed=false;
  for(const [status,text] of [[429,"45 seconds"],[503,"unavailable"],[401,"Check your email"]] as const){
    state.failure=status;
    await credentials(page);
    await button(page,"Sign in").click();
    await expect(dialog(page).getByRole("alert")).toContainText(text);
    await expect(dialog(page)).not.toContainText("private diagnostic");
  }
  expect(calls).toEqual(["change-password","login","login","login"]);
});

test("session service outage leaves guest controls accessible and retry recovers",async({page})=>{
  await mock(page);
  await page.route("**/auth/session",r=>r.fulfill({status:503,json:{message:"private diagnostic"}}));
  await page.goto("/audit");
  await page.getByRole("button",{name:"2–3 days"}).click();
  await page.getByRole("button",{name:"Account",exact:true}).click();
  await expect(dialog(page).getByRole("alert")).toContainText("continue planning as a guest");
  await page.unroute("**/auth/session");
  await button(page,"Retry").click();
  await expect(button(page,"Sign in")).toBeVisible();
  await button(page,"Close").click();
  await expect(page.getByRole("button",{name:"2–3 days"})).toHaveAttribute("aria-pressed","true");
});

for(const width of [320,1280]){
  test("compact account navigation, validation and password visibility at "+width,async({page})=>{
    await page.setViewportSize({width,height:640});
    await page.emulateMedia({reducedMotion:"reduce"});
    const {calls}=await mock(page);
    await page.goto("/audit");
    const opener=page.getByRole("button",{name:"Sign in",exact:true});
    await opener.press("Enter");
    const panel=dialog(page);
    const fits=async()=>{
      await expect(panel.locator("form")).toHaveCount(1);
      expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight)).toBe(true);
    };
    await expect(panel.getByRole("heading",{name:"Welcome back"})).toBeFocused();
    await fits();
    await button(page,"Sign in").press("Enter");
    const address=panel.getByLabel("Email address");
    await expect(address).toBeFocused();
    await expect(address).toHaveAccessibleDescription("Enter a valid email address.");
    await credentials(page);
    const field=panel.locator('[name="password"]');
    await button(page,"Show password").press("Space");
    await expect(field).toHaveAttribute("type","text");
    await expect(field).toHaveValue(password);
    await button(page,"Hide password").press("Enter");
    await expect(field).toHaveAttribute("type","password");
    await button(page,"Show password").click();
    await button(page,"Create account").press("Enter");
    await fits();
    await expect(field).toHaveValue("");
    await expect(field).toHaveAttribute("type","password");
    await button(page,"Sign in").click();
    await fits();
    await button(page,"Forgot password?").click();
    await fits();
    await button(page,"Enter reset code").click();
    await fits();
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
    expect(calls).toEqual([]);
  });
}
