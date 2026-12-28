import compression from "compression";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { registerModules } from "./modules/index.js";
import { logger, requestContextMiddleware } from "./shared/logging/logger.js";
import { captureException } from "./shared/logging/sentry.js";
import { apiRateLimit } from "./shared/middleware/rateLimit.js";
import { uploadGuard } from "./shared/middleware/uploadGuard.js";
import { serveUploads } from "./shared/media/serveUploads.js";
import { signJsonMediaPayload } from "./shared/security/signJsonMedia.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  if (env.trustProxy > 0) {
    app.set("trust proxy", env.trustProxy);
  } else if (!env.isProd) {
    // The Next.js dev server proxies /api from localhost with X-Forwarded-For.
    app.set("trust proxy", "loopback");
  }
  app.use(requestContextMiddleware);
  app.use(
    compression({
      filter(req, res) {
        const url = String(req.originalUrl || req.url || "");
        if (url.startsWith("/api/radio/listen/")) return false;
        return compression.filter(req, res);
      },
    }),
  );
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
    }),
  );

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin) {
          return cb(null, env.corsAllowNoOrigin);
        }
        if (env.corsOrigins.includes(origin)) return cb(null, true);
        return cb(new Error(`CORS blocked: ${origin}`));
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: "8mb" }));
  app.use("/api", apiRateLimit);

  // Sign / CDN-rewrite /uploads URLs in JSON so <img>/<video> hit the public edge
  app.use((_req, res, next) => {
    if (!env.protectUploads && !env.cdnBaseUrl) return next();
    const original = res.json.bind(res);
    res.json = ((body: unknown) => original(signJsonMediaPayload(body))) as typeof res.json;
    next();
  });

  // Filenames are content-unique, so CDN origin-pull and browsers can cache forever.
  app.get("/uploads/*", uploadGuard, serveUploads);

  registerModules(app);

  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      if (err?.message?.startsWith("CORS blocked")) {
        return res.status(403).json({ error: "Origin not allowed" });
      }
      if (err instanceof ZodError) {
        return res.status(400).json({ error: "Invalid request", details: err.flatten() });
      }
      logger.error({ err }, "unhandled request error");
      captureException(err);
      return res.status(500).json({ error: "Server error" });
    },
  );

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  return app;
}
