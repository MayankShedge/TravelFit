import { watchShutdown } from "./shutdown.js";
import { createAuditService } from "./audits/service.js";
import { createCatalogueService } from "./catalogue/service.js";
import { createApp } from "./app.js";
import { openCatalogue } from "./catalogue/repository.js";
import { loadConfig } from "./config.js";
import { listen } from "./server.js";
import { authHandler } from "./accounts/controller.js";
import { openAccountDatabase } from "./accounts/database.js";
import { sessionService } from "./accounts/sessions.js";

async function main() {
  const config = loadConfig(process.env);
  const catalogue = openCatalogue(config.target);
  // This entry point only accepts local development/test. Hosted preview never mounts auth.
  let accounts: ReturnType<typeof openAccountDatabase> | undefined;
  const host = config.host === "::1" ? "[::1]" : config.host;
  const auth = process.env.TRAVELFIT_LOCAL_AUTH === "1" ? authHandler(
    new URL(`http://${host}:${config.port}`).origin,
    sessionService({
      transaction: (id, run) => (accounts ??= openAccountDatabase(config.target)).transaction(id, run),
    }),
  ) : undefined;
  const app = createApp({
    ...(auth ? { auth } : {}),
    references: catalogue.references,
    audit: createAuditService(catalogue),
    origin: config.origin, ready: catalogue.isReady, catalogue: createCatalogueService(catalogue),
    log: event => console.info(JSON.stringify(event)),
  });
  const { shutdown } = await listen(app, config, async () => {
    await Promise.all([catalogue.close(), accounts?.close()]);
  });
  console.info("TravelFit API listening on loopback port " + config.port);

  watchShutdown(shutdown);
}

main().catch(() => {
  console.error("API startup failed. Check local settings, runtime credentials and port availability.");
  process.exitCode = 1;
});
