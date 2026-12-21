import { createHmac } from "node:crypto";
import type { AccountDatabase, Transaction } from "./database.js";

// Validated attempts, independent of the cheap, earlier per-process guards.
// Each rule uses one rolling window, except the shared outbound mail budget.
const policies = {
  loginIP:[5,60], failure:[10,900], registerIP:[3,3600], registerEmail:[3,3600],
  requestIP:[5,3600], requestEmail:[3,3600], consumeIP:[5,60],
  changeIP:[5,900], changeOwner:[5,900], deleteIP:[3,3600], deleteOwner:[3,3600],
} as const;
type Rule=keyof typeof policies;
type Window=readonly [number,number];
const mail:Window[]=[[5,60],[20,3600],[50,86400]];

export async function purgeAttempts(db:Transaction) {
  await db.query(`WITH stale AS MATERIALIZED (
    SELECT id FROM accounts.auth_attempts WHERE expires_at<=statement_timestamp()
    ORDER BY expires_at LIMIT 64
  ) DELETE FROM accounts.auth_attempts a USING stale WHERE a.id=stale.id`);
}

// Serialize only short reservations. The next statement sees the previous commit
// under READ COMMITTED. No lock spans hashing, network delivery or a response.
async function take(db:Transaction, rule:Rule|"mail", subject:string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('travelfit.auth_attempts'))");
  await purgeAttempts(db);
  const {rows:[key]}=await db.query("SELECT secret FROM accounts.limit_key WHERE singleton");
  const bucket=createHmac("sha256",key.secret).update(rule+"\0"+subject).digest();
  const windows=rule==="mail" ? mail : [policies[rule]];
  const {rows}=await db.query<{age:number}>(`SELECT
    extract(epoch FROM statement_timestamp()-attempted_at)::float8 AS age
    FROM accounts.auth_attempts WHERE bucket=$1 ORDER BY attempted_at DESC LIMIT 50`,[bucket]);
  let retry=0;
  for(const [limit,seconds] of windows){
    const last=rows[limit-1];
    if(last) retry=Math.max(retry,Math.ceil(seconds-last.age));
  }
  if(retry>0) return {retry};
  // Do not evict live counters to admit fresh identities. Reserve space for mail.
  const capacity=rule==="mail" ? 8242 : 8192;
  const inserted=await db.query<{id:string}>(`INSERT INTO accounts.auth_attempts(bucket,expires_at)
    SELECT $1,statement_timestamp()+make_interval(secs=>$2)
    WHERE (SELECT count(*) FROM accounts.auth_attempts)<$3 RETURNING id`,
    [bucket,windows.at(-1)![1],capacity]);
  return {retry:inserted.rowCount ? 0 : 60,id:inserted.rows[0]?.id};
}

export function attemptLimits(database:AccountDatabase) {
  return {
    async mail(db:Transaction){ return (await take(db,"mail","")).retry===0; },
    async reserve(rule:Exclude<Rule,"failure">,subject:string){
      return database.transaction(null,async db=>(await take(db,rule,subject)).retry);
    },
    async login(email:string){
      const reservation=await database.transaction(null,db=>take(db,"failure",email));
      if(reservation.retry) return reservation.retry;
      // A crash during verification conservatively spends one slot. Never refund a failed login.
      return async ()=>{
        await database.transaction(null,async db=>{
          await db.query("DELETE FROM accounts.auth_attempts WHERE id=$1",[reservation.id]);
        });
      };
    },
  };
}
export type Limits=ReturnType<typeof attemptLimits>;
