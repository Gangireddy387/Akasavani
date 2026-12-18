import type { NextFunction, Response } from "express";
import type { AuthRequest } from "./auth.middleware.js";

/**
 * Block unscoped list scrapes — require ?district= (or ?region= for circles).
 *
 * Intentional public (or lightly gated) GETs that stay open by design:
 * - GET /api/health — readiness (DB); GET /api/health/live — liveness + uptime
 * - GET /api/posts/:id — share / deep-link landing (single post)
 * - GET /uploads/* — media (HMAC/CDN signed in responses when configured)
 * - GET /share/* — WhatsApp deep-link landing (frontend)
 *
 * District-scoped lists (jobs, events, civic, alerts, classifieds, circles, live)
 * use optionalAuth + this middleware + publicReadRateLimit. ICE config and
 * circle posts require auth. Phones are stripped from public list payloads.
 */
export function requireDistrictQuery(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const district = String(req.query.district || req.query.region || "").trim();
  if (!district) {
    return res.status(400).json({
      error: "district query is required",
    });
  }
  return next();
}
