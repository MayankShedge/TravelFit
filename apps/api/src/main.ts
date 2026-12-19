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

  let stopping = false;
  function stop() {
    if (stopping) return;
    stopping = true;
    // Last resort for a stuck driver or a resource that keeps Node alive.
    setTimeout(() => {
      console.error("Shutdown deadline exceeded");
      process.exit(1);
    }, 10000).unref();
    shutdown().then(() => console.info("TravelFit API stopped"), () => {
      console.error("Shutdown failed");
      process.exitCode = 1;
    });
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch(() => {
  console.error("API startup failed. Check local settings, runtime credentials and port availability.");
  process.exitCode = 1;
});
