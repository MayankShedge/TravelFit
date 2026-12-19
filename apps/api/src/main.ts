import { watchShutdown } from "./shutdown.js";
import { createAuditService } from "./audits/service.js";
import { createCatalogueService } from "./catalogue/service.js";
import { createApp } from "./app.js";
import { openCatalogue } from "./catalogue/repository.js";
import { loadConfig } from "./config.js";
import { listen } from "./server.js";

async function main() {
  const config = loadConfig(process.env);
  const catalogue = openCatalogue(config.target);
  const app = createApp({
    references: catalogue.references,
    audit: createAuditService(catalogue),
    origin: config.origin, ready: catalogue.isReady, catalogue: createCatalogueService(catalogue),
    log: event => console.info(JSON.stringify(event)),
  });
  const { shutdown } = await listen(app, config, catalogue.close);
  console.info("TravelFit API listening on loopback port " + config.port);

  watchShutdown(shutdown);
}

main().catch(() => {
  console.error("API startup failed. Check local settings, runtime credentials and port availability.");
  process.exitCode = 1;
});
