import { z } from "zod";

export type Purpose = "verify_email" | "reset_password";
type Message = { to: string; purpose: Purpose; link: string };
export type MailAdapter = (message: Message, signal: AbortSignal) => Promise<void>;

// Local startup discards messages. Only tests inject an in-memory receiver.
export function mockMail(receive: (message: Message) => void = () => {}): MailAdapter {
  return async message => { receive(message); };
}

// No environment discovery, live transport or automatic fallback in application startup.
// Require operator confirmation that rewriting/tracking is disabled before use.
export function brevoMail(config: { sender: string; apiKey: string; trackingDisabled: boolean },
  transport: typeof fetch): MailAdapter {
  if (!config.trackingDisabled || !z.email().safeParse(config.sender).success ||
      !/^[!-~]+$/.test(config.apiKey)) throw Error("Invalid delivery configuration");
  return async ({ to, purpose, link }, signal) => {
    if (new URL(link).protocol !== "https:") throw Error("HTTPS required");
    const verify = purpose === "verify_email";
    const subject = verify ? "Verify your TravelFit email" : "Reset your TravelFit password";
    const text = verify ? "Choose a new password to verify your email within 24 hours."
      : "Choose a new password within 20 minutes.";
    const response = await transport("https://api.brevo.com/v3/smtp/email", {
      method: "POST", redirect: "error", credentials: "omit", signal,
      headers: { "api-key": config.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ sender: { email: config.sender }, to: [{ email: to }], subject,
        textContent: text + "\n\n" + link + "\n\nIf you did not request this, ignore this email." }),
    });
    await response.body?.cancel();
    if (response.status !== 201) throw Error("Delivery failed");
  };
}

export function emailDelivery(origin: string, send: MailAdapter, timeoutMs = 2000) {
  const url = new URL(origin);
  if (url.origin !== origin || (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["127.0.0.1","[::1]"].includes(url.hostname))) ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2000) throw Error("Invalid delivery settings");
  let busy = false;
  // Reserve before replacement. Saturation must not invalidate a previously sent link.
  return {
    reserve() {
      if (busy) return;
      busy = true;
      let settled = false;
      return (pending?: { to: string; purpose: Purpose; token: string }) => {
        if (settled) return;
        settled = true;
        if (!pending) { busy = false; return; }
        const { to, purpose, token } = pending;
        const action = purpose === "verify_email" ? "verify" : "reset-password";
        const link = origin + "/#" + action + "=" + token;
        // Fire only after commit. No provider errors, addresses or links enter HTTP/logs.
        const signal = AbortSignal.timeout(timeoutMs);
        void (async () => {
          try {
            await send({ to, purpose, link }, signal);
          } catch {
            // A fresh request is required. Never retry or propagate provider details.
          } finally {
            busy = false;
          }
        })();
      };
    },
  };
}
