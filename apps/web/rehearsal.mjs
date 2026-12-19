// Test-only composition. The hosted entry point never imports this file.
import { startPreview } from "../api/dist/preview/apps/api/src/preview.js";
import { openCatalogue } from "../api/dist/preview/apps/api/src/catalogue/repository.js";
import { ingressGuard, webAssets } from "../api/dist/preview/apps/api/src/production.js";

if (process.env.NODE_ENV !== "test") throw new Error("Expected test mode");
const host = "127.0.0.1";
const port = 15196;
const guard = ingressGuard({ origin: "https://preview.invalid", password: "local-only" });
const assets = webAssets("dist");
const catalogue = openCatalogue("test");
await startPreview(catalogue, {host,port}, assets, (req,res,next) => {
  // Simulate a single overwriting edge on a dedicated loopback listener.
  if (req.headers.host !== host + ":" + port ||
      (req.headers.origin && req.headers.origin !== "http://" + host + ":" + port)) {
    res.sendStatus(400);
    return;
  }
  req.headers.host = "preview.invalid";
  if (req.headers.origin) req.headers.origin = "https://preview.invalid";
  req.headers["x-forwarded-proto"] = "https";
  req.headers["x-forwarded-for"] = "192.0.2.1";
  req.headers["cf-connecting-ip"] = "192.0.2.1";
  req.headers.authorization = "Basic " + Buffer.from("preview:local-only").toString("base64");
  guard(req,res,next);
});
