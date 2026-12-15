import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const origin = process.env.TRAVELFIT_API_ORIGIN ?? "";
if (origin) {
  const url = new URL(origin);
  if (url.origin !== origin || url.protocol !== "http:" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Expected an exact local HTTP API origin");
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: false,
  envPrefix: [],
  define: { "import.meta.env.API_ORIGIN": JSON.stringify(origin) },
  server: {
    host: "127.0.0.1", port: 5173, strictPort: true,
    fs: { allow: [import.meta.dirname, resolve("../../packages/contracts/dist"), resolve("../../node_modules")] },
  },
});
