/** Opaque keyset cursor: timestamp + id (base64url JSON). */

import { toIsoTimestamp } from "../time/isoTimestamp.js";

export type KeysetCursor = { t: string; i: string };

export function encodeKeysetCursor(at: string | Date, id: string): string {
  const t = toIsoTimestamp(at);
  return Buffer.from(JSON.stringify({ t, i: id }), "utf8").toString("base64url");
}

export function decodeKeysetCursor(raw: unknown): KeysetCursor | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as {
      t?: unknown;
      i?: unknown;
    };
    if (typeof parsed.t !== "string" || typeof parsed.i !== "string") return null;
    if (Number.isNaN(Date.parse(parsed.t))) return null;
    return { t: parsed.t, i: parsed.i };
  } catch {
    return null;
  }
}

export function parseLimit(
  raw: unknown,
  fallback = 20,
  max = 50,
): number {
  const n = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : fallback;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(1, Math.floor(n)));
}

/**
 * Append DESC keyset predicate: (col, id) < (cursor.t, cursor.i)
 * Returns SQL fragment (may be empty) and pushes params.
 */
export function appendKeysetDesc(
  col: string,
  idCol: string,
  cursor: KeysetCursor | null,
  params: unknown[],
): string {
  if (!cursor) return "";
  params.push(cursor.t, cursor.i);
  const tIdx = params.length - 1;
  const iIdx = params.length;
  return ` AND (${col}, ${idCol}) < ($${tIdx}::timestamptz, $${iIdx})`;
}

/** ASC keyset: (col, id) > (cursor.t, cursor.i) */
export function appendKeysetAsc(
  col: string,
  idCol: string,
  cursor: KeysetCursor | null,
  params: unknown[],
): string {
  if (!cursor) return "";
  params.push(cursor.t, cursor.i);
  const tIdx = params.length - 1;
  const iIdx = params.length;
  return ` AND (${col}, ${idCol}) > ($${tIdx}::timestamptz, $${iIdx})`;
}

export function pageResult<T extends { id: string }>(
  rows: T[],
  limit: number,
  atOf: (row: T) => string | Date,
): { items: T[]; nextCursor: string | null; hasMore: boolean } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeKeysetCursor(atOf(last), last.id) : null;
  return { items, nextCursor, hasMore: Boolean(nextCursor) };
}

export function encodeOpaqueCursor(payload: Record<string, string | number>): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeOpaqueCursor(
  raw: unknown,
): Record<string, string | number> | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const out: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string" || typeof value === "number") out[key] = value;
    }
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

export function pageSlice<T>(rows: T[], limit: number): { items: T[]; hasMore: boolean } {
  const hasMore = rows.length > limit;
  return { items: hasMore ? rows.slice(0, limit) : rows, hasMore };
}

export function pageOpaqueResult<T>(
  rows: T[],
  limit: number,
  cursorOf: (row: T) => Record<string, string | number>,
): { items: T[]; nextCursor: string | null; hasMore: boolean } {
  const { items, hasMore } = pageSlice(rows, limit);
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? encodeOpaqueCursor(cursorOf(last)) : null;
  return { items, nextCursor, hasMore: Boolean(nextCursor) };
}
