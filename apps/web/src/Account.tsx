import { useEffect, useImperativeHandle, useRef, useState, type FormEvent } from "react";
import { AccountFailure, forms, session, submitAccount, discardLegacyFragment, type Action, type Session } from "./authClient";
import { Button, Icon } from "./ui";
import "./account.css";

discardLegacyFragment();
const labels = {
  login:"Sign in",register:"Create account",logout:"Sign out",verify:"Verify email",
  "resend-verification":"Resend verification","forgot-password":"Forgot password",
  "reset-password":"Reset password","change-password":"Change password",delete:"Delete account",
};
type View=Action|"account";
const passwordHelp="Use 15–128 characters. Spaces count.";

const hints = {
  verify:"Use a different password than the one you registered with. Verification signs you out.",
  "resend-verification":"Request a fresh verification code for your account.",
  "forgot-password":"Enter your email to request a password reset code.",
  "reset-password":"Use the latest code from your email and choose a new password.",
  "change-password":"Changing your password signs you out on all devices.",
  logout:"You’ll need to sign in again to access saved trips.",
  delete:"This permanently deletes your account and all saved trips.",
};

const paths = {
  close:"M6 6l12 12M6 18 18 6",
  mail:"M3 5h18v14H3z M3 6l9 7 9-7",
  lock:"M5 10h14v11H5z M8 10V7a4 4 0 018 0v3 M12 14v3",
  eye:"M2 12Q12 -4 22 12Q12 28 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  hidden:"M3 3l18 18 M9 5q7-2 13 7l-3 4 M5 8l-3 4q6 9 14 7 M10 10a3 3 0 0 0 4 4",
  arrow:"M4 12h16m-6-6 6 6-6 6",
  back:"M20 12H4m6-6-6 6 6 6",
};
function Glyph({name}:{name:keyof typeof paths}) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]}/>
  </svg>;
}

function message(error:unknown) {
  if(error instanceof AccountFailure) {
    if(error.status===429) return error.retry ? "Too many attempts. Try again in "+error.retry+" seconds." : "Too many attempts. Please wait.";
    if(error.status===401) return "Check your email and password.";
    if(error.status===403) return "Your session or security check expired. Refresh your session and try again.";
  }
  return "Account service unavailable. You can continue planning as a guest.";
}

