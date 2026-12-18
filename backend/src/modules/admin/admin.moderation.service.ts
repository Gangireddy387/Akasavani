import { invalidateFeedCache } from "../../shared/cache/feedCache.js";
import { query } from "../../shared/database/postgres.js";
import { mapJob, mapLiveSession } from "../../shared/database/mappers.js";
import { enqueueDistrictDigest } from "../../shared/notifications/districtDigest.js";
import {
  emitJobReviewed,
  emitLiveReviewed,
  emitPostDeleted,
} from "../../shared/realtime/socket.js";

const MANAGER_ROLES = new Set(["super_admin", "admin"]);

export function isManagerRole(role: string | undefined | null): boolean {
  return Boolean(role && MANAGER_ROLES.has(role));
}

export async function hidePost(postId: string, hidden: boolean) {
  const result = await query(
    `UPDATE posts SET hidden = $2 WHERE id = $1 RETURNING id, hidden, title, district`,
    [postId, hidden],
  );
  if (!result.rowCount) return null;
  await invalidateFeedCache(String(result.rows[0].district || ""));
  return {
    postId: String(result.rows[0].id),
    hidden: Boolean(result.rows[0].hidden),
    title: String(result.rows[0].title),
    district: String(result.rows[0].district || ""),
  };
}

export async function deletePost(postId: string) {
  const prior = await query(`SELECT id, title, district FROM posts WHERE id = $1`, [postId]);
  if (!prior.rowCount) return null;
  const result = await query(`DELETE FROM posts WHERE id = $1 RETURNING id, district`, [
    postId,
  ]);
  if (!result.rowCount) return null;
  await invalidateFeedCache(String(result.rows[0].district || ""));
  emitPostDeleted({ postId });
  return {
    postId,
    title: prior.rows[0].title ? String(prior.rows[0].title) : "",
    district: prior.rows[0].district ? String(prior.rows[0].district) : "",
  };
}

export async function setJobStatus(
  jobId: string,
  status: "approved" | "rejected" | "pending",
  reviewerId: string,
) {
  const prior = await query(`SELECT status FROM jobs WHERE id = $1`, [jobId]);
  if (!prior.rowCount) return null;
  const result = await query(
    `UPDATE jobs
     SET status = $2, reviewed_by = $3, reviewed_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [jobId, status, reviewerId],
  );
  if (!result.rowCount) return null;
  const job = mapJob(result.rows[0]);
  emitJobReviewed(job);
  if (status === "approved") {
    void enqueueDistrictDigest({
      district: job.location.district,
      kind: "job",
      title: `${job.title} · ${job.company}`,
      href: "/app/jobs",
      refId: job.id,
    }).catch(() => undefined);
  }
  return {
    job,
    beforeStatus: String(prior.rows[0].status),
  };
}

export async function setLiveSessionStatus(
  sessionId: string,
  status: "approved" | "rejected" | "pending",
  reviewerId: string,
  reviewNote?: string,
) {
  const existing = await query(`SELECT * FROM live_sessions WHERE id = $1`, [sessionId]);
  if (!existing.rowCount) return null;

  const current = mapLiveSession(existing.rows[0]);
  if (current.status === "live" || current.status === "ended") {
    return { error: `Cannot change a session that is already ${current.status}` as const };
  }

  if (status === "approved") {
    const lead = +new Date(current.scheduledAt) - Date.now();
    if (lead < 0) {
      return {
        error:
          "Scheduled time has already passed. Ask the host to reschedule." as const,
      };
    }
  }

  const result = await query(
    `UPDATE live_sessions
     SET status = $2, reviewed_by = $3, reviewed_at = NOW(), review_note = $4
     WHERE id = $1
     RETURNING *`,
    [sessionId, status, reviewerId, reviewNote || null],
  );

  const liveRow = await query(
    `SELECT s.*, u.name AS host_name, u.phone AS host_phone
     FROM live_sessions s
     LEFT JOIN users u ON u.id = s.host_id
     WHERE s.id = $1`,
    [sessionId],
  );
  const session = mapLiveSession({ ...result.rows[0], ...liveRow.rows[0] });
  emitLiveReviewed(session);
  return {
    session,
    beforeStatus: current.status,
  };
}
