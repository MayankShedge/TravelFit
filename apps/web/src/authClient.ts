import { accountEmail, authCredentials, authenticatedSession, changePassword, consumeAccountLink,
  deleteAccount, logoutRequest, logoutResponse, registrationResponse, sessionResponse } from "@travelfit/contracts";

export const forms = {
  login: authCredentials, register: authCredentials, logout: logoutRequest,
  "resend-verification": accountEmail, "forgot-password": accountEmail,
  verify: consumeAccountLink, "reset-password": consumeAccountLink,
  "change-password": changePassword, delete: deleteAccount,
};
export type Action = keyof typeof forms;
export type Session = ReturnType<typeof sessionResponse.parse>;
export type Link = { action:"verify"|"reset-password"; token:string };

// Erase even malformed secrets before starting session discovery. Leave #audit alone.
export function takeLink(): Link | undefined {
  const match = /^#(verify|reset-password)(?:=|$)/.exec(location.hash);
  if (!match) return;
  const value = location.hash.slice(match[0].length);
  history.replaceState(null, "", location.pathname + location.search);
  return {action:match[1]==="verify" ? "verify" : "reset-password",
    token:consumeAccountLink.shape.token.safeParse(value).data ?? ""};
}

export class AccountFailure extends Error {
  constructor(readonly status:number, readonly retry?:number) { super("Account request failed"); }
}

async function send(path:string, init:RequestInit, expected:number) {
  const response = await fetch("/api/v1/"+path, {
    ...init, credentials:"same-origin", mode:"same-origin", redirect:"error",
    cache:"no-store", signal:AbortSignal.timeout(8000),
  });
  if (response.status !== expected) {
    const retry=Number(response.headers.get("Retry-After"));
    throw new AccountFailure(response.status, Number.isSafeInteger(retry) && retry>0 ? retry : undefined);
  }
  return response.json() as Promise<unknown>;
}
export async function session() {
  return sessionResponse.parse(await send("auth/session",{},200));
}
export async function submitAccount(action:Action, fields:unknown, csrf:string) {
  const accepted = action==="register" || action==="forgot-password" || action==="resend-verification";
  const data=await send(action==="delete" ? "account" : "auth/"+action,{
    method:action==="delete" ? "DELETE" : "POST",
    headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},
    body:JSON.stringify(forms[action].parse(fields)),
  },accepted ? 202 : 200);
  if (action==="login") return authenticatedSession.parse(data);
  if (accepted) return registrationResponse.parse(data);
  return logoutResponse.parse(data);
}
