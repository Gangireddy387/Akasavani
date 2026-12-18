import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env.js";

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
