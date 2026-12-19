export function watchShutdown(shutdown: () => Promise<void>) {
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
