import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";

// Local targets only. Never use a connection URL or fall back to another environment.
export function localConfig(target, role) {
  if (!["dev", "test"].includes(target) || !["app", "migrator", "accounts"].includes(role)) {
    throw new Error("Invalid local target or role");
  }
  const database = `travelfit_${target}`;
  const user = `${database}_${role}`;
  const file = join(homedir(), ".config", "travelfit", user + ".env");
  const info = statSync(file);
  if (info.uid !== process.getuid() || (info.mode & 0o077) !== 0) {
    throw new Error("Unsafe credential file permissions");
  }
  const { PGPASSWORD: password } = parseEnv(readFileSync(file, "utf8"));
  if (!password) throw new Error("Missing password");

  return {
    host: "/tmp", port: 5432, user, database, password, ssl: false,
    connectionTimeoutMillis: 5000, statement_timeout: 5000,
  };
}
