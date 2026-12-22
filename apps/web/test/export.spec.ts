import { expect, test, type Page } from "@playwright/test";

const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
const download=(p:Page)=>button(p,"Download text report");
async function report(p:Page) {
  const ready=p.waitForEvent("download");
  await download(p).press("Enter");
  const file=await ready;
  expect(file.suggestedFilename()).toBe("TravelFit-audit.txt");
  const chunks:Buffer[]=[];
  for await(const chunk of await file.createReadStream()) chunks.push(chunk);
  const text=Buffer.concat(chunks).toString("utf8");
  expect(text).toContain("Synthetic example");
  expect(text).not.toMatch(/tf23|@origin|@return|\bv\d+\b|stops\[|legs\[|requestId|authorization|rulesVersion|https?:/i);
  return text;
}

test("keyboard day example exports identical print and text, then removes stale controls",async({page:p})=>{
  await p.setViewportSize({width:320,height:800});
  await p.goto("/audit");
  await button(p,"Four-stop day trip").press("Enter");
  await expect(button(p,"Load illustrative example")).toBeFocused();
  await p.keyboard.press("Enter");
  await expect(download(p)).toHaveCount(0);
  await button(p,"Check my trip").click();
  const text=await report(p);
  for(const label of ["2026-12-20","Cave walk","Confirmed conflict","10 minutes late","Return by","Complete estimate","Ticket sales cutoff · Unknown"]) expect(text).toContain(label);
  expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const pdf=await p.pdf({format:"A4"});
  expect(pdf.subarray(0,5).toString()).toBe("%PDF-");
  await p.evaluate(()=>{ window.print=()=>window.dispatchEvent(new Event("beforeprint")); });
  await button(p,"Print / Save as PDF").press("Enter");
  await p.emulateMedia({media:"print"});
  await expect(p.locator("#root")).toBeHidden();
  await expect(p.locator(".print-audit")).toBeVisible();
  expect(await p.locator(".print-audit").textContent()).toBe(text);
  await p.evaluate(()=>window.dispatchEvent(new Event("afterprint")));
  await p.emulateMedia({media:"screen"});
  await expect(p.locator(".print-audit")).toHaveCount(0);
  await p.locator('[data-field="budget"]').fill("500");
  await expect(download(p)).toHaveCount(0);
  await p.evaluate(()=>window.dispatchEvent(new Event("beforeprint")));
  await expect(p.locator(".print-audit")).toHaveCount(0);
});

test("catalogue export keeps partial totals and excludes evidence identifiers and diagnostics",async({page:p})=>{
  await p.goto("/audit");
  await button(p,"Load four-stop demo").click();
  await button(p,"Check my trip").click();
  const text=await report(p);
  expect(text).toContain("Synthetic A · Planned");
  expect(text).toContain("Known subtotal ₹1,250");
  expect(text).toContain("Return fare · Unknown");
  expect(text).toContain("over budget by at least ₹50");
  await button(p,"Custom itinerary").click();
  await expect(download(p)).toHaveCount(0);
});

test("weekend export includes overnight projections, daily conflicts and unresolved costs",async({page:p})=>{
  await p.goto("/audit");
  await button(p,"Overnight weekend").click();
  await expect(button(p,"Load synthetic weekend example")).toBeFocused();
  await p.keyboard.press("Enter");
  await p.getByLabel("Daily budget").first().fill("400");
  await button(p,"Check multi-day trip").click();
  const text=await report(p);
  for(const label of ["2027-01-02 to 2027-01-03","Cloud Garden","No separate overnight fare",
    "Confirmed conflict","2027-01-03 06:00","₹850 – ₹950","Budget ₹400","Deadline"]) expect(text).toContain(label);
  await p.getByLabel("Night 1 ·").selectOption("unknown");
  await expect(download(p)).toHaveCount(0);
  await button(p,"Check multi-day trip").click();
  const changed=await report(p);
  expect(changed).toContain("Known subtotal");
  expect(changed).toContain("Overnight arrangement unknown");
  expect(changed).not.toContain("No separate overnight fare");
});
