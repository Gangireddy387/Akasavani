import type { Request, Response, NextFunction } from "express";
import { env } from "../../config/env.js";
import { verifyMediaAccess } from "../security/mediaSign.js";

/** Gate static /uploads in production via HMAC query signature */
export function uploadGuard(req: Request, res: Response, next: NextFunction) {
  if (!env.protectUploads) return next();

  const file = String(req.path || "").replace(/^\/+/, "");
  if (!file || file.includes("..")) {
    return res.status(400).json({ error: "Invalid media path" });
  }

  const exp = typeof req.query.exp === "string" ? req.query.exp : undefined;
  const sig = typeof req.query.sig === "string" ? req.query.sig : undefined;
  if (!verifyMediaAccess(file, exp, sig)) {
    return res.status(401).json({ error: "Media link expired or invalid" });
  }
  return next();
}
