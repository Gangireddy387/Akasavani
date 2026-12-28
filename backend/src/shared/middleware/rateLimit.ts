import { rateLimit } from "express-rate-limit";
import type { NextFunction, Request, Response } from "express";
import { env } from "../../config/env.js";
import type { AuthRequest } from "./auth.middleware.js";
import { createRedisRateLimitStore } from "./redisRateLimitStore.js";

function withOptionalRedisStore(prefix: string) {
  const store = createRedisRateLimitStore(prefix);
  return store ? { store } : {};
}

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isProd ? 40 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many auth attempts — try again later" },
  ...withOptionalRedisStore("auth"),
});

export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 180 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests — slow down" },
  ...withOptionalRedisStore("api"),
  // Monitors / LBs poll health often — never 429 them
  skip: (req) => {
    const raw = (req.originalUrl || req.url || "").split("?")[0];
    return (
      raw === "/api/health" ||
      raw.startsWith("/api/health/") ||
      raw === "/health" ||
      raw.startsWith("/health/")
    );
  },
});

/**
 * Stricter cap for public Local Services list GETs (jobs / events / civic / alerts / classifieds).
 * Stacked on top of apiRateLimit — keyed by IP (+ user when present).
 */
const publicReadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 60 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many list requests — slow down" },
  ...withOptionalRedisStore("public-read"),
  keyGenerator: (req: Request) => {
    const userId = (req as AuthRequest).userId;
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    return userId ? `public-read:${userId}` : `public-read:${ip}`;
  },
  validate: { keyGeneratorIpFallback: false },
});

/** Apply public-read limit to GET only — writes stay on the global API budget. */
export function publicReadRateLimit(req: Request, res: Response, next: NextFunction) {
  if (req.method !== "GET") return next();
  return publicReadLimiter(req, res, next);
}

/** Analytics batches from the app — keyed by IP so guests share the same budget. */
export const analyticsIngestRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 60 : 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many analytics events — slow down" },
  ...withOptionalRedisStore("analytics"),
});

/** Cap live radio stream opens — keyed by IP (HTML audio cannot send Bearer). */
export const radioListenRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 40 : 180,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many radio streams — slow down" },
  ...withOptionalRedisStore("radio-listen"),
});

/** Tighter cap for Radio Garden proxy — keyed per authenticated user. */
export const radioSearchRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 30 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many radio searches — slow down" },
  ...withOptionalRedisStore("radio"),
  keyGenerator: (req: Request) => {
    const userId = (req as AuthRequest).userId;
    return userId ? `radio-search:${userId}` : `radio-search:${req.ip || "unknown"}`;
  },
  validate: { keyGeneratorIpFallback: false },
});
