import type { Express } from "express";
import request from "supertest";
import { createApp } from "../../src/app.js";

/** Cached result for the current vitest worker. */
let cached: boolean | undefined;

/** True when Postgres is up and core API tables exist (auth + posts). */
export async function isDbAvailable(app: Express = createApp()): Promise<boolean> {
  if (cached !== undefined) return cached;
  try {
    const res = await request(app).get("/api/health");
    if (res.status !== 200 || res.body?.checks?.db !== "up") {
      cached = false;
      return false;
    }
    const { query } = await import("../../src/shared/database/postgres.js");
    const schema = await query<{ n: number }>(
      `SELECT COUNT(*)::int AS n
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name = ANY($1::text[])`,
      [["users", "refresh_tokens", "posts"]],
    );
    cached = Number(schema.rows[0]?.n ?? 0) >= 3;
  } catch {
    cached = false;
  }
  return cached;
}