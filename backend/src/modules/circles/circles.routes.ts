import { Router } from "express";
import { nanoid } from "nanoid";
import { query } from "../../shared/database/postgres.js";
import { mapCircle, mapPost, publicUserFromRow } from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { appendSampleVisibility } from "../../shared/sampleData/sampleVisibility.js";

const CIRCLE_CREATORS = new Set(["politician", "reporter", "admin", "super_admin"]);
const CIRCLE_CATEGORIES = new Set(["community", "party", "civic", "ward"]);

const router = Router();
router.use(publicReadRateLimit);

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(401).json({ error: "Unauthorized" });
  const user = userRes.rows[0];
  const role = String(user.role || "");
  if (!CIRCLE_CREATORS.has(role)) {
    return res.status(403).json({ error: "Only politicians and reporters can create circles" });
  }

  const name = String(req.body.name || "").trim();
  const description = String(req.body.description || "").trim();
  const category = String(req.body.category || "community").trim().toLowerCase();
  const regionInput = String(req.body.region || "").trim();
  const region =
    regionInput ||
    [user.village || user.mandal, user.district].filter(Boolean).join(", ") ||
    String(user.district || "");

  if (name.length < 3) return res.status(400).json({ error: "Circle name is required" });
  if (description.length < 3) {
    return res.status(400).json({ error: "Add a short description" });
  }
  if (!CIRCLE_CATEGORIES.has(category)) {
    return res.status(400).json({
      error: "Category must be community, party, civic, or ward",
    });
  }

  const id = nanoid();
  await query(
    `INSERT INTO circles (id, name, description, category, member_count, verified, region)
     VALUES ($1,$2,$3,$4,1,$5,$6)`,
    [id, name, description, category, role === "admin" || role === "super_admin", region],
  );
  await query(`INSERT INTO user_circles (user_id, circle_id) VALUES ($1,$2)`, [
    req.userId,
    id,
  ]);

  const created = await query(`SELECT * FROM circles WHERE id = $1`, [id]);
  res.status(201).json({ circle: mapCircle(created.rows[0]) });
});

router.get("/", optionalAuth, requireDistrictQuery, async (req: AuthRequest, res) => {
  const { category, q } = req.query;
  const district = String(req.query.district || req.query.region || "").trim();
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (district) {
    params.push(`%${district}%`);
    const districtIdx = params.length;
    if (req.userId) {
      params.push(req.userId);
      const userIdx = params.length;
      // Include your own sample circles and memberships even if region text differs.
      clauses.push(
        `(region ILIKE $${districtIdx} OR sample_owner_id = $${userIdx} OR id IN (SELECT circle_id FROM user_circles WHERE user_id = $${userIdx}))`,
      );
    } else {
      clauses.push(`region ILIKE $${districtIdx}`);
    }
  }
  if (typeof category === "string" && category.trim()) {
    params.push(category.trim().toLowerCase());
    clauses.push(`LOWER(category) = $${params.length}`);
  }
  if (typeof q === "string" && q.trim()) {
    params.push(`%${q.trim()}%`);
    clauses.push(
      `(name ILIKE $${params.length} OR description ILIKE $${params.length} OR region ILIKE $${params.length})`,
    );
  }
  appendSampleVisibility(clauses, params, "sample_owner_id", req.userId);

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await query(
    `SELECT * FROM circles ${where} ORDER BY member_count DESC, name ASC LIMIT 100`,
    params,
  );
  res.json({ circles: rows.rows.map((r) => mapCircle(r)) });
});

router.get("/:id", optionalAuth, async (req: AuthRequest, res) => {
  const rows = await query(`SELECT * FROM circles WHERE id = $1`, [req.params.id]);
  if (!rows.rowCount) return res.status(404).json({ error: "Circle not found" });
  const circle = rows.rows[0];
  if (
    Boolean(circle.is_sample) &&
    String(circle.sample_owner_id || "") !== String(req.userId || "")
  ) {
    return res.status(404).json({ error: "Circle not found" });
  }
  res.json({ circle: mapCircle(circle) });
});

router.get("/:id/posts", requireAuth, async (req, res) => {
  const circleId = String(req.params.id);
  const circle = await query(`SELECT id FROM circles WHERE id = $1`, [circleId]);
  if (!circle.rowCount) return res.status(404).json({ error: "Circle not found" });

  const rows = await query(
    `SELECT * FROM posts
     WHERE circle_id = $1 AND COALESCE(hidden, false) = false
     ORDER BY created_at DESC, id DESC
     LIMIT 20`,
    [circleId],
  );

  const authorIds = Array.from(
    new Set(rows.rows.map((r) => String(r.author_id)).filter(Boolean)),
  );
  const authorsRes = authorIds.length
    ? await query(`SELECT * FROM users WHERE id = ANY($1::text[])`, [authorIds])
    : { rows: [] as Record<string, unknown>[] };
  const authors = new Map(
    authorsRes.rows.map((u) => [String(u.id), publicUserFromRow(u)]),
  );

  const posts = rows.rows.map((r) => ({
    ...mapPost(r),
    author: authors.get(String(r.author_id)) || null,
  }));
  res.json({ posts });
});

router.post("/:id/join", requireAuth, async (req: AuthRequest, res) => {
  const circle = await query(`SELECT id FROM circles WHERE id = $1`, [req.params.id]);
  if (!circle.rowCount) return res.status(404).json({ error: "Circle not found" });

  const existing = await query(
    `SELECT 1 FROM user_circles WHERE user_id = $1 AND circle_id = $2`,
    [req.userId, req.params.id],
  );

  if (existing.rowCount) {
    await query(`DELETE FROM user_circles WHERE user_id = $1 AND circle_id = $2`, [
      req.userId,
      req.params.id,
    ]);
    await query(
      `UPDATE circles SET member_count = GREATEST(member_count - 1, 0) WHERE id = $1`,
      [req.params.id],
    );
    return res.json({ joined: false, circleId: req.params.id });
  }

  await query(`INSERT INTO user_circles (user_id, circle_id) VALUES ($1,$2)`, [
    req.userId,
    req.params.id,
  ]);
  await query(`UPDATE circles SET member_count = member_count + 1 WHERE id = $1`, [
    req.params.id,
  ]);
  return res.json({ joined: true, circleId: req.params.id });
});

export default router;