type Props={ onSession:(value:Session|undefined)=>void; trigger:React.RefObject<((expired?:boolean,register?:boolean)=>void)|null> };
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

  const [invalid,setInvalid]=useState("");
  const [revealed,setRevealed]=useState("");

  function show(next:View,info="") {
    setInvalid(""); setRevealed("");
    setError(""); setNotice(info); setView(next);
  }
  async function refresh(info="", retryView?:"verify"|"reset-password"|"register") {
    const id=++generation.current;
    setBusy(true);
    setError("");
    try {
      const current=await session();
      if(id!==generation.current) return;
      setDisabled(false);
      setUser(current); onSession(current);
      show(retryView==="register" && current.authenticated ? "account" : retryView ?? (current.authenticated ? "account" : "login"),info);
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
  function enter(info="",register=false) {
    setOpen(true);
    setNotice("");
    setUser(undefined);
    void refresh(info,register ? "register" : undefined);
  }
  useImperativeHandle(trigger,()=>(expired,register)=>enter(expired ? "Your session expired or changed. Sign in again to access your trips." : "",register));
  function close() {
    if(!busy) dismiss();
  }
  function dismiss() {
    dialog.current?.querySelector("form")?.reset();
    setInvalid(""); setRevealed("");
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
    if(!busy) {
      dialog.current!.scrollTop=0;
      heading.current?.focus({preventScroll:true});
    }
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
      setInvalid(field);
      setError(field==="email" ? "Enter a valid email address." : field==="confirmation" ?
        "Type DELETE to confirm." : field==="token" ? "Enter the complete 43-character code from your email." :
        fields.newPassword && fields.currentPassword===fields.newPassword ?
        "Choose a different new password." : passwordHelp);
      form.querySelector<HTMLInputElement>("input[name="+field+"]")?.focus();
      return;
    }
    const id=++generation.current;
    setBusy(true); setError("");
    setInvalid(""); setRevealed("");
    form.reset();
    try {
      const result=await submitAccount(view,parsed.data,user.csrfToken);
      if(id!==generation.current) return;
      if("accepted" in result) {
        show(view==="forgot-password" ? "reset-password" : "verify",
          "If eligible, you’ll receive a code by email.");
      } else if(result.authenticated) {
        setUser(result); onSession(result); channel.current?.postMessage("changed");
        if(result.verified) dismiss();
        else show("account","Signed in.");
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
  const home=user?.authenticated ? "account" : "login";
  const consuming=view==="verify" || view==="reset-password";
  const entry=view==="login" || view==="register";
  const needsEmail=entry || view==="forgot-password" || view==="resend-verification";
  const go=(next:View,label:string,style="auth-link")=>
    <button className={style} type="button" disabled={busy} onClick={()=>show(next)}>
      {style==="auth-back" && <Glyph name="back"/>}{label}
    </button>;
  function validation(name:string,help?:string) {
    return {
      id:"auth-"+name, name, required:true,
      "aria-invalid":invalid===name,
      "aria-describedby":invalid===name ? "auth-error" : help,
      onInput:()=>{ if(invalid===name) {setInvalid(""); setError("");} },
    };
  }
  function passwordField(name:"currentPassword"|"newPassword"|"password") {
    const label=name==="currentPassword" ? "Current password" : name==="newPassword" ? "New password" : "Password";
    const visible=revealed===name;
    const creating=name==="newPassword" || view==="register";
    return <div className="auth-field">
      <div className="auth-label">
        <label htmlFor={"auth-"+name}>{label}</label>
        {view==="login" && go("forgot-password","Forgot password?")}
      </div>
      <div className="auth-input">
        <Glyph name="lock"/>
        <input {...validation(name,creating ? "password-help" : undefined)}
          type={visible ? "text" : "password"} autoComplete={creating ? "new-password" : "current-password"}
          autoCapitalize="none" spellCheck={false} autoCorrect="off"/>
        <button type="button" className="auth-icon" aria-label={(visible ? "Hide " : "Show ")+label.toLowerCase()}
          aria-controls={"auth-"+name} onClick={()=>setRevealed(visible ? "" : name)}>
          <Glyph name={visible ? "hidden" : "eye"}/>
        </button>
      </div>
      {creating && <small id="password-help">{passwordHelp}</small>}
    </div>;
  }
  return <>
    {!disabled && <button className="account-open" aria-haspopup="dialog" onClick={()=>enter()}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <circle cx="12" cy="7.5" r="4"/>
        <path d="M4.5 21v-1a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v1"/>
      </svg>
      {user?.authenticated || !user ? "Account" : "Sign in"}
    </button>}
    <dialog ref={dialog} className="auth-panel" aria-labelledby="account-heading"
      onCancel={e=>{e.preventDefault();close();}}>
      <div className="auth-top">
        <span className="brand">
          <svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true">
            <rect width="40" height="40" rx="12" fill="#105548"/>
            <circle cx="26" cy="12" r="4" fill="#ffcc76"/>
            <path d="m6 28 10-16 11 16M20 28l7-10 7 10" stroke="white" fill="none" strokeWidth="2.5" strokeLinejoin="round"/>
          </svg>TravelFit
        </span>
        <button type="button" disabled={busy} className="auth-icon" aria-label="Close" onClick={close}><Glyph name="close"/></button>
      </div>
      <h2 id="account-heading" tabIndex={-1} ref={heading}>
        {!user ? "Account" : view==="account" ? "Your account" : view==="login" ? "Welcome back" :
          view==="register" ? "Create your account" : labels[view]}
      </h2>
      {user && view!=="account" && <p className={"auth-intro"+(view==="delete" ? " conflict" : "")}>
        {view==="login" ? <>New to TravelFit? {go("register","Create account")}</> :
          view==="register" ? <>Already have an account? {go("login","Sign in")}</> : hints[view]}
      </p>}
      {user?.authenticated && <div className="auth-identity">
        <strong>{user.email}</strong>
        <span className={user.verified ? "checked" : "uncertain"}>{user.verified ? "Verified" : "Email unverified"}</span>
      </div>}
      <div role="status" className={busy && user ? "sr-only" : "auth-status"}>{busy ? "Please wait…" : notice}</div>
      {error && <div role="alert" id="auth-error"><Icon name="info"/>{error}</div>}
      {!user && !busy && <Button onClick={()=>void refresh()}>Retry</Button>}
      {user && <fieldset disabled={busy} aria-busy={busy}>
        {view==="account" && <>
          {user.authenticated && !user.verified && <div className="auth-verify">
            <p>Verify your email to save and resume trips.</p>
            {go("verify","Enter verification code","button")}
            {go("resend-verification","Resend verification")}
          </div>}
          <div className="auth-actions">
            {go("change-password","Change password")}
            {go("logout","Sign out")}
          </div>
          {go("delete","Delete account","auth-link auth-danger")}
        </>}
        {view!=="account" && <form key={view} method="post" onSubmit={submit} noValidate>
          {needsEmail && <div className="auth-field">
            <label htmlFor="auth-email">Email address</label>
            <div className="auth-input">
              <Glyph name="mail"/>
              <input {...validation("email")} type="email" autoComplete="email" placeholder="you@example.com"
                defaultValue={user.authenticated ? user.email : ""}/>
            </div>
          </div>}
          {consuming && <div className="auth-field">
            <label htmlFor="auth-token">{view==="verify" ? "Verification code" : "Reset code"}</label>
            <input {...validation("token","code-help")} type="text" autoComplete="one-time-code" autoCapitalize="none"
              spellCheck={false} autoCorrect="off" placeholder="Paste your 43-character code"/>
            <small id="code-help">Valid for {view==="verify" ? "24 hours" : "20 minutes"}. {go(view==="verify" ? "resend-verification" : "forgot-password","Request a new code")}</small>
          </div>}
          {(view==="delete" || view==="change-password") && passwordField("currentPassword")}
          {(entry || consuming || view==="change-password") && passwordField(entry ? "password" : "newPassword")}
          {view==="delete" && <div className="auth-field"><label htmlFor="auth-confirmation">Type DELETE to confirm</label>
            <input {...validation("confirmation")} autoComplete="off"/></div>}
          <Button type="submit" data-danger={view==="delete"}>
            {busy ? "Please wait…" : view==="forgot-password" ? "Send reset code" : view==="logout" ? "Confirm sign out" : labels[view]}
            {!busy && entry && <Glyph name="arrow"/>}
          </Button>
        </form>}
        {(entry || view==="account") && <details key={"codes-"+view} className="auth-codes">
          <summary><Glyph name="mail"/>{view==="account"
            ? "Password reset code" : "Verification & reset codes"}<Icon name="down"/></summary>
          <div>
            {entry && <>
              {go("verify","Enter verification code")}{go("resend-verification","Resend verification")}
            </>}
            {go("reset-password","Enter reset code")}
          </div>
        </details>}
        {view==="forgot-password" && go("reset-password","Enter reset code")}
        {view==="resend-verification" && go("verify","Enter verification code")}
        {!entry && view!==home && go(home,user.authenticated ? "Back to account" : "Back to sign in","auth-back")}
      </fieldset>}
    </dialog>
  </>;
}
