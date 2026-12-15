import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:15173";
const api = "http://127.0.0.1:14318";
export default defineConfig({
  testDir: "./test",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: { baseURL, channel: "chrome", screenshot: "on" },
  webServer: [
    {
      command: "node ../api/dist/apps/api/src/demo-main.js",
      env: { NODE_ENV: "test", TRAVELFIT_PORT: "14318", TRAVELFIT_CORS_ORIGIN: baseURL },
      url: api + "/api/v1/health/ready",
      gracefulShutdown: { signal: "SIGTERM", timeout: 6000 },
    },
    { command: "vite build --outDir tmp/preview && vite preview --outDir tmp/preview --host 127.0.0.1 --port 15173 --strictPort", env: { TRAVELFIT_API_ORIGIN: api }, url: baseURL },
  ],
});
