import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import { env } from "../../config/env.js";
import { pgConfig, usesManagedDatabase } from "./pgConfig.js";

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function ensureDatabase() {
  if (usesManagedDatabase()) {
    console.log("Using the managed DATABASE_URL database");
    return;
  }
  const admin = new Client({
    user: env.db.user,
    password: env.db.password,
    host: env.db.host,
    port: env.db.port,
    database: "postgres",
  });

  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [
    env.db.name,
  ]);
  if (exists.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${env.db.name}"`);
    console.log(`Created database: ${env.db.name}`);
  } else {
    console.log(`Database already exists: ${env.db.name}`);
  }
  await admin.end();
}

async function runSchema() {
  const client = new Client(pgConfig());

  await client.connect();

  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf-8");
  await client.query(schema);
  const locationSchema = fs.readFileSync(path.join(__dirname, "schema-location.sql"), "utf-8");
  await client.query(locationSchema);

  // Track base schema as applied (idempotent)
  await client.query(
    `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
    ["000_base_schema"],
  );
  await client.query(
    `INSERT INTO schema_migrations (id) VALUES ($1) ON CONFLICT (id) DO NOTHING`,
    ["001_location_schema"],
  );

  const migrationsDir = path.join(__dirname, "migrations");
  if (fs.existsSync(migrationsDir)) {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    for (const file of files) {
      const id = file.replace(/\.sql$/i, "");
      const already = await client.query(
        `SELECT 1 FROM schema_migrations WHERE id = $1`,
        [id],
      );
      if (already.rowCount) {
        console.log(`Skip migration (already applied): ${file}`);
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(`INSERT INTO schema_migrations (id) VALUES ($1)`, [id]);
        await client.query("COMMIT");
        console.log(`Applied migration: ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  }

  await client.end();
  console.log(`Schema applied on ${usesManagedDatabase() ? "managed database" : env.db.name}`);
}

async function main() {
  await ensureDatabase();
  await runSchema();
}

main().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});
