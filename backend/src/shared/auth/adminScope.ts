import type { Response } from "express";
import { query } from "../database/postgres.js";

/** Admins moderate their home district only; super admins see every district. */
export type ScopedActor = {
  role?: string | null;
  district?: string | null;
  location?: { district?: string | null } | null;
};

export const OUT_OF_DISTRICT_ERROR = "This is outside your district";

function districtKey(value: unknown) {
  return String(value ?? "").trim().toLowerCase();
}

/** `null` means every district. An admin without a home district gets an empty scope (sees nothing). */
export function scopeDistrict(actor: ScopedActor): string | null {
  if (actor.role === "super_admin") return null;
  return districtKey(actor.location?.district ?? actor.district);
}

export function inAdminScope(actor: ScopedActor, district: unknown) {
  const scope = scopeDistrict(actor);
  if (scope === null) return true;
  return Boolean(scope) && districtKey(district) === scope;
}

/** SQL fragment starting with ` AND `, or "" for super admins. Pushes its own parameter. */
export function scopeSql(actor: ScopedActor, column: string, params: unknown[]) {
  const scope = scopeDistrict(actor);
  if (scope === null) return "";
  if (!scope) return " AND FALSE";
  params.push(scope);
  return ` AND lower(btrim(${column})) = $${params.length}`;
}

/** Sends 403 and returns true when the district is outside the actor's scope. */
export function denyOutOfScope(actor: ScopedActor, district: unknown, res: Response) {
  if (inAdminScope(actor, district)) return false;
  res.status(403).json({ error: OUT_OF_DISTRICT_ERROR });
  return true;
}

const DISTRICT_LOOKUPS = {
  user: `SELECT district FROM users WHERE id = $1`,
  post: `SELECT district FROM posts WHERE id = $1`,
  job: `SELECT district FROM jobs WHERE id = $1`,
  classified: `SELECT district FROM classifieds WHERE id = $1`,
  live_session: `SELECT district FROM live_sessions WHERE id = $1`,
  alert: `SELECT district FROM local_alerts WHERE id = $1`,
  event: `SELECT district FROM events WHERE id = $1`,
  civic: `SELECT district FROM civic_reports WHERE id = $1`,
  circle: `SELECT u.district FROM circles c LEFT JOIN users u ON u.id = c.owner_id WHERE c.id = $1`,
  appeal: `SELECT p.district FROM moderation_appeals a JOIN posts p ON p.id = a.post_id WHERE a.id = $1`,
  chat_report: `SELECT u.district
     FROM message_reports r
     JOIN messages m ON m.id = r.message_id
     LEFT JOIN users u ON u.id = m.sender_id
     WHERE r.id = $1`,
} as const;

export type ScopedEntity = keyof typeof DISTRICT_LOOKUPS;

/**
 * Resolves to false after sending 403 when the row sits outside the actor's district.
 * Missing rows pass through so the route keeps its own 404.
 */
export async function guardAdminScope(
  actor: ScopedActor,
  entity: ScopedEntity,
  id: string,
  res: Response,
) {
  if (scopeDistrict(actor) === null) return true;
  const found = await query<{ district: string | null }>(DISTRICT_LOOKUPS[entity], [id]);
  if (!found.rowCount) return true;
  return !denyOutOfScope(actor, found.rows[0].district, res);
}
