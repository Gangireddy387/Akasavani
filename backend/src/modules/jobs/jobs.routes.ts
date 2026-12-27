import { Router } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { inAdminScope } from "../../shared/auth/adminScope.js";
import { mapJob } from "../../shared/database/mappers.js";
import {
  optionalAuth,
  requireAuth,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import {
  appendKeysetDesc,
  decodeKeysetCursor,
  pageResult,
  parseLimit,
} from "../../shared/http/keysetCursor.js";
import { enqueueDistrictDigest } from "../../shared/notifications/districtDigest.js";
import { emitJobPending } from "../../shared/realtime/socket.js";
import { syncServiceFeedItem } from "../feed/serviceFeedItems.js";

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
    clauses.push(`LOWER(jobs.district) = LOWER($${params.length})`);
  }
  if (typeof q === "string" && q.trim()) {
    params.push(`%${q.trim()}%`);
    clauses.push(
      `(jobs.title ILIKE $${params.length} OR jobs.company ILIKE $${params.length} OR jobs.description ILIKE $${params.length})`,
    );
  }

  const keyset = appendKeysetDesc("jobs.created_at", "jobs.id", cursorKey, params);
  const where = `WHERE ${clauses.join(" AND ")}${keyset}`;
  params.push(req.userId || "");
  const appliedParam = params.length;
  params.push(limit + 1);
  const rows = await query(
    `SELECT jobs.*, u.name AS poster_name,
            EXISTS (
              SELECT 1 FROM job_applications a
              WHERE a.job_id = jobs.id AND a.user_id = $${appliedParam}
            ) AS applied_by_me,
            (SELECT COUNT(*)::int FROM job_applications a WHERE a.job_id = jobs.id) AS application_count
     FROM jobs
     LEFT JOIN users u ON u.id = jobs.posted_by
     ${where} ORDER BY jobs.created_at DESC, jobs.id DESC LIMIT $${params.length}`,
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
  const fromList = (data.mediaUrls || [])
    .map((u) => canonicalizeUploadRef(u.trim()))
    .filter(Boolean);
  if (fromList.length) return fromList.slice(0, 6);
  const single = data.mediaUrl?.trim();
  return single ? [canonicalizeUploadRef(single)] : [];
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
    await syncServiceFeedItem("job", id, { created: true });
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

router.get("/mine", requireAuth, async (req: AuthRequest, res) => {
  const rows = await query(
    `SELECT jobs.*, u.name AS poster_name,
            (SELECT COUNT(*)::int FROM job_applications a WHERE a.job_id = jobs.id) AS application_count
     FROM jobs
     LEFT JOIN users u ON u.id = jobs.posted_by
     WHERE jobs.posted_by = $1
     ORDER BY jobs.created_at DESC, jobs.id DESC
     LIMIT 50`,
    [req.userId],
  );
  res.json({ jobs: rows.rows.map((r) => mapJob(r)) });
});

router.post("/:id/apply", requireAuth, async (req: AuthRequest, res) => {
  const jobId = String(req.params.id);
  const note = String(req.body?.note || "").trim().slice(0, 500);
  const jobRes = await query(
    `SELECT id, posted_by, status, title, company FROM jobs WHERE id = $1`,
    [jobId],
  );
  if (!jobRes.rowCount) return res.status(404).json({ error: "Job not found" });
  const job = jobRes.rows[0];
  if (String(job.status) !== "approved") {
    return res.status(400).json({ error: "This job is not open yet" });
  }
  if (String(job.posted_by) === req.userId) {
    return res.status(400).json({ error: "You cannot apply to your own job" });
  }

  const id = nanoid();
  try {
    await query(
      `INSERT INTO job_applications (id, job_id, user_id, note)
       VALUES ($1,$2,$3,$4)`,
      [id, jobId, req.userId, note],
    );
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23505") {
      return res.status(409).json({ error: "You already applied to this job" });
    }
    throw err;
  }

  const applicant = await query(`SELECT name FROM users WHERE id = $1`, [req.userId]);
  const applicantName = applicant.rowCount ? String(applicant.rows[0].name) : "Someone";
  const notifId = nanoid();
  await query(
    `INSERT INTO notifications (id, user_id, title, body, href, kind)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      notifId,
      String(job.posted_by),
      "New job application",
      `${applicantName} applied for ${job.title} · ${job.company}`,
      "/app/jobs",
      "job",
    ],
  ).catch(() => undefined);
  void import("../../shared/notifications/webPush.js").then(({ sendPushToUser }) =>
    sendPushToUser(String(job.posted_by), {
      title: "New job application",
      body: `${applicantName} applied for ${job.title} · ${job.company}`,
      href: "/app/jobs",
      tag: "job",
    }),
  );

  res.status(201).json({ ok: true, message: "Application sent to the poster" });
});

router.get("/:id/applications", requireAuth, async (req: AuthRequest, res) => {
  const jobId = String(req.params.id);
  const jobRes = await query(`SELECT posted_by, district FROM jobs WHERE id = $1`, [jobId]);
  if (!jobRes.rowCount) return res.status(404).json({ error: "Job not found" });

  const actor = await query(`SELECT role, district FROM users WHERE id = $1`, [req.userId]);
  const role = String(actor.rows[0]?.role || "citizen");
  const isOwner = String(jobRes.rows[0].posted_by) === req.userId;
  const isAdmin =
    (role === "admin" || role === "super_admin") &&
    inAdminScope({ role, district: actor.rows[0]?.district }, jobRes.rows[0].district);
  if (!isOwner && !isAdmin) {
    return res.status(403).json({ error: "Only the poster can see applications" });
  }

  const rows = await query(
    `SELECT a.id, a.user_id, a.note, a.created_at, u.name
     FROM job_applications a
     JOIN users u ON u.id = a.user_id
     WHERE a.job_id = $1
     ORDER BY a.created_at DESC
     LIMIT 100`,
    [jobId],
  );
  res.json({
    applications: rows.rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      name: String(r.name || ""),
      note: String(r.note || ""),
      createdAt: new Date(String(r.created_at)).toISOString(),
    })),
  });
});

export default router;
