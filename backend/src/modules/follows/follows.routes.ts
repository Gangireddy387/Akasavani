import { Router } from "express";
import { query } from "../../shared/database/postgres.js";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import { isBlockedEitherWay } from "../../shared/safety/blocks.js";
import { followedUserIds, isFollowing } from "../../shared/follows/follows.js";

const router = Router();

router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const ids = await followedUserIds(String(req.userId));
  if (!ids.length) return res.json({ users: [] });
  const rows = await query(
    `SELECT id, name, verified, trust_score FROM users WHERE id = ANY($1::text[]) ORDER BY name ASC`,
    [ids],
  );
  res.json({
    users: rows.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      verified: Boolean(r.verified),
      trustScore: Number(r.trust_score || 0),
    })),
  });
});

router.get("/:id", requireAuth, async (req: AuthRequest, res) => {
  const followeeId = String(req.params.id || "").trim();
  if (!followeeId) return res.status(400).json({ error: "Pick someone to follow" });
  res.json({ following: await isFollowing(String(req.userId), followeeId) });
});

router.post("/:id", requireAuth, async (req: AuthRequest, res) => {
  const followeeId = String(req.params.id || "").trim();
  if (!followeeId || followeeId === req.userId) {
    return res.status(400).json({ error: "Pick someone else to follow" });
  }
  const other = await query(`SELECT id FROM users WHERE id = $1`, [followeeId]);
  if (!other.rowCount) return res.status(404).json({ error: "User not found" });
  if (await isBlockedEitherWay(String(req.userId), followeeId)) {
    return res.status(403).json({ error: "You cannot follow this person" });
  }
  await query(
    `INSERT INTO user_follows (follower_id, followee_id) VALUES ($1,$2)
     ON CONFLICT DO NOTHING`,
    [req.userId, followeeId],
  );
  res.status(201).json({ ok: true, following: true, followeeId });
});

router.delete("/:id", requireAuth, async (req: AuthRequest, res) => {
  const followeeId = String(req.params.id || "").trim();
  await query(`DELETE FROM user_follows WHERE follower_id = $1 AND followee_id = $2`, [
    req.userId,
    followeeId,
  ]);
  res.json({ ok: true, following: false, followeeId });
});

export default router;
