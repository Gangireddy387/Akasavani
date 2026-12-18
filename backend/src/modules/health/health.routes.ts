import { Router } from "express";
import { env } from "../../config/env.js";
import { query } from "../../shared/database/postgres.js";

const router = Router();

router.get("/", async (_req, res) => {
  let dbOk = false;
  try {
    await query("SELECT 1 AS ok");
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const status = dbOk ? 200 : 503;
  res.status(status).json({
    ok: dbOk,
    service: "akasavani-backend",
    time: new Date().toISOString(),
    env: env.nodeEnv,
    db: dbOk ? "up" : "down",
    features: {
      protectUploads: env.protectUploads,
      turnConfigured: env.turn.urls.length > 0,
    },
  });
});

export default router;
