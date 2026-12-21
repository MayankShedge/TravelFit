import { apiError, createTrip, removeTrip, savedTrip, tripId, tripList, updateTrip, type TripInputs } from "@travelfit/contracts";

export type Summary=ReturnType<typeof tripList.parse>["items"][number];
export type Binding=Pick<Summary,"id"|"title"|"revision">;
export class TripError extends Error {
  constructor(readonly status:number,readonly code?:string){ super("Trip request failed"); }
}

export function tripClient(csrf:string, signal:AbortSignal) {
  async function request(path:string, method="GET", body?:unknown) {
    const response=await fetch("/api/v1/trips"+path,{
      method, credentials:"same-origin", mode:"same-origin", redirect:"error", cache:"no-store",
      headers:{"X-CSRF-Token":csrf,...(body ? {"Content-Type":"application/json"} : {})},
      ...(body ? {body:JSON.stringify(body)} : {}),
      signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
    });
    if(!response.ok){
      const error=apiError.safeParse(await response.json().catch(()=>null));
      throw new TripError(response.status,error.data?.code);
    }
    if(method==="DELETE" && response.status===204) return;
    if(response.status!==(method==="POST"?201:200)) throw new Error("Unexpected trip response");
    return response.json() as Promise<unknown>;
  }
  const path=(id:string)=>"/"+tripId.parse(id);
  return {
    list:async(cursor?:string)=>tripList.parse(await request("?limit=5"+(cursor?"&cursor="+encodeURIComponent(cursor):""))),
    async load(id:string){
      const row=savedTrip.parse(await request(path(id)));
      if(row.id!==id) throw new Error("Unexpected trip");
      return row;
    },
    async save(title:string,inputs:TripInputs,current?:Binding):Promise<Binding>{
      const row=savedTrip.parse(current
        ? await request(path(current.id),"PUT",updateTrip.parse({title,inputs,expectedRevision:current.revision}))
        : await request("","POST",createTrip.parse({title,inputs})));
      if(row.kind!==inputs.kind || (current && row.id!==current.id) || row.revision!==(current?.revision??0)+1)
        throw new Error("Unexpected revision");
      return {id:row.id,title:row.title,revision:row.revision};
    },
    remove:({id,revision}:Binding)=>request(path(id),"DELETE",removeTrip.parse({expectedRevision:revision})),
  };
}
