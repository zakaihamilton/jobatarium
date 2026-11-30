import { readdir, readFile } from "node:fs/promises";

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
  const ownerRole = process.env.NANOGRES_MIGRATION_OWNER_ROLE?.trim();
  if (ownerRole) {
    if (!/^[a-z_][a-z0-9_]*$/.test(ownerRole)) {
      throw new Error("NANOGRES_MIGRATION_OWNER_ROLE must be a PostgreSQL identifier.");
    }
    await client.query(`SET ROLE "${ownerRole}"`);
  }
  await client.query("SELECT pg_advisory_lock(hashtext('jobatarium:migrations'))");
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version varchar(128) PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
  )`);
  const migrationsUrl = new URL("../src/db/migrations/", import.meta.url);
  const files = (await readdir(migrationsUrl))
    .filter((file) => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
    .sort();
  for (const file of files) {
    const version = file.slice(0, -4);
    const existing = await client.query("SELECT 1 FROM schema_migrations WHERE version = $1", [
      version,
    ]);
    if (existing.rowCount) {
      process.stdout.write(`Already applied ${version}\n`);
      continue;
    }
    const sql = await readFile(new URL(file, migrationsUrl), "utf8");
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
  }
} finally {
  await client
    .query("SELECT pg_advisory_unlock(hashtext('jobatarium:migrations'))")
    .catch(() => undefined);
  client.release();
  await closeDatabase("migration");
}
