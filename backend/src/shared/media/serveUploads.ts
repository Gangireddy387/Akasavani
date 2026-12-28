import fs from "fs";
import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { objectPublicUrl, objectStorageEnabled } from "./objectStorage.js";
import {
  SAFE_UPLOAD_NAME,
  pendingTranscodeSource,
  smallVariantName,
  uploadFilePath,
} from "./paths.js";

const IMMUTABLE = "public, max-age=604800, immutable";

function sendLocal(res: Response, name: string, cacheControl: string) {
  if (env.cdnBaseUrl) res.setHeader("Access-Control-Allow-Origin", "*");
  res.sendFile(uploadFilePath(name), {
    headers: { "Cache-Control": cacheControl },
    dotfiles: "deny",
  });
}

/**
 * GET /uploads/<file>[?size=sm]
 * Local file → pending video source (still transcoding) → object storage redirect → 404.
 */
export function serveUploads(req: Request, res: Response) {
  let name: string;
  try {
    name = decodeURIComponent(String((req.params as Record<string, string>)[0] || ""));
  } catch {
    return res.status(400).json({ error: "Invalid media path" });
  }
  if (!name || !SAFE_UPLOAD_NAME.test(name) || name.startsWith(".")) {
    return res.status(404).json({ error: "Not found" });
  }

  const small = req.query.size === "sm" ? smallVariantName(name) : null;
  const wanted = small || name;
  if (fs.existsSync(uploadFilePath(wanted))) return sendLocal(res, wanted, IMMUTABLE);
  if (small && !objectStorageEnabled() && fs.existsSync(uploadFilePath(name))) {
    return sendLocal(res, name, IMMUTABLE);
  }

  const source = pendingTranscodeSource(name);
  if (source) return sendLocal(res, source, "public, max-age=60");

  if (objectStorageEnabled()) {
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.redirect(302, objectPublicUrl(wanted));
  }
  return res.status(404).json({ error: "Not found" });
}
