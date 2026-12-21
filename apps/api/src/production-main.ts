import { hostedAccounts } from "./accounts/hosted.js";
import { hostedCatalogue } from "./catalogue/hosted.js";
import { productionConfig, ingressGuard, StartupFailure, webAssets } from "./production.js";
import { startPreview } from "./preview.js";

async function main() {
  const config = productionConfig(process.env);
  const assets = webAssets("apps/web/dist");
  const catalogue = await hostedCatalogue(config.database);
  const accounts = config.accounts ? hostedAccounts(config.ingress.origin,config.accounts,fetch) : undefined;
  if (accounts && !(await accounts.ready())) {
    console.warn("Account startup verification failed. Check TLS, role, privileges and schema. Guest tools available.");
  }
  await startPreview(catalogue,config,assets,ingressGuard(config.ingress),accounts);
}

main().catch(error => {
  console.error(error instanceof StartupFailure ? error.message : "Preview startup failed. Check runtime and port.");
  process.exitCode = 1;
});
