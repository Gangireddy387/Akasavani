import { randomUUID } from "crypto";
import type { NextFunction, Request, Response } from "express";
import pino from "pino";
import { env } from "../../config/env.js";

export const logger = pino({
  level: env.isProd ? "info" : "debug",
  base: { service: "akasavani-api" },
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level(label) {
      return { level: label };
    },
  },
});

export type RequestWithId = Request & { requestId?: string };

/** Attach `x-request-id` and a child logger on each request. */
export function requestContextMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
) {
  const incoming = req.headers["x-request-id"];
  const requestId =
    typeof incoming === "string" && incoming.trim()
      ? incoming.trim().slice(0, 80)
      : randomUUID();
  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);

  const start = Date.now();
  const child = logger.child({ requestId, method: req.method, path: req.path });

  res.on("finish", () => {
    child.info(
      {
        status: res.statusCode,
        durationMs: Date.now() - start,
      },
      "request",
    );
  });

  next();
}
