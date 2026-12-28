import { nanoid } from "nanoid";
import { query, withTransaction } from "../../shared/database/postgres.js";
import { scopeSql, type ScopedActor } from "../../shared/auth/adminScope.js";
import { sendPushToUser } from "../../shared/notifications/webPush.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";

/** Feed post types that count as a story for reporter pay. */
export const EARNING_POST_TYPES = new Set(["news", "incident", "civic", "general", "video"]);

export type PayoutSettings = {
  storyPaise: number;
  viewsBonusThreshold: number;
  viewsBonusPaise: number;
  minPayoutPaise: number;
  updatedAt: string | null;
};

export class PayoutConflict extends Error {}

const isoOrNull = (value: unknown) => (value == null ? null : toIsoTimestamp(value));

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function mapSettings(row: Record<string, unknown>): PayoutSettings {
  return {
    storyPaise: Number(row.story_paise),
    viewsBonusThreshold: Number(row.views_bonus_threshold),
    viewsBonusPaise: Number(row.views_bonus_paise),
    minPayoutPaise: Number(row.min_payout_paise),
    updatedAt: isoOrNull(row.updated_at),
  };
}

function mapEarning(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    reporterId: String(row.reporter_id),
    postId: row.post_id ? String(row.post_id) : null,
    kind: String(row.kind) as "story" | "views_bonus",
    amountPaise: Number(row.amount_paise),
    status: String(row.status) as "pending" | "approved" | "rejected" | "paid",
    district: String(row.district || ""),
    postTitle: String(row.current_title || row.post_title || ""),
    note: row.note ? String(row.note) : null,
    reviewedAt: isoOrNull(row.reviewed_at),
    payoutId: row.payout_id ? String(row.payout_id) : null,
    createdAt: toIsoTimestamp(row.created_at),
    viewCount: row.view_count == null ? null : Number(row.view_count),
    postHidden: row.hidden == null ? null : Boolean(row.hidden),
  };
}

function mapPayout(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    reporterId: String(row.reporter_id),
    reporterName: row.reporter_name ? String(row.reporter_name) : null,
    amountPaise: Number(row.amount_paise),
    upiVpa: row.upi_vpa ? String(row.upi_vpa) : null,
    reference: String(row.reference),
    note: row.note ? String(row.note) : null,
    paidAt: toIsoTimestamp(row.paid_at),
  };
}

async function notifyReporter(userId: string, title: string, body: string) {
  await query(
    `INSERT INTO notifications (id, user_id, title, body, href, kind) VALUES ($1,$2,$3,$4,$5,$6)`,
    [nanoid(), userId, title, body, "/app/profile#earnings", "earnings"],
  ).catch(() => undefined);
  void sendPushToUser(userId, { title, body, href: "/app/profile#earnings", tag: "earnings" }).catch(
    () => undefined,
  );
}

export async function getPayoutSettings(): Promise<PayoutSettings> {
  const res = await query(`SELECT * FROM payout_settings WHERE id = 1`);
  if (res.rowCount) return mapSettings(res.rows[0]);
  const created = await query(
    `INSERT INTO payout_settings (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET id = 1 RETURNING *`,
  );
  return mapSettings(created.rows[0]);
}

export async function updatePayoutSettings(
  actorId: string,
  patch: Partial<Omit<PayoutSettings, "updatedAt">>,
): Promise<PayoutSettings> {
  const current = await getPayoutSettings();
  const next = { ...current };
  for (const [key, value] of Object.entries(patch) as [keyof typeof patch, number | undefined][]) {
    if (value !== undefined) next[key] = value;
  }
  const res = await query(
    `UPDATE payout_settings
        SET story_paise = $1, views_bonus_threshold = $2, views_bonus_paise = $3,
            min_payout_paise = $4, updated_by = $5, updated_at = NOW()
      WHERE id = 1
      RETURNING *`,
    [next.storyPaise, next.viewsBonusThreshold, next.viewsBonusPaise, next.minPayoutPaise, actorId],
  );
  return mapSettings(res.rows[0]);
}

/** Queues a story for pay review when a reporter publishes. Safe to call more than once. */
export async function recordStoryEarning(input: {
  postId: string;
  reporterId: string;
  postType: string;
  district: string | null;
  title: string;
}) {
  if (!EARNING_POST_TYPES.has(input.postType)) return false;
  const settings = await getPayoutSettings();
  const res = await query(
    `INSERT INTO reporter_earnings (id, reporter_id, post_id, kind, amount_paise, district, post_title)
     VALUES ($1,$2,$3,'story',$4,$5,$6)
     ON CONFLICT DO NOTHING`,
    [nanoid(), input.reporterId, input.postId, settings.storyPaise, input.district, input.title.slice(0, 200)],
  );
  return Boolean(res.rowCount);
}

