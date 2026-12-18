import pg from "pg";
import { env } from "../../config/env.js";

const { Pool } = pg;

export const pool = new Pool({
  database: env.db.name,
  user: env.db.user,
  password: env.db.password,
  host: env.db.host,
  port: env.db.port,
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  return pool.query<T>(text, params);
}
