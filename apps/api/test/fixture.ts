import { readFileSync } from "node:fs";
import { connect } from "../../../db/migrations.mjs";

// An immutable, reusable test release. Never disable triggers or delete shared records.
export async function ensureSyntheticCatalogue() {
  const db = await connect("test", "migrator");
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(hashtext('travelfit.tf23'))");
    const { rows } = await db.query(`
      SELECT version,dataset FROM travelfit.release WHERE version = ANY($1::text[])
    `, [["tf23_demo", "tf23_edges", "tf23_draft", "tf23_withdrawn"]]);
    if (!rows.length) {
      await db.query(readFileSync(new URL("../../../db/test/synthetic.sql", import.meta.url), "utf8"));
    } else if (rows.length !== 4 || rows.some(row => row.dataset !== "synthetic")) {
      throw new Error("Fixture name conflict");
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    await db.end();
  }
}
