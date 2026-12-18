import { Router } from "express";
import { env } from "../../config/env.js";
import { requireAuth } from "../../shared/middleware/auth.middleware.js";

const router = Router();

/**
 * ICE servers for WebRTC (STUN + optional TURN).
 * Auth required so TURN credentials are not publicly scrapable.
 */
router.get("/", requireAuth, (_req, res) => {
  const iceServers: Array<Record<string, unknown>> = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  if (env.turn.urls.length && env.turn.username && env.turn.credential) {
    iceServers.push({
      urls: env.turn.urls,
      username: env.turn.username,
      credential: env.turn.credential,
    });
  }

  res.json({ iceServers, iceCandidatePoolSize: 4 });
});

export default router;
