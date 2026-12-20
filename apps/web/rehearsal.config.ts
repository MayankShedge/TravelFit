import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:15196";
export default defineConfig({
  testDir: "./test", testMatch: "**/*.spec.ts", workers: 1,
  // Two selection previews, two sequencing previews and one capped search share five admissions.
  grep: /@sequence real permission, evidence and accepted order at 320|@sequence eight visits|real complete repair|real partial preview|real preview, explicit acceptance and fresh replay desktop|reference visits stay independent and unknown at 320/,
  use: { baseURL, channel: "chrome", httpCredentials: { origin: baseURL, username: "preview", password: "local-only" } },
  webServer: {
    command: "node rehearsal.mjs", env: { NODE_ENV: "test" },
    url: baseURL + "/api/v1/health/live",
    gracefulShutdown: { signal: "SIGTERM", timeout: 6000 },
  },
});
