import type { AuditRequest } from "../src/index.js";

export const example: AuditRequest = {
 "version":"tf23_demo","date":"2026-12-20","zone":"Asia/Kolkata",
 "depart":"2026-12-20T09:00+05:30","deadline":"2026-12-20T14:00+05:30",
 "capPaise":120000,"extrasPaise":[5000,5000],
 "stops":[
  {"id":"tf23_A","start":"2026-12-20T09:30+05:30","duration":45,"breakAfter":0},
  {"id":"tf23_B","start":"2026-12-20T10:30+05:30","duration":45,"breakAfter":0},
  {"id":"tf23_C","start":"2026-12-20T11:30+05:30","duration":45,"breakAfter":0},
  {"id":"tf23_D","start":"2026-12-20T12:30+05:30","duration":45,"breakAfter":0}
 ],
 "legs":[
  {"duration":[30,30],"costPaise":[5000,5000]},
  {"duration":[15,15],"costPaise":[5000,5000]},
  {"duration":[15,15],"costPaise":[5000,5000]},
  {"duration":[15,15],"costPaise":[5000,5000]},
  {"duration":[40,60],"costPaise":null}
 ]
};
