import { z } from "zod";

const localOrigin = z.string().refine(value => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return value === url.origin && url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
});

const settings = z.object({
  NODE_ENV: z.enum(["development", "test"]),
  TRAVELFIT_HOST: z.enum(["127.0.0.1", "::1"]).default("127.0.0.1"),
  TRAVELFIT_PORT: z.string().regex(/^[1-9]\d{0,4}$/).default("3000").transform(Number).pipe(z.int().max(65535)),
  TRAVELFIT_CORS_ORIGIN: localOrigin.optional(),
});

// Only these settings cross the process boundary. Role, socket and database
// names come exclusively from the existing local runtime configuration.
export function loadConfig(env: NodeJS.ProcessEnv) {
  const parsed = settings.safeParse(env);
  if (!parsed.success) throw new Error("Invalid local API configuration");
  const { NODE_ENV, TRAVELFIT_HOST, TRAVELFIT_PORT, TRAVELFIT_CORS_ORIGIN } = parsed.data;
  if ((env.VITEST || env.NODE_TEST_CONTEXT) && NODE_ENV !== "test") {
    throw new Error("Test runner requires test configuration");
  }
  return Object.freeze({
    target: NODE_ENV === "test" ? "test" as const : "dev" as const,
    host: TRAVELFIT_HOST, port: TRAVELFIT_PORT, origin: TRAVELFIT_CORS_ORIGIN,
  });
}
