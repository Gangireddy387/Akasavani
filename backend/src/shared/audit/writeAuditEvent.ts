import { nanoid } from "nanoid";
import type { Request } from "express";
import { query } from "../database/postgres.js";

export type AuditEventInput = {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  meta?: unknown;
  req?: Request;
};

function clientMeta(req?: Request) {
  if (!req) return { ip: null as string | null, userAgent: null as string | null };
  const xf = req.headers["x-forwarded-for"];
  const ip =
    (typeof xf === "string" ? xf.split(",")[0]?.trim() : undefined) ||
    req.socket.remoteAddress ||
    null;
  const userAgent =
    typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
  return { ip, userAgent };
}

/**
 * Best-effort audit insert. Never throws to callers — moderation must not fail
 * solely because auditing failed.
 */
export async function writeAuditEvent(input: AuditEventInput): Promise<void> {
  const { ip, userAgent } = clientMeta(input.req);
  try {
    await query(
      `INSERT INTO audit_events
        (id, actor_id, action, entity_type, entity_id, before_json, after_json, meta_json, ip, user_agent)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9,$10)`,
      [
        nanoid(),
        input.actorId || null,
        input.action,
        input.entityType,
        input.entityId || null,
        input.before == null ? null : JSON.stringify(input.before),
        input.after == null ? null : JSON.stringify(input.after),
        input.meta == null ? null : JSON.stringify(input.meta),
        ip,
        userAgent,
      ],
    );
  } catch (err) {
    console.error("[audit] write failed:", err);
  }
}
