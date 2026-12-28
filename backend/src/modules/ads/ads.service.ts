import { nanoid } from "nanoid";
import { query } from "../../shared/database/postgres.js";
import { sendPushToUser } from "../../shared/notifications/webPush.js";
import { toIsoTimestamp } from "../../shared/time/isoTimestamp.js";

export const AD_PLANS = [7, 15, 30] as const;
export type CtaKind = "call" | "whatsapp" | "link" | "none";
export type AdStatus = "awaiting_payment" | "pending_review" | "active" | "rejected" | "cancelled";

const isoOrNull = (value: unknown) => (value == null ? null : toIsoTimestamp(value));

export type AdSettings = {
  pricePerDayPaise: number;
  upiVpa: string;
  upiName: string;
  upiQrUrl: string;
};

export function mapAdSettings(row: Record<string, unknown>): AdSettings {
  return {
    pricePerDayPaise: Number(row.price_per_day_paise),
    upiVpa: String(row.upi_vpa || ""),
    upiName: String(row.upi_name || "Akasavani"),
    upiQrUrl: String(row.upi_qr_url || ""),
  };
}

/** Businesses can pay once the super admin has given either a UPI ID or a QR to scan. */
export function adsOpen(settings: AdSettings) {
  return Boolean(settings.upiVpa || settings.upiQrUrl);
}

/** What anyone in the district sees. No payment or review details. */
export function mapPublicAd(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    businessName: String(row.business_name),
    headline: String(row.headline),
    body: String(row.body || ""),
    imageUrl: row.image_url ? String(row.image_url) : null,
    ctaKind: String(row.cta_kind) as CtaKind,
    ctaValue: row.cta_value ? String(row.cta_value) : null,
    district: String(row.district),
  };
}

export function mapOwnAd(row: Record<string, unknown>) {
  const endsAt = isoOrNull(row.ends_at);
  const status = String(row.status) as AdStatus;
  return {
    ...mapPublicAd(row),
    advertiserId: String(row.advertiser_id),
    advertiserName: row.advertiser_name ? String(row.advertiser_name) : null,
    state: String(row.state || ""),
    days: Number(row.days),
    amountPaise: Number(row.amount_paise),
    paymentRef: row.payment_ref ? String(row.payment_ref) : null,
    status,
    running: status === "active" && Boolean(endsAt && Date.parse(endsAt) > Date.now()),
    reviewNote: row.review_note ? String(row.review_note) : null,
    startsAt: isoOrNull(row.starts_at),
    endsAt,
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    createdAt: toIsoTimestamp(row.created_at),
  };
}

export async function getAdSettings(): Promise<AdSettings> {
  const res = await query(`SELECT * FROM ad_settings WHERE id = 1`);
  if (res.rowCount) return mapAdSettings(res.rows[0]);
  const created = await query(
    `INSERT INTO ad_settings (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET id = 1 RETURNING *`,
  );
  return mapAdSettings(created.rows[0]);
}

export async function activeAdsFor(district: string, limit = 5) {
  const res = await query(
    `SELECT * FROM local_ads
      WHERE status = 'active'
        AND lower(btrim(district)) = lower(btrim($1))
        AND starts_at <= NOW() AND ends_at > NOW()
      ORDER BY random()
      LIMIT $2`,
    [district, limit],
  );
  return res.rows.map(mapPublicAd);
}

export async function notifyUser(userId: string, title: string, body: string, href: string) {
  await query(
    `INSERT INTO notifications (id, user_id, title, body, href, kind) VALUES ($1,$2,$3,$4,$5,'ads')`,
    [nanoid(), userId, title, body, href],
  ).catch(() => undefined);
  void sendPushToUser(userId, { title, body, href, tag: "ads" }).catch(() => undefined);
}

export async function notifySuperAdmins(title: string, body: string) {
  const admins = await query<{ id: string }>(`SELECT id FROM users WHERE role = 'super_admin'`);
  await Promise.all(admins.rows.map((row) => notifyUser(row.id, title, body, "/app/admin#ads")));
}

/** Accepts Indian mobile numbers with or without +91, and https links. */
export function normalizeCta(kind: CtaKind, value: string | undefined): string | null {
  const raw = (value || "").trim();
  if (kind === "none") return null;
  if (kind === "link") {
    try {
      const url = new URL(raw);
      return url.protocol === "https:" ? url.toString() : null;
    } catch {
      return null;
    }
  }
  const digits = raw.replace(/[^\d]/g, "").replace(/^0+/, "");
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(local) ? `+91${local}` : null;
}
