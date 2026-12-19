import pg from "pg";
import { env } from "../../config/env.js";

const { Pool } = pg;

const poolMax = Math.max(2, Number(process.env.DB_POOL_MAX) || (env.isProd ? 20 : 10));
const idleTimeoutMillis = Math.max(
  1_000,
  Number(process.env.DB_POOL_IDLE_MS) || 30_000,
);
const connectionTimeoutMillis = Math.max(
  1_000,
  Number(process.env.DB_POOL_CONNECT_MS) || 5_000,
);

export const pool = new Pool({
  database: env.db.name,
  user: env.db.user,
  password: env.db.password,
  host: env.db.host,
  port: env.db.port,
  max: poolMax,
  idleTimeoutMillis,
  connectionTimeoutMillis,
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  return pool.query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* ignore rollback errors */
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
