import { createApp } from "./app.js";
import { createAuditService } from "./audits/service.js";
import { openCatalogue } from "./catalogue/repository.js";
import { createCatalogueService } from "./catalogue/service.js";
import { loadConfig } from "./config.js";
import { listen } from "./server.js";

export const demoTime = "2026-12-14T09:00:00Z";

export async function startDemo(env: NodeJS.ProcessEnv) {
  const config = loadConfig(env);
  if (config.target !== "test" || !config.origin) throw new Error("Expected test and a local origin");
  const reader = openCatalogue("test", "synthetic");
  const app = createApp({
    references: reader.references,
    origin: config.origin,
    ready: reader.isReady,
    catalogue: createCatalogueService(reader),
    audit: createAuditService(reader, () => demoTime),
    log: event => console.info(JSON.stringify(event)),
  });
  return listen(app, { host: "127.0.0.1", port: env.TRAVELFIT_PORT ? config.port : 0 }, reader.close);
}
