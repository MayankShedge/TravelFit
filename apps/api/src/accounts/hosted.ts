import type { productionConfig } from "../production.js";
import { accountCleanup } from "./cleanup.js";
import { authHandler } from "./controller.js";
import { openHostedAccounts } from "./database.js";
import { brevoMail, emailDelivery } from "./email.js";
import { sessionService } from "./sessions.js";

type Settings = NonNullable<ReturnType<typeof productionConfig>["accounts"]>;

export function hostedAccounts(origin:string, config:Settings, transport:typeof fetch,
  database = openHostedAccounts(config.host,config.password)) {
  const delivery = emailDelivery(origin,brevoMail(config,transport));
  const auth = authHandler(origin,sessionService(database,delivery));
  const sweep = accountCleanup(database);
  // One bounded cleanup after activity. Never wake a suspended database just to poll.
  let active = false;
  const timer = setInterval(() => {
    if (!active) return;
    active = false;
    void sweep().catch(() => console.error("Account cleanup unavailable"));
  },60_000).unref();
  let probe: Promise<boolean> | undefined;
  return {
    handler: ((req,res,next) => {
      active = true;
      return auth(req,res,next);
    }) satisfies typeof auth,
    ready() {
      probe ??= database.transaction(null,async db =>
        (await db.query("SELECT 1 FROM accounts.limit_key WHERE singleton")).rowCount === 1)
        .catch(() => false).finally(() => { probe = undefined; });
      return probe;
    },
    close() {
      clearInterval(timer);
      return database.close();
    },
  };
}
