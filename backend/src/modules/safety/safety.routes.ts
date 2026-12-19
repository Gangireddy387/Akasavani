import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import { blockedUserIds } from "../../shared/safety/blocks.js";

const router = Router();

router.get("/blocks", requireAuth, async (req: AuthRequest, res) => {
  const ids = await blockedUserIds(String(req.userId));
  if (!ids.length) return res.json({ users: [] });
  const rows = await query(`SELECT id, name FROM users WHERE id = ANY($1::text[])`, [ids]);
  res.json({
    users: rows.rows.map((r) => ({ id: String(r.id), name: String(r.name) })),
  });
});

router.post("/blocks/:id", requireAuth, async (req: AuthRequest, res) => {
  const blockedId = String(req.params.id || "").trim();
  if (!blockedId || blockedId === req.userId) {
    return res.status(400).json({ error: "Pick someone else to block" });
  }
  const other = await query(`SELECT id FROM users WHERE id = $1`, [blockedId]);
  if (!other.rowCount) return res.status(404).json({ error: "User not found" });
  await query(
    `INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1,$2)
     ON CONFLICT DO NOTHING`,
    [req.userId, blockedId],
  );
  try {
    await query(
      `DELETE FROM user_follows
       WHERE (follower_id = $1 AND followee_id = $2)
          OR (follower_id = $2 AND followee_id = $1)`,
      [req.userId, blockedId],
    );
  } catch {
    /* follows table may be missing until migrate */
  }
  res.status(201).json({ ok: true, blockedId });
});

router.delete("/blocks/:id", requireAuth, async (req: AuthRequest, res) => {
  const blockedId = String(req.params.id || "").trim();
  await query(`DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2`, [
    req.userId,
    blockedId,
  ]);
  res.json({ ok: true, blockedId });
});

const appealSchema = z.object({
  body: z.string().min(8).max(1000),
});

router.post("/appeals", requireAuth, async (req: AuthRequest, res) => {
  const parsed = appealSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Explain why this should be restored" });
  const postId = String(req.body.postId || "").trim();
  const post = await query(`SELECT id, author_id, hidden, title FROM posts WHERE id = $1`, [postId]);
  if (!post.rowCount) return res.status(404).json({ error: "Post not found" });
  if (String(post.rows[0].author_id) !== String(req.userId)) {
    return res.status(403).json({ error: "Only the author can appeal" });
  }
  if (!Boolean(post.rows[0].hidden)) {
    return res.status(400).json({ error: "This post is not hidden" });
  }
  try {
    await query(
      `INSERT INTO moderation_appeals (id, post_id, user_id, body)
       VALUES ($1,$2,$3,$4)`,
      [nanoid(), postId, req.userId, parsed.data.body.trim()],
    );
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23505") {
      return res.status(409).json({ error: "You already appealed this post" });
    }
    throw err;
  }
  res.status(201).json({ ok: true });
});

router.get("/appeals/mine", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT a.*, p.title
     FROM moderation_appeals a
     JOIN posts p ON p.id = a.post_id
     WHERE a.user_id = $1
     ORDER BY a.created_at DESC
     LIMIT 50`,
    [req.userId],
  );
  res.json({
    appeals: rows.rows.map((r) => ({
      id: String(r.id),
      postId: String(r.post_id),
      title: String(r.title),
      body: String(r.body),
      status: String(r.status),
      createdAt: new Date(String(r.created_at)).toISOString(),
    })),
  });
});

router.get("/hidden-posts", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT id, title, body, created_at
     FROM posts
     WHERE author_id = $1 AND COALESCE(hidden, false) = true
     ORDER BY created_at DESC
     LIMIT 50`,
    [req.userId],
  );
  res.json({
    posts: rows.rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      body: String(r.body),
      createdAt: new Date(String(r.created_at)).toISOString(),
    })),
  });
});

export default router;
