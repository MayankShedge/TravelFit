import { Pool } from "pg";
import { z } from "zod";
import { localConfig } from "../../../../db/local/connection.mjs";
import { attraction, destination, identifier, release, type Release } from "./records.js";
import * as sql from "./queries.js";

type Failure = "INVALID_INPUT" | "RELEASE_UNAVAILABLE" | "ATTRACTION_MISSING" |
  "INVALID_RECORD" | "DATABASE_UNAVAILABLE" | "CLOSED";

export class CatalogueError extends Error {
  readonly code: Failure;
  constructor(code: Failure) {
    super(code);
    this.code = code;
  }
}

function databasePool(target: "dev" | "test") {
  try {
    const config = localConfig(target, "app");
    const pool = new Pool({
      ...config, max: 4, idleTimeoutMillis: 10000, statement_timeout: 1000,
      async onConnect(client) {
        const { rows: [row] } = await client.query(`
          SELECT current_database() = $1 AND session_user = $2 AND current_user = $2
            AND inet_server_addr() IS NULL AND current_setting('transaction_read_only') = 'on'
            AND NOT rolsuper AND NOT rolbypassrls
            AND NOT has_schema_privilege('travelfit', 'CREATE') AS allowed
          FROM pg_catalog.pg_roles WHERE rolname = current_user
        `, [config.database, config.user]);
        if (!row?.allowed) throw new CatalogueError("DATABASE_UNAVAILABLE");
      },
    });
    // pg removes failed idle connections. Avoid leaking driver details or an unhandled error.
    pool.on("error", () => console.error("Catalogue idle connection lost"));
    return pool;
  } catch {
    throw new CatalogueError("DATABASE_UNAVAILABLE");
  }
}

function validateId(id: string) {
  if (!identifier.safeParse(id).success) throw new CatalogueError("INVALID_INPUT");
}

export function openCatalogue(target: "dev" | "test", dataset: Release["dataset"] = "real") {
  if ((target !== "dev" && target !== "test") ||
      (dataset !== "real" && !(dataset === "synthetic" && target === "test"))) {
    throw new CatalogueError("INVALID_INPUT");
  }
  const pool = databasePool(target);
  let closed = false;

  async function read<T extends Release>(statement: string, params: unknown[], shape: z.ZodType<T>) {
    if (closed) throw new CatalogueError("CLOSED");
    let rows: unknown;
    try {
      rows = (await pool.query(statement, [dataset, ...params])).rows;
    } catch {
      throw new CatalogueError("DATABASE_UNAVAILABLE");
    }
    const checked = z.array(shape).safeParse(rows);
    if (!checked.success || checked.data.some(row => row.dataset !== dataset)) {
      throw new CatalogueError("INVALID_RECORD");
    }
    return checked.data;
  }

  async function selectVersion<T extends Release>(version: string, statement: string, shape: z.ZodType<T>, extra: unknown[] = []) {
    validateId(version);
    const [record] = await read(statement, [version, ...extra], shape);
    // RLS deliberately makes absent, draft and withdrawn releases indistinguishable.
    if (!record) throw new CatalogueError("RELEASE_UNAVAILABLE");
    if (record.version !== version) throw new CatalogueError("INVALID_RECORD");
    return record;
  }

  async function getAttractions(version: string, ids: readonly string[]) {
    if (!Array.isArray(ids) || ids.length > 10) throw new CatalogueError("INVALID_INPUT");
    for (const id of ids) validateId(id);
    const unique = [...new Set(ids)];
    const result = await selectVersion(version, sql.attractions,
      release.extend({ attractions: z.array(attraction) }), [unique]);
    if (result.attractions.length !== unique.length) throw new CatalogueError("ATTRACTION_MISSING");
    return result;
  }

  // Check runtime access even on an empty catalogue. Concurrent probes share
  // one bounded query and never queue a connection per HTTP request.
  let probe: Promise<boolean> | undefined;
  function isReady(): Promise<boolean> {
    if (closed) return Promise.resolve(false);
    probe ??= pool.query("SELECT 1 FROM travelfit.release LIMIT 1")
      .then(() => !closed, () => false)
      .finally(() => { probe = undefined; });
    return probe;
  }

  const summaries = release.extend({ destinations: z.array(destination) });
  return {
    dataset,
    isReady,
    listReleases: () => read(sql.releases, [null], release),
    getRelease: (version: string) => selectVersion(version, sql.releases, release),
    latestDestinations: async () => (await read(sql.destinations, [null], summaries))[0] ?? null,
    listDestinations: (version: string) => selectVersion(version, sql.destinations, summaries),
    getAttractions,
    async getAttraction(version: string, id: string) {
      const { attractions: [item], ...metadata } = await getAttractions(version, [id]);
      if (!item) throw new CatalogueError("ATTRACTION_MISSING");
      return { ...metadata, attraction: item };
    },
    async close() {
      if (closed) return;
      closed = true;
      await pool.end();
    },
  };
}
