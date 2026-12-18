import { rateLimit } from "express-rate-limit";
import type { Request } from "express";
import { env } from "../../config/env.js";
import type { AuthRequest } from "./auth.middleware.js";

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isProd ? 40 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many auth attempts — try again later" },
});

export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 180 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests — slow down" },
});

/** Tighter cap for Radio Garden proxy — keyed per authenticated user. */
export const radioSearchRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: env.isProd ? 30 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many radio searches — slow down" },
  keyGenerator: (req: Request) => {
    const userId = (req as AuthRequest).userId;
    return userId ? `radio-search:${userId}` : `radio-search:${req.ip || "unknown"}`;
  },
  validate: { keyGeneratorIpFallback: false },
});
