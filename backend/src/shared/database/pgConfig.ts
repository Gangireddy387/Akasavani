import type { ClientConfig, PoolConfig } from "pg";
import { env } from "../../config/env.js";

function databaseUrl() {
  return (process.env.DATABASE_URL || "").trim();
}

function sslOption() {
  const url = databaseUrl();
  const forced = (process.env.DB_SSL || "").trim().toLowerCase();
  if (forced === "false" || forced === "0" || forced === "off") return undefined;
  if (forced === "true" || forced === "1" || forced === "on" || url) {
    return { rejectUnauthorized: false };
  }
  return undefined;
}

/** Shared Postgres settings for the pool and migrations. */
export function pgConfig(): ClientConfig & PoolConfig {
  const url = databaseUrl();
  const ssl = sslOption();
  if (url) {
    return { connectionString: url, ssl };
  }
  return {
    database: env.db.name,
    user: env.db.user,
    password: env.db.password,
    host: env.db.host,
    port: env.db.port,
    ssl,
  };
}

export function usesManagedDatabase() {
  return Boolean(databaseUrl());
}
