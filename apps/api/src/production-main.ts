import { hostedCatalogue } from "./catalogue/hosted.js";
import { productionConfig, ingressGuard, StartupFailure, webAssets } from "./production.js";
import { startPreview } from "./preview.js";

async function main() {
  const config = productionConfig(process.env);
  const assets = webAssets("apps/web/dist");
  const catalogue = await hostedCatalogue(config.database);
  await startPreview(catalogue,config,assets,ingressGuard(config.ingress));
}

main().catch(error => {
  console.error(error instanceof StartupFailure ? error.message : "Preview startup failed. Check runtime and port.");
  process.exitCode = 1;
});
