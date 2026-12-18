import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { mapJob } from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { enqueueDistrictDigest } from "../../shared/notifications/districtDigest.js";
import { emitJobPending } from "../../shared/realtime/socket.js";
import { appendSampleVisibility } from "../../shared/sampleData/sampleVisibility.js";

const router = Router();
router.use(publicReadRateLimit);

const AUTO_APPROVE_ROLES = new Set(["admin", "super_admin"]);

router.get("/", optionalAuth, requireDistrictQuery, async (req: AuthRequest, res) => {
  const { district, q, cursor, limit: limitRaw } = req.query;
  const limit = parseLimit(limitRaw, 40, 100);
  const cursorKey = decodeKeysetCursor(cursor);
  const clauses: string[] = [`jobs.status = 'approved'`];
  const params: unknown[] = [];

  if (typeof district === "string" && district.trim()) {
    params.push(district.trim());
    clauses.push(`LOWER(district) = LOWER($${params.length})`);
  }
  if (typeof q === "string" && q.trim()) {
    params.push(`%${q.trim()}%`);
    clauses.push(
      `(title ILIKE $${params.length} OR company ILIKE $${params.length} OR description ILIKE $${params.length})`,
    );
  }
  appendSampleVisibility(clauses, params, "posted_by", req.userId);

  const keyset = appendKeysetDesc("created_at", "id", cursorKey, params);
  const where = `WHERE ${clauses.join(" AND ")}${keyset}`;
  params.push(limit + 1);
  const rows = await query(
    `SELECT * FROM jobs ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length}`,
    params,
  );
  const page = pageResult(
    rows.rows.map((r) => mapJob(r)),
    limit,
    (j) => j.createdAt,
  );
  res.json({
    jobs: page.items,
    nextCursor: page.nextCursor,
    hasMore: page.hasMore,
  });
});

const createSchema = z.object({
  title: z.string().min(3),
  company: z.string().min(2),
  salary: z.string().optional(),
  description: z.string().min(10),
  mediaUrl: z.string().min(1).optional().or(z.literal("")),
  mediaUrls: z.array(z.string().min(1)).max(6).optional(),
});

function normalizeMediaUrls(data: {
  mediaUrl?: string;
  mediaUrls?: string[];
}): string[] {
  const fromList = (data.mediaUrls || []).map((u) => u.trim()).filter(Boolean);
  if (fromList.length) return fromList.slice(0, 6);
  const single = data.mediaUrl?.trim();
  return single ? [single] : [];
}

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!userRes.rowCount) return res.status(404).json({ error: "User not found" });
  const user = userRes.rows[0];
  const id = nanoid();
  const role = String(user.role || "citizen");
  const autoApprove = AUTO_APPROVE_ROLES.has(role);
  const status = autoApprove ? "approved" : "pending";
  const mediaUrls = normalizeMediaUrls(parsed.data);
  const mediaUrl = mediaUrls[0] || null;

  await query(
    `INSERT INTO jobs
      (id, title, company, salary, description, media_url, media_urls, status, state, district, mandal, village, posted_by, reviewed_by, reviewed_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      id,
      parsed.data.title,
      parsed.data.company,
      parsed.data.salary || null,
      parsed.data.description,
      mediaUrl,
      JSON.stringify(mediaUrls),
      status,
      user.state,
      user.district,
      user.mandal,
      user.village,
      user.id,
      autoApprove ? user.id : null,
      autoApprove ? new Date().toISOString() : null,
    ],
  );

  const row = await query(`SELECT * FROM jobs WHERE id = $1`, [id]);
  const job = mapJob(row.rows[0]);
  if (job.status === "pending") {
    emitJobPending({
      ...job,
      posterName: String(user.name || ""),
      posterPhone: String(user.phone || ""),
    });
  } else if (job.status === "approved") {
    void enqueueDistrictDigest({
      district: job.location.district,
      kind: "job",
      title: `${job.title} · ${job.company}`,
      href: "/app/jobs",
      refId: job.id,
    }).catch(() => undefined);
  }
  res.status(201).json({
    job,
    message: autoApprove
      ? "Job published"
      : "Job submitted — waiting for admin approval before it appears in Jobs and Feed",
  });
});

export default router;
