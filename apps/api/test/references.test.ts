import { expect,it,vi } from "vitest";
import request from "supertest";
import { referenceResponse } from "@travelfit/contracts";
import { createApp } from "../src/app.js";
import { references, separation } from "../src/references/repository.js";
import { museum, gateway } from "../src/references/south-mumbai-v1.js";
import { listen } from "../src/server.js";
import { onTestFinished } from "vitest";

const path="/api/v1/references";
async function setup() {
  const read=vi.fn(async () => ({rows:[{metres:597.79}]}));
  const log=vi.fn();
  const app=createApp({references:references(read),log,ready:async()=>true,now:()=>0});
  const {server,shutdown}=await listen(app,{host:"127.0.0.1",port:0},async()=>{});
  onTestFinished(shutdown);
  return {http:request(server),log,read};
}

it("pins both identities, provenance and deterministic order",async()=>{
  const {http}=await setup();
  const {items}=referenceResponse.parse((await http.get(path).expect(200)).body);
  expect(items.map(p=>[p.id,p.wikidata,p.revision,p.nearby.id])).toEqual([
    ["csmvs","Q1071500","2494849483","gateway-india"],
    ["gateway-india","Q864862","2488080637","csmvs"],
  ]);
  expect(items.every(p=>p.kind==="landmark_reference" && p.license==="CC0-1.0" &&
    p.retrieved==="2026-12-19" && p.nearby.straightLineMetres===598)).toBe(true);
});

it("matches normalized labels, aliases and IDs, without interpolating search text",async()=>{
  const {http,read}=await setup();
  for(const [query,id] of [["q=+Prince++OF+Wales+Museum+","csmvs"],["q=csMVS","csmvs"],
      ["q=Gateway+of+India","gateway-india"],["id=gateway-india","gateway-india"],["id=csmvs","csmvs"]]){
    const result=await http.get(path+"?"+query).expect(200);
    expect(result.body.items.map((p:typeof museum)=>p.id)).toEqual([id]);
  }
  expect(read).toHaveBeenCalledWith(expect.stringContaining("ST_MakePoint($1, $2)"),
    [museum.point.longitude,museum.point.latitude,gateway.point.longitude,gateway.point.latitude],expect.any(AbortSignal));
  expect((await http.get(path+"?q=Unlisted").expect(200)).body.items).toEqual([]);
  expect(read).toHaveBeenCalledTimes(5);
});

it("rejects malformed, mixed, repeated and unknown parameters before SQL",async()=>{
  const {http,read}=await setup();
  for(const q of ["id=other","q=%FF","id=csmvs&id=csmvs","q=x&id=csmvs","lon=72","q=","q="+"a".repeat(81)]){
    await http.get(path+"?"+q).expect(400);
  }
  expect(read).not.toHaveBeenCalled();
});

it("sanitizes database failure and excludes queries from logs",async()=>{
  const {http,read,log}=await setup();
  read.mockRejectedValueOnce(new Error("secret driver details"));
  const result=await http.get(path+"?q=CSMVS").expect(503);
  expect(result.body.code).toBe("DATABASE_UNAVAILABLE");
  expect(JSON.stringify([result.body,log.mock.calls])).not.toMatch(/secret|CSMVS/);
});

it("guards the read before execution",async()=>{
  const {http,read}=await setup();
  for(let i=0;i<60;i++) await http.get(path).expect(200);
  await http.get(path).expect(429).expect("Retry-After","60");
  expect(read).toHaveBeenCalledTimes(60);
});

it("rejects absent, out-of-bounds and transposed points before query",async()=>{
  const read=vi.fn();
  for(const point of [{longitude:72.82,latitude:NaN},{longitude:18.92,latitude:72.82},
    {longitude:181,latitude:18.9},{longitude:72.82,latitude:91},null,{}]){
    await expect(separation(read,point as typeof museum.point,gateway.point)).rejects.toThrow();
  }
  expect(read).not.toHaveBeenCalled();
});
