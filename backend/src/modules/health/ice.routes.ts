import { createHmac } from "crypto";
import { Router } from "express";
import { env } from "../../config/env.js";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";

const router = Router();

function turnConfigured() {
  if (!env.turn.urls.length) return false;
  if (env.turn.secret) return true;
  return Boolean(env.turn.username && env.turn.credential);
}

function turnCredentials(userId: string) {
  if (env.turn.secret) {
    const expiry = Math.floor(Date.now() / 1000) + env.turn.ttlSec;
    const username = `${expiry}:${userId}`;
    const credential = createHmac("sha1", env.turn.secret).update(username).digest("base64");
    return { username, credential };
  }
  return { username: env.turn.username, credential: env.turn.credential };
}

/**
 * ICE servers for WebRTC (STUN + optional TURN).
 * Auth required so TURN credentials are not publicly scrapable.
 */
router.get("/", requireAuth, (req: AuthRequest, res) => {
  const iceServers: Array<Record<string, unknown>> = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const configured = turnConfigured();
  if (configured) {
    const creds = turnCredentials(String(req.userId || "user"));
    iceServers.push({
      urls: env.turn.urls,
      username: creds.username,
      credential: creds.credential,
    });
  }

  res.json({
    iceServers,
    iceCandidatePoolSize: 4,
    turnConfigured: configured,
  });
});

export default router;