/** Adds the one-time views bonus to approved stories that crossed the threshold. */
export async function accrueViewBonuses(postId?: string): Promise<number> {
  const params: unknown[] = [];
  let onlyPost = "";
  if (postId) {
    params.push(postId);
    onlyPost = ` AND e.post_id = $${params.length}`;
  }
  const res = await query<{ reporter_id: string; amount_paise: number; post_title: string }>(
    `INSERT INTO reporter_earnings
       (id, reporter_id, post_id, kind, amount_paise, status, district, post_title, reviewed_at)
     SELECT 'vb_' || e.post_id, e.reporter_id, e.post_id, 'views_bonus', s.views_bonus_paise,
            'approved', e.district, p.title, NOW()
       FROM reporter_earnings e
       JOIN posts p ON p.id = e.post_id
       CROSS JOIN payout_settings s
      WHERE e.kind = 'story'
        AND e.status IN ('approved', 'paid')
        AND p.hidden = FALSE
        AND s.views_bonus_paise > 0
        AND p.view_count >= s.views_bonus_threshold${onlyPost}
     ON CONFLICT DO NOTHING
     RETURNING reporter_id, amount_paise, post_title`,
    params,
  );
  for (const row of res.rows) {
    void notifyReporter(
      row.reporter_id,
      "Views bonus earned",
      `Your story "${row.post_title}" earned a ${rupees(Number(row.amount_paise))} views bonus.`,
    );
  }
  return res.rowCount || 0;
}

export async function reviewQueue(actor: ScopedActor, limit: number) {
  const params: unknown[] = [];
  const scope = scopeSql(actor, "e.district", params);
  params.push(limit);
  const res = await query(
    `SELECT e.*, p.title AS current_title, p.body, p.type, p.view_count, p.hidden, p.media_url,
            u.name AS reporter_name, u.trust_score
       FROM reporter_earnings e
       JOIN users u ON u.id = e.reporter_id
       LEFT JOIN posts p ON p.id = e.post_id
      WHERE e.kind = 'story' AND e.status = 'pending'${scope}
      ORDER BY e.created_at ASC
      LIMIT $${params.length}`,
    params,
  );
  return res.rows.map((row) => ({
    ...mapEarning(row),
    reporterName: String(row.reporter_name || ""),
    trustScore: row.trust_score == null ? null : Number(row.trust_score),
    postType: row.type ? String(row.type) : null,
    postBody: row.body ? String(row.body).slice(0, 280) : "",
    postDeleted: !row.post_id,
  }));
}

export async function reviewStory(
  actor: ScopedActor & { id: string },
  earningId: string,
  decision: "approve" | "reject",
  note: string | null,
) {
  const params: unknown[] = [earningId];
  const scope = scopeSql(actor, "district", params);
  const res = await query(
    `UPDATE reporter_earnings
        SET status = $${params.length + 1}, note = $${params.length + 2},
            reviewed_by = $${params.length + 3}, reviewed_at = NOW()
      WHERE id = $1 AND kind = 'story' AND status = 'pending'${scope}
      RETURNING *`,
    [...params, decision === "approve" ? "approved" : "rejected", note, actor.id],
  );
  if (!res.rowCount) return null;
  const earning = mapEarning(res.rows[0]);
  if (decision === "approve") {
    void notifyReporter(
      earning.reporterId,
      "Story approved for pay",
      `"${earning.postTitle}" earned ${rupees(earning.amountPaise)}.`,
    );
    if (earning.postId) await accrueViewBonuses(earning.postId);
  } else {
    void notifyReporter(
      earning.reporterId,
      "Story not approved for pay",
      note ? `"${earning.postTitle}": ${note}` : `"${earning.postTitle}" was not approved for pay.`,
    );
  }
  return earning;
}

