import { defineConfig } from "@playwright/test";

const baseURL="http://127.0.0.1:16348";
export default defineConfig({
  testDir:"./test",testMatch:"dashboard.local.ts",workers:1,
  use:{baseURL,channel:"chrome",trace:"off",screenshot:"off",video:"off"},
  webServer:{
    command:"cd ../api && node dist/apps/api/src/main.js",
    env:{NODE_ENV:"test",TRAVELFIT_LOCAL_AUTH:"1",TRAVELFIT_LOCAL_WEB:"1",TRAVELFIT_PORT:"16348"},
    url:baseURL+"/api/v1/health/live",gracefulShutdown:{signal:"SIGTERM",timeout:6000},
  },
});
