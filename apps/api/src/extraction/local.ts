import { constants, openSync, closeSync, fstatSync, readFileSync } from "node:fs";
import { findPackageJSON } from "node:module";
import { dirname, join } from "node:path";
import { groqProvider, type GroqModel, type Measurement } from "./groq.js";

// Never auto-load from the environment, CWD, Vite, or another project's account.
export function localGroq(enabled = false, observe?: (metrics: Measurement) => void, pinned?: GroqModel, facts = false) {
  if (!enabled || process.env.NODE_ENV !== "development" || process.env.VITEST || process.env.NODE_TEST_CONTEXT) return;
  const manifest = findPackageJSON("./", import.meta.url);
  if (!manifest) return;
  try {
    const fd = openSync(join(dirname(manifest), ".env.travelfit-groq.local"),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const file = fstatSync(fd);
      if (!file.isFile() || file.uid !== process.getuid?.() || (file.mode & 0o077) || file.size > 512) return;
      const key = /^TRAVELFIT_GROQ_API_KEY=([A-Za-z0-9_-]{20,256})$/.exec(readFileSync(fd, "utf8").trim())?.[1];
      return key ? groqProvider(key, fetch, observe, pinned, facts) : undefined;
    } finally { closeSync(fd); }
  } catch { return; }
}
