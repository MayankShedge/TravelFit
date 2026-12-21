import { it, expect, vi } from "vitest";
import { setImmediate } from "node:timers/promises";
import { brevoMail, emailDelivery, mockMail } from "../src/accounts/email.js";
import { sessionService } from "../src/accounts/sessions.js";
import { mockLimits, base, credentials, headers, origin, proof, setup } from "./auth.fixture.js";
import { example } from "./repair.fixture.js";

const message = { to: credentials.email, purpose:"verify_email" as const, token:"x".repeat(43) };
const config = { sender: "sender@example.invalid", apiKey:"fixture", policyAcknowledged:true };
const offline = (client=()=>"192.0.2.1") => {
  const service = sessionService({transaction: async () => { throw Error("Unavailable"); }},undefined,mockLimits);
  const requestLink = vi.spyOn(service,"requestLink").mockResolvedValue(undefined);
  const consume = vi.spyOn(service,"consume").mockResolvedValue(false);
  return { ...setup(service,()=>0,client), requestLink, consume };
};

it.each(["verify_email","reset_password"] as const)("sends %s as plain text without URLs, HTML or redirects",async purpose => {
  let checked=false;
  const transport: typeof fetch = async (url,init) => {
    const body=JSON.parse(String(init?.body));
    checked=url==="https://api.brevo.com/v3/smtp/email" && init?.redirect==="error" &&
      init.credentials==="omit" && init.method==="POST" && !!init.signal &&
      body.textContent.split("\n\n")[1]===message.token && !body.htmlContent &&
      !/https?:|www\.|#|href|<|>/.test(body.textContent) && !body.subject.includes(message.token) &&
      body.textContent.includes(purpose==="verify_email" ? "24 hours" : "20 minutes") &&
      !body.textContent.includes("?") && body.to[0].email===message.to;
    return new Response(null,{status:201});
  };
  const out=emailDelivery(origin,brevoMail(config,transport));
  out.reserve()!({...message,purpose});
  await setImmediate();
  expect(checked).toBe(true);
  expect(()=>brevoMail({...config,policyAcknowledged:false},transport)).toThrow();
  expect(()=>emailDelivery("http://invalid.example",mockMail())).toThrow();
  expect(()=>emailDelivery(origin+"/other",mockMail())).toThrow();
});

it("bounds delivery to one in flight and releases after abort without automatic retry",async () => {
  let count=0,aborted=false;
  const out=emailDelivery(origin,brevoMail(config,async (_url,init) => {
    count++;
    return new Promise((_resolve,reject) => {
      init?.signal?.addEventListener("abort",()=>{
        aborted=true;
        reject(Error("simulated timeout"));
      },{once:true});
    });
  }),10);
  out.reserve()!(message);
  expect(out.reserve()).toBeUndefined();
  await vi.waitFor(()=>expect(aborted).toBe(true));
  expect(count).toBe(1);
  expect(out.reserve()).toBeTypeOf("function");
});

it("discards a provider rejection without retrying or logging its body",async () => {
  let count=0;
  const out=emailDelivery(origin,brevoMail(config,async () => {
    count++;
    return new Response("private error",{status:429});
  }));
  const error=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {
    out.reserve()!(message);
    await setImmediate();
    expect(out.reserve()).toBeTypeOf("function");
    expect(count).toBe(1);
    expect(error).not.toHaveBeenCalled();
  } finally { error.mockRestore(); }
});

it("rejects untrusted origins, missing proof, guessed roles and GET consumption on lifecycle routes",async () => {
  const f=offline();
  const h=proof(await f.start());
  for (const path of ["reset-password","verify","resend-verification","forgot-password","change-password"]) {
    await f.http.post(base+path).set(headers).send({}).expect(403);
    await f.http.post(base+path).set(h).set("Origin","https://other.example").send({}).expect(403);
    await f.http.get(base+path).set(h).expect(404);
  }
  await f.http.delete("/api/v1/account").set(headers).send({}).expect(403);
  await f.http.delete("/api/v1/account").set(h).send({}).expect(403);
  await f.http.post(base+"change-password").set(h).send({}).expect(403);
  await f.http.post(base+"resend-verification").set(h).send({email:credentials.email,verified:true}).expect(400);
  expect(f.requestLink).not.toHaveBeenCalled();
  expect(f.consume).not.toHaveBeenCalled();
});

it("shares mail request limits across both purposes and normalized email aliases and IPs",async () => {
  let address=0;
  const f=offline(()=>"192.0.2."+(address+1));
  const h=proof(await f.start());
  const post=(path:string,email=credentials.email) => f.http.post(base+path).set(h).send({email});
  for (let i=0;i<3;i++) await post("forgot-password").expect(202);
  await post("resend-verification","x"+credentials.email).expect(202);
  await post("forgot-password","y"+credentials.email).expect(202);
  await post("resend-verification","z"+credentials.email).expect(429).expect("Retry-After","3600");
  address++;
  await post("resend-verification",credentials.email.toUpperCase()).expect(429).expect("Retry-After","3600");
  expect(f.requestLink).toHaveBeenCalledTimes(5);
});

it("shares the five per minute consumption allowance and blocks queries",async () => {
  const f=offline();
  const h=proof(await f.start());
  const post=(action:string)=>f.http.post(base+action).set(h).send({token:message.token,newPassword:credentials.password});
  await post("verify?unexpected").expect(404);
  for (let i=0;i<5;i++) await post(i%2?"verify":"reset-password").expect(403);
  await post("verify").expect(429).expect("Retry-After","60");
  expect(f.consume).toHaveBeenCalledTimes(5);
});

it("keeps guests independent of account storage failures and never returns driver errors",async () => {
  const f=setup(sessionService({transaction:async()=>{throw Error("internal database detail");}}));
  const h=proof(await f.start());
  const res=await f.http.post(base+"forgot-password").set(h).send({email:credentials.email}).expect(503);
  expect(JSON.stringify([res.body,f.logs])).not.toContain("internal database detail");
  await f.http.post("/api/v1/guest-audits").send(example().itinerary).expect(200);
});
