// Structural view of the parsed contract. Keep schema tooling out of the pure engine.
// Contract fixtures pass directly to auditMultiDay, checked by the test compiler.
type Bounds = readonly [number,number] | null;
type Hours = null | {readonly closed:true} | Readonly<{
  closed:false|null;
  open:string|null; close:string|null; lastEntry:string|null; ticketCutoff:string|null;
}>;
type Edge = Readonly<{from:string;to:string}>;

export interface MultiDayPlan {
  readonly version:"multi-day-1";
  readonly zone:"Asia/Kolkata";
  readonly deadline:string;
  readonly capPaise:number|null;
  readonly days:readonly Readonly<{date:string;capPaise:number|null;extrasPaise:Bounds}>[];
  readonly legs:readonly (Edge & Readonly<{
    depart:string; departures:readonly [string,string]|null; duration:Bounds; costPaise:Bounds;
  }>)[];
  readonly stops:readonly Readonly<{
    id:string; start:string; duration:Bounds; breakAfter:number; hours:Hours; feePaise:Bounds;
  }>[];
  readonly overnights:readonly (null | (Edge & {readonly kind:"journey"}) |
    Readonly<{kind:"stay";id:string;start:string;end:string;costPaise:Bounds}>)[];
}
