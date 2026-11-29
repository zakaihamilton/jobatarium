import { readFile } from "node:fs/promises";

try {
  process.loadEnvFile(".env.local");
} catch (error) {
  if (typeof error === "object" && error !== null && "code" in error && error.code !== "ENOENT")
    throw error;
}

const { closeDatabase, getPool } = await import("../src/db/index");

const pool = await getPool("migration");
const client = await pool.connect();
try {
  await client.query("SELECT pg_advisory_lock(hashtext('jobatarium:migrations'))");
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version varchar(128) PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const version = "0001_initial";
  const existing = await client.query("SELECT 1 FROM schema_migrations WHERE version = $1", [
    version,
  ]);
  if (!existing.rowCount) {
    const sql = await readFile(
      new URL("../src/db/migrations/0001_initial.sql", import.meta.url),
      "utf8",
    );
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
      await client.query("COMMIT");
      process.stdout.write(`Applied ${version}\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } else {
    process.stdout.write(`Already applied ${version}\n`);
  }
} finally {
  await client
    .query("SELECT pg_advisory_unlock(hashtext('jobatarium:migrations'))")
    .catch(() => undefined);
  client.release();
  await closeDatabase("migration");
}