export async function reporterSummary(reporterId: string) {
  const [totals, recent, payouts, settings, user] = await Promise.all([
    query(
      `SELECT status, COALESCE(SUM(amount_paise), 0)::int AS paise, COUNT(*)::int AS n
         FROM reporter_earnings WHERE reporter_id = $1 GROUP BY status`,
      [reporterId],
    ),
    query(
      `SELECT e.*, p.title AS current_title, p.view_count, p.hidden
         FROM reporter_earnings e
         LEFT JOIN posts p ON p.id = e.post_id
        WHERE e.reporter_id = $1
        ORDER BY e.created_at DESC
        LIMIT 40`,
      [reporterId],
    ),
    query(
      `SELECT * FROM reporter_payouts WHERE reporter_id = $1 ORDER BY paid_at DESC LIMIT 12`,
      [reporterId],
    ),
    getPayoutSettings(),
    query(`SELECT upi_vpa FROM users WHERE id = $1`, [reporterId]),
  ]);
  const sum = (status: string) => {
    const row = totals.rows.find((r) => r.status === status);
    return { paise: Number(row?.paise || 0), count: Number(row?.n || 0) };
  };
  return {
    totals: {
      pending: sum("pending"),
      approved: sum("approved"),
      paid: sum("paid"),
      rejected: sum("rejected"),
    },
    earnings: recent.rows.map(mapEarning),
    payouts: payouts.rows.map(mapPayout),
    settings,
    hasUpi: Boolean(user.rows[0]?.upi_vpa),
  };
}

export async function payableReporters() {
  const res = await query(
    `SELECT u.id, u.name, u.district, u.upi_vpa, u.upi_name,
            SUM(e.amount_paise)::int AS paise, COUNT(*)::int AS n,
            MIN(e.created_at) AS oldest
       FROM reporter_earnings e
       JOIN users u ON u.id = e.reporter_id
      WHERE e.status = 'approved'
      GROUP BY u.id
      ORDER BY SUM(e.amount_paise) DESC`,
  );
  return res.rows.map((row) => ({
    reporterId: String(row.id),
    name: String(row.name || ""),
    district: String(row.district || ""),
    upiVpa: row.upi_vpa ? String(row.upi_vpa) : null,
    upiName: row.upi_name ? String(row.upi_name) : null,
    amountPaise: Number(row.paise),
    items: Number(row.n),
    oldest: isoOrNull(row.oldest),
  }));
}

/**
 * Records a manual UPI payout for everything currently approved. `expectedPaise` must
 * match what the super admin saw, so a story approved meanwhile isn't silently included.
 */
export async function markPaid(input: {
  actorId: string;
  reporterId: string;
  expectedPaise: number;
  reference: string;
  note: string | null;
}) {
  const payout = await withTransaction(async (client) => {
    const rows = await client.query<{ id: string; amount_paise: number }>(
      `SELECT id, amount_paise FROM reporter_earnings
        WHERE reporter_id = $1 AND status = 'approved'
        FOR UPDATE`,
      [input.reporterId],
    );
    const total = rows.rows.reduce((acc, r) => acc + Number(r.amount_paise), 0);
    if (total <= 0) throw new PayoutConflict("Nothing is waiting to be paid for this reporter.");
    if (total !== input.expectedPaise) {
      throw new PayoutConflict("The amount changed since you loaded this page. Refresh and try again.");
    }
    const upi = await client.query(`SELECT upi_vpa FROM users WHERE id = $1`, [input.reporterId]);
    const id = nanoid();
    const inserted = await client.query(
      `INSERT INTO reporter_payouts (id, reporter_id, amount_paise, upi_vpa, reference, note, paid_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [id, input.reporterId, total, upi.rows[0]?.upi_vpa || null, input.reference, input.note, input.actorId],
    );
    await client.query(
      `UPDATE reporter_earnings SET status = 'paid', payout_id = $2 WHERE id = ANY($1::text[])`,
      [rows.rows.map((r) => r.id), id],
    );
    return mapPayout(inserted.rows[0]);
  });
  void notifyReporter(
    input.reporterId,
    "Payment sent",
    `${rupees(payout.amountPaise)} was sent to your UPI ID. Reference: ${payout.reference}`,
  );
  return payout;
}

export async function recentPayouts(limit: number) {
  const res = await query(
    `SELECT p.*, u.name AS reporter_name
       FROM reporter_payouts p
       LEFT JOIN users u ON u.id = p.reporter_id
      ORDER BY p.paid_at DESC
      LIMIT $1`,
    [limit],
  );
  return res.rows.map(mapPayout);
}

let sweepTimer: NodeJS.Timeout | null = null;

export function startViewBonusSweep(intervalMs = 10 * 60 * 1000) {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    void accrueViewBonuses().catch(() => undefined);
  }, intervalMs);
  sweepTimer.unref();
}
