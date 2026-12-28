import { nanoid } from "nanoid";
import { query } from "../../shared/database/postgres.js";
import { sendPushToUser } from "../../shared/notifications/webPush.js";
import {
  ABUSE_MESSAGE,
  SPAM_HOLD_SCORE,
  assessSpam,
  findAbuse,
  type SpamSignal,
} from "./contentFilter.js";

/** Reporters and managers are vetted by a super admin, so only abuse checks apply to them. */
const TRUSTED_ROLES = new Set(["reporter", "admin", "super_admin"]);

export const POST_LIMIT = { count: 5, minutes: 10 };
export const COMMENT_LIMIT = { count: 8, minutes: 1 };

export type ScreenResult =
  | { ok: true; hold: SpamSignal[] | null }
  | { ok: false; status: 409 | 422 | 429; error: string; code: string };

function hoursSince(value: unknown): number | undefined {
  if (!value) return undefined;
  const ms = Date.now() - new Date(String(value)).getTime();
  return Number.isFinite(ms) ? ms / 3_600_000 : undefined;
}

function abusive(text: string): ScreenResult | null {
  return findAbuse(text).length ? { ok: false, status: 422, error: ABUSE_MESSAGE, code: "abusive" } : null;
}

/** Text-only check for places without a review queue (listings, edits, chat). */
export function screenText(...parts: (string | null | undefined)[]): ScreenResult {
  return abusive(parts.filter(Boolean).join("\n")) ?? { ok: true, hold: null };
}

type Author = { id?: unknown; role?: unknown; created_at?: unknown };

export async function screenPost(author: Author, title: string, body: string): Promise<ScreenResult> {
  const text = `${title}\n${body}`;
  const abuse = abusive(text);
  if (abuse) return abuse;
  if (TRUSTED_ROLES.has(String(author.role || ""))) return { ok: true, hold: null };

  const recent = await query<{ n: number; dup: number }>(
    `SELECT COUNT(*) FILTER (WHERE created_at > NOW() - make_interval(mins => $2))::int AS n,
            COUNT(*) FILTER (WHERE title = $3 AND body = $4)::int AS dup
     FROM posts
     WHERE author_id = $1 AND created_at > NOW() - INTERVAL '24 hours'`,
    [String(author.id), POST_LIMIT.minutes, title, body],
  );
  const row = recent.rows[0];
  if (Number(row?.dup || 0) > 0) {
    return { ok: false, status: 409, error: "You already posted this today.", code: "duplicate" };
  }
  if (Number(row?.n || 0) >= POST_LIMIT.count) {
    return {
      ok: false,
      status: 429,
      error: `You are posting very fast. Please wait a few minutes before posting again.`,
      code: "too_fast",
    };
  }

  const spam = assessSpam(text, { accountAgeHours: hoursSince(author.created_at) });
  return { ok: true, hold: spam.score >= SPAM_HOLD_SCORE ? spam.signals : null };
}

export async function screenComment(author: Author, postId: string, body: string): Promise<ScreenResult> {
  const abuse = abusive(body);
  if (abuse) return abuse;
  if (TRUSTED_ROLES.has(String(author.role || ""))) return { ok: true, hold: null };

  const recent = await query<{ n: number; dup: number }>(
    `SELECT COUNT(*) FILTER (WHERE created_at > NOW() - make_interval(mins => $2))::int AS n,
            COUNT(*) FILTER (WHERE post_id = $3 AND body = $4)::int AS dup
     FROM post_comments
     WHERE author_id = $1 AND created_at > NOW() - INTERVAL '10 minutes'`,
    [String(author.id), COMMENT_LIMIT.minutes, postId, body],
  );
  const row = recent.rows[0];
  if (Number(row?.dup || 0) > 0) {
    return { ok: false, status: 409, error: "You just posted this comment.", code: "duplicate" };
  }
  if (Number(row?.n || 0) >= COMMENT_LIMIT.count) {
    return {
      ok: false,
      status: 429,
      error: "You are commenting very fast. Please wait a minute.",
      code: "too_fast",
    };
  }
  const spam = assessSpam(body, { accountAgeHours: hoursSince(author.created_at) });
  if (spam.score >= SPAM_HOLD_SCORE) {
    return {
      ok: false,
      status: 422,
      error: "This comment looks like spam. Remove links or promotions and try again.",
      code: "spam",
    };
  }
  return { ok: true, hold: null };
}

export function autoFlagLabel(signals: SpamSignal[]) {
  return `spam:${signals.join(",")}`;
}

async function notify(userId: string, title: string, body: string, href: string) {
  await query(
    `INSERT INTO notifications (id, user_id, title, body, href, kind) VALUES ($1,$2,$3,$4,$5,'moderation')`,
    [nanoid(), userId, title, body, href],
  ).catch(() => undefined);
  void sendPushToUser(userId, { title, body, href, tag: "moderation" }).catch(() => undefined);
}

/** Tells the author the post is waiting, and the district's admins plus super admins to look. */
export async function notifyHeldPost(post: { id: string; title: string; authorId: string; district: string }) {
  await notify(
    post.authorId,
    "Post waiting for review",
    `“${post.title}” will appear once our team checks it. This usually happens when a post has links or promotions.`,
    "/app/profile",
  );
  const managers = await query<{ id: string }>(
    `SELECT id FROM users
     WHERE role = 'super_admin' OR (role = 'admin' AND LOWER(district) = LOWER($1))`,
    [post.district],
  );
  await Promise.all(
    managers.rows.map((row) =>
      notify(row.id, "Post held as possible spam", `“${post.title}” in ${post.district}`, "/app/admin#reports"),
    ),
  );
}
