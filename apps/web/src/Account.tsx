import { useEffect, useImperativeHandle, useRef, useState, type FormEvent } from "react";
import { AccountFailure, forms, session, submitAccount, discardLegacyFragment, type Action, type Session } from "./authClient";
import { Button } from "./ui";

discardLegacyFragment();
const labels = {
  login:"Sign in",register:"Create account",logout:"Sign out",verify:"Verify email",
  "resend-verification":"Resend verification","forgot-password":"Forgot password",
  "reset-password":"Reset password","change-password":"Change password",delete:"Delete account",
};
type View=Action|"account";
const passwordHelp="Use 15–128 characters. Spaces count.";

function message(error:unknown) {
  if(error instanceof AccountFailure) {
    if(error.status===429) return error.retry ? "Too many attempts. Try again in "+error.retry+" seconds." : "Too many attempts. Please wait.";
    if(error.status===401) return "Check your email and password.";
    if(error.status===403) return "Your session or security check expired. Refresh your session and try again.";
  }
  return "Account service unavailable. You can continue planning as a guest.";
}

type Props={ onSession:(value:Session|undefined)=>void; trigger:React.RefObject<((expired?:boolean)=>void)|null> };
export function Account({onSession,trigger}:Props) {
  const channel=useRef<BroadcastChannel|null>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const generation=useRef(0);
  const [user,setUser]=useState<Session>();
  const [disabled,setDisabled]=useState(false);
  const [open,setOpen]=useState(false);
  const [view,setView]=useState<View>("login");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");

  function show(next:View,info="") {
    setError(""); setNotice(info); setView(next);
  }
  async function refresh(info="", retryView?:"verify"|"reset-password") {
    const id=++generation.current;
    setBusy(true);
    setError("");
    try {
      const current=await session();
      if(id!==generation.current) return;
      setDisabled(false);
      setUser(current); onSession(current);
      show(retryView ?? (current.authenticated ? "account" : "login"),info);
    } catch(e) {
      if(id!==generation.current) return;
      setDisabled(e instanceof AccountFailure && e.status===404);
      setUser(undefined);
      onSession(undefined);
      setError(message(e));
    } finally {
      if(id===generation.current) setBusy(false);
    }
  }
  function enter(info="") {
    setOpen(true);
    setNotice("");
    setUser(undefined);
    void refresh(info);
  }
  useImperativeHandle(trigger,()=>expired=>enter(expired ? "Your session expired or changed. Sign in again to access your trips." : ""));
  function close() {
    if(busy) return;
    dialog.current?.querySelector("form")?.reset();
    setOpen(false);
    dialog.current?.close();
    setError(""); setNotice("");
  }
  useEffect(()=>{
    const restore=(e:PageTransitionEvent)=>{
      if(e.persisted) {
        onSession(undefined); setUser(undefined);
        void refresh();
      }
    };
    window.addEventListener("pageshow",restore);
    window.addEventListener("hashchange",discardLegacyFragment);
    const bus=typeof BroadcastChannel==="function" ? new BroadcastChannel("travelfit-session") : null;
    channel.current=bus;
    if(bus) bus.onmessage=()=>{
      onSession(undefined); setUser(undefined);
      void refresh("Account session changed.");
    };
    let active=true;
    queueMicrotask(()=>{
      if(!active) return;
      if(location.pathname==="/account") enter();
      else void refresh();
    });
    return ()=>{ window.removeEventListener("pageshow",restore); bus?.close(); active=false; generation.current++; window.removeEventListener("hashchange",discardLegacyFragment); };
  },[]);
  useEffect(()=>{
    if(!open) return;
    if(!dialog.current?.open) dialog.current?.showModal();
    if(!busy) heading.current?.focus();
  },[open,view,busy]);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!user || busy || view==="account") return;
    const form=event.currentTarget;
    const fields=Object.fromEntries(new FormData(form));
    const parsed=forms[view].safeParse(fields);
    setNotice("");
    if(!parsed.success) {
      const field=String(parsed.error.issues[0]?.path[0] ?? "newPassword");
      setError(field==="email" ? "Enter a valid email address." : field==="confirmation" ?
        "Type DELETE to confirm." : field==="token" ? "Enter the complete 43-character code from your email." :
        fields.newPassword && fields.currentPassword===fields.newPassword ?
        "Choose a different new password." : passwordHelp);
      form.querySelector<HTMLInputElement>("input[name="+field+"]")?.focus();
      return;
    }
    const id=++generation.current;
    setBusy(true); setError("");
    form.reset();
    try {
      const result=await submitAccount(view,parsed.data,user.csrfToken);
      if(id!==generation.current) return;
      if("accepted" in result) {
        show(view==="forgot-password" ? "reset-password" : "verify",
          "If eligible, you’ll receive a code by email. Use the latest one.");
      } else if(result.authenticated) {
        setUser(result); onSession(result); channel.current?.postMessage("changed"); show("account","Signed in.");
      } else {
        onSession(undefined); channel.current?.postMessage('changed');
        setUser(undefined);
        await refresh(view==="delete" ? "Account deleted." : view==="logout" ? "Signed out." :
          view==="verify" ? "Email verified. Sign in with your new password." : "Password updated. Sign in again.");
      }
    } catch(e) {
      if(id!==generation.current) return;
      // A response can be lost after revocation commits. Never leave the old
      // workspace visible or claim that a network failure signed the user out.
      const uncertain=!(e instanceof AccountFailure) || e.status>=500;
      if(view==="logout" || (uncertain && ["change-password","delete","verify","reset-password"].includes(view))){
        setUser(undefined); onSession(undefined);
        channel.current?.postMessage("changed");
        setError("Could not confirm the account action. Check your session before leaving this device.");
      } else if(e instanceof AccountFailure && e.status===403) {
        if(view==="verify" || view==="reset-password") {
          await refresh("Code or security check rejected. Use the latest code and a different password.",view);
        } else await refresh("Session expired or changed. Please try again.");
      } else setError(message(e));
    } finally {
      if(id===generation.current) setBusy(false);
    }
  }
  const go=(next:View,label:string)=><button className="account-link" type="button" onClick={()=>{
    show(next);
  }}>{label}</button>;
  const home=user?.authenticated ? "account" : "login";
  const consuming=view==="verify" || view==="reset-password";
  const needsEmail=["register","login","forgot-password","resend-verification"].includes(view);
  return <>
    {!disabled && <button className="account-link account-open" aria-haspopup="dialog"
      onClick={()=>enter()}>{user?.authenticated || !user ? "Account" : "Sign in"}</button>}
    <dialog ref={dialog} className="account-dialog" aria-labelledby="account-heading"
      onCancel={e=>{e.preventDefault();close();}}>
      <div className="flex justify-between items-center gap-3">
        <h2 id="account-heading" tabIndex={-1} ref={heading}>{view==="account" || !user ? "Account" : labels[view]}</h2>
        <button type="button" disabled={busy} className="account-link" onClick={close}>Close</button>
      </div>
      {error && <p role="alert" className="conflict">{error}</p>}
      <p role="status">{busy ? "Please wait…" : notice}</p>
      {!user && !busy && <Button onClick={()=>void refresh()}>Retry</Button>}
      {user && <fieldset disabled={busy}>
        {user.authenticated && <p>{user.email} · {user.verified ? "Verified" : "Email unverified"}</p>}
        {view==="account" && <>
          {user.authenticated && !user.verified && go("resend-verification","Resend verification")}
          {go("change-password","Change password")}
          {go("delete","Delete account")}
          {go("logout","Sign out")}
        </>}
        {view!=="account" && <form key={view} method="post" onSubmit={submit} noValidate>
          {needsEmail && <label>Email address<input name="email" type="email" required autoComplete="email"
            defaultValue={user.authenticated ? user.email : ""}/></label>}
          {consuming && <label>{view==="verify" ? "Verification code" : "Reset code"}
            <input name="token" type="text" autoComplete="one-time-code" autoCapitalize="none"
              spellCheck={false} autoCorrect="off" required aria-describedby="code-help"/>
            <small id="code-help">Paste all 43 characters. Valid for {view==="verify" ? "24 hours" : "20 minutes"}.</small>
          </label>}
          {view==="verify" && <p>Choose a fresh password different from the one used to register. Verification signs you out.</p>}
          {view==="change-password" && <p>Changing your password signs you out on all devices.</p>}
          {view==="delete" && <p className="conflict">This permanently deletes your account and all saved trips.</p>}
          {(view==="delete" || view==="change-password") &&
            <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required/></label>}
          {(view==="login" || view==="register" || consuming || view==="change-password") &&
            <label>{view==="login" || view==="register" ? "Password" : "New password"}
              <input type="password" name={consuming || view==="change-password" ? "newPassword" : "password"}
                required autoComplete={view==="login" ? "current-password" : "new-password"} aria-describedby="password-help"/>
              <small id="password-help">{passwordHelp}</small>
            </label>}
          {view==="delete" && <label>Type DELETE to confirm<input name="confirmation" autoComplete="off" required/></label>}
          <Button type="submit">
            {view==="forgot-password" ? "Send reset code" : view==="logout" ? "Confirm sign out" : labels[view]}</Button>
        </form>}
        {view==="login" && <>{go("register","Create account")}{go("forgot-password","Forgot password?")}{go("resend-verification","Resend verification")}</>}
        {(view==="login" || view==="account") && <>
          {go("verify","Enter verification code")}
          {go("reset-password","Enter reset code")}
        </>}
        {consuming && go(view==="verify" ? "resend-verification" : "forgot-password","Request a new code")}
        {view!==home && go(home,user.authenticated ? "Back to account" : "Back to sign in")}
      </fieldset>}
      <p className="text-sm text-muted">Your draft stays open while you manage your account.</p>
    </dialog>
  </>;
}
