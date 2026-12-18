import { Router } from "express";
import { env } from "../../config/env.js";

const router = Router();

/** Public ICE servers for WebRTC (STUN + optional TURN from server env) */
router.get("/", (_req, res) => {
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
