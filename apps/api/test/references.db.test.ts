import { expect,it,onTestFinished } from "vitest";
import { openCatalogue } from "../src/catalogue/repository.js";
import { gateway,museum } from "../src/references/south-mumbai-v1.js";
import { separation } from "../src/references/repository.js";
import { Client } from "pg";
import { localConfig } from "../../../db/local/connection.mjs";

it("uses the same two landmarks regardless of release visibility",async()=>{
  const signal=new AbortController().signal;
  const normal=openCatalogue("test"), demo=openCatalogue("test","synthetic");
  onTestFinished(async()=>{await normal.close();await demo.close();});
  const result=await normal.references({},signal);
  expect(result.items.map(p=>p.nearby.straightLineMetres)).toEqual([598,598]);
  expect(await demo.references({},signal)).toEqual(result);
});

it("measures WGS84 metres in both directions and preserves zero",async()=>{
  const client=new Client(localConfig("test","app"));
  await client.connect();
  onTestFinished(async()=>{await client.end();});
  const read=(sql:string,args:unknown[])=>client.query(sql,args);
  const a=museum.point,b=gateway.point;
  expect(await separation(read,a,b)).toBeCloseTo(597.78955,4);
  expect(await separation(read,b,a)).toBeCloseTo(597.78955,4);
  expect(await separation(read,a,a)).toBe(0);
});
