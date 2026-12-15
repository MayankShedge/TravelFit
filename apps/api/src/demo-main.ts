import { demoTime, startDemo } from "./demo.js";

async function main() {
  const { server, shutdown } = await startDemo({
    ...process.env,
    TRAVELFIT_CORS_ORIGIN: process.env.TRAVELFIT_CORS_ORIGIN ?? "http://127.0.0.1:5173",
  });
  const address = server.address();
  if (address && typeof address === "object") {
    console.info(`Synthetic demo only · fixed clock ${demoTime} · http://127.0.0.1:${address.port}`);
  }
  function stop() {
    shutdown().catch(() => {
      console.error("Demo shutdown failed");
      process.exitCode = 1;
    });
  }
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

main().catch(() => {
  console.error("Demo startup failed. Check test credentials, local origin and port.");
  process.exitCode = 1;
});
