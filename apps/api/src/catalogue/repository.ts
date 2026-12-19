import { references } from "../references/repository.js";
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

const MAX_WAITING_READS = 8;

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
  return catalogueReader(databasePool(target),dataset);
}

export function catalogueReader(pool: Pool, dataset: Release["dataset"]) {
  let closed = false;

  // A queued HTTP request may disappear before a socket becomes available.
  // Keep the caller awaiting acquisition and settlement, even after HTTP close.
  async function query(statement: string, params: unknown[], signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (pool.waitingCount >= MAX_WAITING_READS) throw new CatalogueError("DATABASE_UNAVAILABLE");
    if (!signal) return pool.query(statement, params);
    const client = await pool.connect();
    let discard = false;
    const onError = () => { discard = true; };
    client.once("error", onError);
    try {
      if (signal.aborted || closed) throw new CatalogueError("CLOSED");
      return await client.query(statement, params);
    } catch (error) {
      if (!(error instanceof CatalogueError)) discard = true;
      throw error;
    } finally {
      client.removeListener("error", onError);
      client.release(discard);
    }
  }

  async function read<T extends Release>(statement: string, params: unknown[], shape: z.ZodType<T>, signal?: AbortSignal) {
    if (closed) throw new CatalogueError("CLOSED");
    let rows: unknown;
    try {
      rows = (await query(statement, [dataset, ...params], signal)).rows;
    } catch {
      throw new CatalogueError("DATABASE_UNAVAILABLE");
    }
    signal?.throwIfAborted();
    const checked = z.array(shape).safeParse(rows);
    if (!checked.success || checked.data.some(row => row.dataset !== dataset)) {
      throw new CatalogueError("INVALID_RECORD");
    }
    return checked.data;
  }

  async function selectVersion<T extends Release>(version: string, statement: string, shape: z.ZodType<T>, extra: unknown[] = [], signal?: AbortSignal) {
    validateId(version);
    const [record] = await read(statement, [version, ...extra], shape, signal);
    // RLS deliberately makes absent, draft and withdrawn releases indistinguishable.
    if (!record) throw new CatalogueError("RELEASE_UNAVAILABLE");
    if (record.version !== version) throw new CatalogueError("INVALID_RECORD");
    return record;
  }

  async function getAttractions(version: string, ids: readonly string[], signal?: AbortSignal) {
    if (!Array.isArray(ids) || ids.length > 10) throw new CatalogueError("INVALID_INPUT");
    for (const id of ids) validateId(id);
    const unique = [...new Set(ids)];
    const result = await selectVersion(version, sql.attractions,
      release.extend({ attractions: z.array(attraction) }), [unique], signal);
    if (result.attractions.length !== unique.length) throw new CatalogueError("ATTRACTION_MISSING");
    return result;
  }

  // Check runtime access even on an empty catalogue. Concurrent probes share
  // one bounded query and never queue a connection per HTTP request.
  let probe: Promise<boolean> | undefined;
  function isReady(): Promise<boolean> {
    if (closed || (!probe && pool.waitingCount >= MAX_WAITING_READS)) return Promise.resolve(false);
    probe ??= pool.query("SELECT 1 FROM travelfit.release LIMIT 1")
      .then(() => !closed, () => false)
      .finally(() => { probe = undefined; });
    return probe;
  }

  const summaries = release.extend({ destinations: z.array(destination) });
  return {
    dataset,
    isReady,
    references: references(query),
    listReleases: () => read(sql.releases, [null], release),
    getRelease: (version: string) => selectVersion(version, sql.releases, release),
    latestDestinations: async (signal?: AbortSignal) => (await read(sql.destinations, [null], summaries, signal))[0] ?? null,
    listDestinations: (version: string, signal?: AbortSignal) => selectVersion(version, sql.destinations, summaries, [], signal),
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
