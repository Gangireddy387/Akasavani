import { query } from "../database/postgres.js";

/** Score at/above this earns the Trusted badge (unless admin locked). */
export const TRUST_VERIFIED_THRESHOLD = 70;
/** Reporters/politicians with this score get verified_local on new posts. */
export const TRUST_LOCAL_POST_THRESHOLD = 50;

export type TrustBreakdown = {
  score: number;
  verified: boolean;
  verifiedLocked: boolean;
  badge: "verified" | "trusted" | "rising" | "new";
  parts: {
    role: number;
    posts: number;
    likes: number;
    tenure: number;
    reports: number;
  };
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function roleBase(role: string) {
  switch (role) {
    case "super_admin":
    case "admin":
      return 100;
    case "reporter":
      return 40;
    case "politician":
      return 35;
    default:
      return 10;
  }
}

export function trustBadgeFromScore(
  score: number,
  verified: boolean,
  verifiedLocked = false,
): TrustBreakdown["badge"] {
  if (verified && verifiedLocked) return "verified";
  if (verified || score >= TRUST_VERIFIED_THRESHOLD) return "trusted";
  if (score >= 40) return "rising";
  return "new";
}

/** Whether a new post should carry the verified-local chip. */
export function shouldMarkVerifiedLocal(user: {
  verified?: boolean;
  role?: string;
  trust_score?: number | null;
  trustScore?: number | null;
}) {
  const role = String(user.role || "citizen");
  if (role === "admin" || role === "super_admin") return true;
  if (user.verified) return true;
  const score = Number(user.trust_score ?? user.trustScore ?? 0);
  if (score >= TRUST_VERIFIED_THRESHOLD) return true;
  if (
    (role === "reporter" || role === "politician") &&
    score >= TRUST_LOCAL_POST_THRESHOLD
  ) {
    return true;
  }
  return false;
}

/**
 * Recompute trust_score from activity and sync verified badge.
 * Admin `verified_locked` keeps the verified flag fixed.
 */
export async function recalculateTrustScore(
  userId: string,
): Promise<TrustBreakdown | null> {
  const userRes = await query(
    `SELECT id, role, verified, verified_locked, role_status, created_at
     FROM users WHERE id = $1`,
    [userId],
  );
  if (!userRes.rowCount) return null;
  const user = userRes.rows[0];
  const role = String(user.role || "citizen");

  if (role === "admin" || role === "super_admin") {
    await query(
      `UPDATE users SET trust_score = 100, verified = true WHERE id = $1`,
      [userId],
    );
    return {
      score: 100,
      verified: true,
      verifiedLocked: Boolean(user.verified_locked),
      badge: "verified",
      parts: { role: 100, posts: 0, likes: 0, tenure: 0, reports: 0 },
    };
  }

  const stats = await query<{
    post_count: number;
    like_total: number;
    report_total: number;
  }>(
    `SELECT
       (SELECT COUNT(*)::int FROM posts WHERE author_id = $1 AND COALESCE(hidden, false) = false) AS post_count,
       (SELECT COALESCE(SUM(like_count), 0)::int FROM posts WHERE author_id = $1) AS like_total,
       (SELECT COALESCE(SUM(report_count), 0)::int FROM posts WHERE author_id = $1) AS report_total`,
    [userId],
  );

  const postCount = Number(stats.rows[0]?.post_count || 0);
  const likeTotal = Number(stats.rows[0]?.like_total || 0);
  const reportTotal = Number(stats.rows[0]?.report_total || 0);
  const createdAt = new Date(String(user.created_at)).getTime();
  const days = Number.isFinite(createdAt)
    ? Math.max(0, (Date.now() - createdAt) / (1000 * 60 * 60 * 24))
    : 0;

  const parts = {
    role: roleBase(role),
    posts: Math.min(30, postCount * 3),
    likes: Math.min(20, likeTotal),
    tenure: Math.min(10, Math.floor(days / 7)),
    reports: Math.min(40, reportTotal * 8),
  };

  let score = parts.role + parts.posts + parts.likes + parts.tenure - parts.reports;
  if (String(user.role_status) === "approved" && (role === "reporter" || role === "politician")) {
    score += 15;
  }
  score = clamp(score, 0, 100);

  const locked = Boolean(user.verified_locked);
  let verified = Boolean(user.verified);
  if (!locked) {
    verified = score >= TRUST_VERIFIED_THRESHOLD;
  }

  await query(
    `UPDATE users SET trust_score = $2, verified = $3 WHERE id = $1`,
    [userId, score, verified],
  );

  return {
    score,
    verified,
    verifiedLocked: locked,
    badge: trustBadgeFromScore(score, verified, locked),
    parts,
  };
}

/** Best-effort recompute for a post's author (like/report/write paths). */
export async function recalculateAuthorTrust(postId: string) {
  const res = await query<{ author_id: string }>(
    `SELECT author_id FROM posts WHERE id = $1`,
    [postId],
  );
  if (!res.rowCount) return;
  await recalculateTrustScore(String(res.rows[0].author_id));
}
