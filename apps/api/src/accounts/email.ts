import { z } from "zod";

export type Purpose = "verify_email" | "reset_password";
type Message = { to: string; purpose: Purpose; code: string; origin: string };
export type MailAdapter = (message: Message, signal: AbortSignal) => Promise<void>;

// Local startup discards messages. Only tests inject an in-memory receiver.
export function mockMail(receive: (message: Message) => void = () => {}): MailAdapter {
  return async message => { receive(message); };
}

// Only explicitly configured hosted accounts supply the live transport. No fallback.
// The operator must accept provider access to message contents and tracking metadata.
export function brevoMail(config: { sender: string; apiKey: string; policyAcknowledged: boolean },
  transport: typeof fetch): MailAdapter {
  if (!config.policyAcknowledged || !z.email().safeParse(config.sender).success ||
      !/^[!-~]+$/.test(config.apiKey)) throw Error("Invalid delivery configuration");
  return async ({ to, purpose, code, origin }, signal) => {
    if (new URL(origin).protocol !== "https:" || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw Error("Invalid delivery");
    const verify = purpose === "verify_email";
    const subject = verify ? "Verify your TravelFit email" : "Reset your TravelFit password";
    const text = [
      verify ? "TravelFit email verification code" : "TravelFit password reset code",
      code,
      verify ? "Expires in 24 hours. Choose a different password from registration."
        : "Expires in 20 minutes. Choose a new password.",
      "Open TravelFit yourself and choose " + (verify ? "Enter verification code." : "Enter reset code."),
      "Never share this code. If you did not request it, ignore this email.",
    ].join("\n\n");
    const response = await transport("https://api.brevo.com/v3/smtp/email", {
      method: "POST", redirect: "error", credentials: "omit", signal,
      headers: { "api-key": config.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ sender: { email: config.sender }, to: [{ email: to }], subject,
        textContent: text }),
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
  // Reserve before replacement. Saturation must not invalidate a previously sent code.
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
        // Fire only after commit. No provider errors, addresses or codes enter HTTP/logs.
        const signal = AbortSignal.timeout(timeoutMs);
        void (async () => {
          try {
            await send({ to, purpose, code:token, origin }, signal);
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
