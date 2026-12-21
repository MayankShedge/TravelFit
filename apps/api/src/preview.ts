import type { hostedAccounts } from "./accounts/hosted.js";
import type { RequestHandler } from "express";
import { createApp } from "./app.js";
import { createAuditService } from "./audits/service.js";
import { createCatalogueService } from "./catalogue/service.js";
import type { openCatalogue } from "./catalogue/repository.js";
import { listen } from "./server.js";
import { watchShutdown } from "./shutdown.js";

export async function startPreview(catalogue: ReturnType<typeof openCatalogue>,
  address: Parameters<typeof listen>[1], assets: RequestHandler, ingress: RequestHandler,
  accounts?: ReturnType<typeof hostedAccounts>) {
  const app = createApp({
    assets, ingress, references: catalogue.references,
    ...(accounts ? {auth:accounts.handler} : {}),
    ready: async () => (await Promise.all([catalogue.isReady(),accounts?.ready() ?? true])).every(Boolean),
    audit: createAuditService(catalogue), catalogue: createCatalogueService(catalogue),
    log: event => console.info(JSON.stringify(event)),
  });
  const { shutdown } = await listen(app,address,async () => {
    await Promise.all([catalogue.close(),accounts?.close()]);
  });
  watchShutdown(shutdown);
  console.info("TravelFit preview listening on port " + address.port);
}
