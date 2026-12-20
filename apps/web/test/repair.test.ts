import { afterEach, expect, it, vi } from "vitest";
import { guestAuditRequest, type GuestRepairRequest } from "@travelfit/contracts";
// Test-only oracle. Production browser code imports only the shared contracts.
import { previewGuestRepair } from "../../api/src/audits/repair";
import { asOf, example } from "../../api/test/repair.fixture";
import { createClient } from "../src/client";
import { estimate, guestExample, route } from "../src/draft";
import { validate } from "../src/validate";
import { applyChange, current, eligible, submission } from "../src/repairState";

const api = createClient("");
const signal = new AbortController().signal;
const draft = guestExample();
draft.depart = "07:15";
draft.journeys[0]!.minutes = estimate("120");
const request = guestAuditRequest.parse(validate(draft).request);
const permissions = {v1:20};
const input = submission(request,permissions);
const ticket = {token:4,revision:3,body:JSON.stringify(input)};
const result = previewGuestRepair(input,asOf);
afterEach(() => vi.unstubAllGlobals());

it("locks omitted and zero allowances and binds repeated names to IDs",() => {
  expect(submission(request,{}).flexibility).toEqual([]);
  const repeated = example(2).itinerary;
  expect(submission(repeated,{"stop-0":0,"stop-1":30}).flexibility)
    .toEqual([{id:"stop-1",maxDelayMinutes:30}]);
  const deleted = route(draft,draft.visits.slice(1));
  expect(submission(guestAuditRequest.parse(validate(deleted).request),permissions).flexibility).toEqual([]);
});

it.each([-1,1.5,31])("rejects unauthorized allowance %s",max => {
  expect(() => submission(request,{v1:max})).toThrow();
});

it("selects confirmed start conflicts, ignoring prose and unknowns",() => {
  expect(eligible(result.original,0).map(f=>f.code)).toEqual(["LATE_ARRIVAL"]);
  expect(eligible(result.original,1)).toEqual([]);
  expect(eligible({...result.original,findings:result.original.findings.map(f=>({...f,status:"unknown"}))},0)).toEqual([]);
});

it("checks token, revision, full itinerary, permission and active mode independently",() => {
  expect(current(ticket,4,3,draft,permissions)).toBe(true);
  expect(current(ticket,5,3,draft,permissions)).toBe(false);
  expect(current(ticket,4,4,draft,permissions)).toBe(false);
  expect(current(ticket,4,3,draft,{v1:21})).toBe(false);
  for (const changed of [{...draft,budget:"999"},{...draft,budget:""},
    {...draft,release:{version:null,dataset:"real" as const,items:[]}},
    {...draft,visits:draft.visits.slice(1)}]) {
    expect(current(ticket,4,3,changed,permissions)).toBe(false);
  }
});

it("changes one start only and rejects replay, mismatched origin and excess delay",() => {
  const before = structuredClone(draft);
  const next = applyChange(ticket,4,3,draft,permissions,result)!;
  expect(next).toEqual({...draft,visits:draft.visits.with(0,{...draft.visits[0]!,start:"09:15"})});
  expect(draft).toEqual(before);
  expect(applyChange(ticket,4,3,next,permissions,result)).toBeUndefined();
  expect(applyChange(ticket,5,3,draft,permissions,result)).toBeUndefined();
  for (const patch of [{from:"wrong"},{delayMinutes:21},{id:"removed"}]) {
    const changed = structuredClone(result);
    Object.assign(changed.proposal!.change,patch);
    expect(applyChange(ticket,4,3,draft,permissions,changed)).toBeUndefined();
  }
});

it.each(["meets_checked","partial_conflict","partial_unknown","no_target","locked","exhausted"])(
  "validates %s over the typed repair client", async outcome => {
    const body = example();
    if (outcome==="partial_conflict") body.itinerary.extrasPaise = [10001,10001];
    if (outcome==="partial_unknown") body.itinerary.extrasPaise = null;
    if (outcome==="no_target") body.itinerary.legs[0]!.duration = [0,0];
    if (outcome==="locked") body.flexibility = [];
    if (outcome==="exhausted") body.flexibility[0]!.maxDelayMinutes = 14;
    const data = previewGuestRepair(body,asOf);
    const fetch = vi.fn().mockResolvedValue(Response.json(data));
    vi.stubGlobal("fetch",fetch);
    expect((await api.repair(body,signal)).data.outcome).toBe(outcome);
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(body);
    expect(fetch).toHaveBeenCalledWith("/api/v1/guest-repairs",expect.objectContaining({
      method:"POST",cache:"no-store",credentials:"same-origin",
    }));
  });

it("rejects invalid schema, wrong original and proposals outside consent",async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({...result,extra:1}))
    .mockResolvedValueOnce(Response.json(result)).mockResolvedValueOnce(Response.json(result));
  vi.stubGlobal("fetch",fetch);
  for (const body of [input,{...input,itinerary:{...request,capPaise:2}},{...input,flexibility:[]}]) {
    await expect(api.repair(body,signal)).rejects.toMatchObject({kind:"invalid"});
  }
});

it.each([422,429,503,500])("reports HTTP %s without automatic retries",async status => {
  const fetch = vi.fn().mockResolvedValue(Response.json({code:"INTERNAL_ERROR",message:"error",
    requestId:"df556dc0-728b-4871-8351-c0d51c06b9ab"},{status,headers:{"Retry-After":"13"}}));
  vi.stubGlobal("fetch",fetch);
  await expect(api.repair(input,signal)).rejects.toMatchObject({status,retryAfter:"13"});
  expect(fetch).toHaveBeenCalledOnce();
});

it("prevents invalid or cancelled dispatch and sanitizes network failure",async () => {
  const fetch = vi.fn().mockRejectedValue(Error("private"));
  vi.stubGlobal("fetch",fetch);
  await expect(api.repair({} as GuestRepairRequest,signal)).rejects.toThrow();
  await expect(api.repair(input,AbortSignal.abort())).rejects.toMatchObject({name:"AbortError"});
  expect(fetch).not.toHaveBeenCalled();
  await expect(api.repair(input,signal)).rejects.toMatchObject({kind:"network",message:"network"});
  expect(fetch).toHaveBeenCalledOnce();
});

it.each([["","same-origin"],["http://127.0.0.1:14318","omit"]])(
  "scopes repair credentials for origin '%s' and refuses redirects",async (origin,credentials)=>{
    const fetch=vi.fn().mockResolvedValue(Response.json(result));
    vi.stubGlobal("fetch",fetch);
    await createClient(origin).repair(input,signal);
    expect(fetch).toHaveBeenCalledWith(origin+"/api/v1/guest-repairs",
      expect.objectContaining({credentials,redirect:"error",cache:"no-store"}));
    const headers=new Headers(fetch.mock.calls[0]![1].headers);
    expect(headers.has("authorization")).toBe(false);
    expect(headers.has("cookie")).toBe(false);
  });
