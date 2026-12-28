import { Router, type Response } from "express";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { analyticsIngestRateLimit, publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { canonicalizeUploadRef } from "../../shared/security/uploadPath.js";
import { writeAuditEvent } from "../../shared/audit/writeAuditEvent.js";
import sharp from "sharp";
import { sniffUpload } from "../../shared/security/fileMagic.js";
import { pushToObjectStorage } from "../../shared/media/objectStorage.js";
import { uploadFilePath } from "../../shared/media/paths.js";
import {
  AD_PLANS,
  activeAdsFor,
  adsOpen,
  getAdSettings,
  mapAdSettings,
  mapOwnAd,
  normalizeCta,
  notifySuperAdmins,
  notifyUser,
} from "./ads.service.js";

const router = Router();

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

async function requireSuperAdmin(req: AuthRequest, res: Response) {
  const actor = await query(`SELECT id, role FROM users WHERE id = $1`, [req.userId]);
  if (actor.rows[0]?.role !== "super_admin") {
    res.status(403).json({ error: "Super admin access required" });
    return null;
  }
  return { id: String(actor.rows[0].id) };
}

/** Ads running in a district right now. Public, like the rest of the local feed. */
router.get("/", publicReadRateLimit, requireDistrictQuery, async (req, res) => {
  const district = String(req.query.district || "").trim().slice(0, 80);
  const ads = await activeAdsFor(district);
  res.set("Cache-Control", "public, max-age=120");
  return res.json({ ads });
});

const counterColumn = { impression: "impressions", click: "clicks" } as const;

router.post("/:id/:event(impression|click)", analyticsIngestRateLimit, async (req, res) => {
  const column = counterColumn[req.params.event as keyof typeof counterColumn];
  await query(
    `UPDATE local_ads SET ${column} = ${column} + 1
      WHERE id = $1 AND status = 'active' AND ends_at > NOW()`,
    [String(req.params.id)],
  );
  return res.status(204).end();
});

/** Price and where to pay, for the advertise form. */
router.get("/plans", requireAuth, async (_req, res) => {
  const settings = await getAdSettings();
  return res.json({
    plans: AD_PLANS.map((days) => ({ days, amountPaise: days * settings.pricePerDayPaise })),
    pricePerDayPaise: settings.pricePerDayPaise,
    upiVpa: settings.upiVpa,
    upiName: settings.upiName,
    upiQrUrl: settings.upiQrUrl,
  });
});

router.get("/mine", requireAuth, async (req: AuthRequest, res) => {
  const res2 = await query(
    `SELECT * FROM local_ads WHERE advertiser_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [req.userId],
  );
  return res.json({ ads: res2.rows.map(mapOwnAd) });
});

const imageRef = z.preprocess(
  (value) => (typeof value === "string" ? canonicalizeUploadRef(value) : value),
  z.string().regex(/^\/uploads\/[A-Za-z0-9._-]+$/),
);

const createSchema = z.object({
  businessName: z.string().trim().min(2).max(60),
  headline: z.string().trim().min(4).max(70),
  body: z.string().trim().max(180).default(""),
  imageUrl: imageRef.optional(),
  ctaKind: z.enum(["call", "whatsapp", "link", "none"]).default("none"),
  ctaValue: z.string().trim().max(300).optional(),
  days: z.union([z.literal(7), z.literal(15), z.literal(30)]),
});

router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const data = parsed.data;
  const ctaValue = normalizeCta(data.ctaKind, data.ctaValue);
  if (data.ctaKind !== "none" && !ctaValue) {
    return res.status(400).json({
      error: data.ctaKind === "link" ? "Enter a full https:// link" : "Enter a 10-digit mobile number",
    });
  }
  const user = await query(`SELECT state, district FROM users WHERE id = $1`, [req.userId]);
  const district = String(user.rows[0]?.district || "").trim();
  if (!district) return res.status(400).json({ error: "Set your district in Profile before advertising" });

  const settings = await getAdSettings();
  if (!adsOpen(settings)) {
    return res.status(503).json({ error: "Advertising is not open yet. Please try again later." });
  }
  const id = nanoid();
  const created = await query(
    `INSERT INTO local_ads
       (id, advertiser_id, business_name, headline, body, image_url, cta_kind, cta_value,
        state, district, days, amount_paise)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING *`,
    [
      id,
      req.userId,
      data.businessName,
      data.headline,
      data.body,
      data.imageUrl || null,
      data.ctaKind,
      ctaValue,
      user.rows[0]?.state || null,
      district,
      data.days,
      data.days * settings.pricePerDayPaise,
    ],
  );
  return res.status(201).json({
    ad: mapOwnAd(created.rows[0]),
    payment: {
      upiVpa: settings.upiVpa,
      upiName: settings.upiName,
      upiQrUrl: settings.upiQrUrl,
      note: `AKS-AD-${id}`,
    },
  });
});

const paymentSchema = z.object({ reference: z.string().trim().min(6).max(64) });

router.post("/:id/payment", requireAuth, async (req: AuthRequest, res) => {
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter the UPI reference (UTR) from your payment app" });
  const updated = await query(
    `UPDATE local_ads
        SET payment_ref = $3, status = 'pending_review', review_note = NULL, updated_at = NOW()
      WHERE id = $1 AND advertiser_id = $2 AND status IN ('awaiting_payment', 'rejected')
      RETURNING *`,
    [String(req.params.id), req.userId, parsed.data.reference],
  );
  if (!updated.rowCount) return res.status(404).json({ error: "Ad not found or already submitted" });
  const ad = mapOwnAd(updated.rows[0]);
  void notifySuperAdmins(
    "Ad waiting for approval",
    `${ad.businessName} paid ${rupees(ad.amountPaise)} (ref ${ad.paymentRef}) for ${ad.days} days in ${ad.district}.`,
  );
  return res.json({ ad });
});

router.post("/:id/cancel", requireAuth, async (req: AuthRequest, res) => {
  const updated = await query(
    `UPDATE local_ads SET status = 'cancelled', updated_at = NOW()
      WHERE id = $1 AND advertiser_id = $2 AND status IN ('awaiting_payment', 'pending_review', 'rejected')
      RETURNING *`,
    [String(req.params.id), req.userId],
  );
  if (!updated.rowCount) return res.status(404).json({ error: "This ad can no longer be cancelled" });
  return res.json({ ad: mapOwnAd(updated.rows[0]) });
});

const ADMIN_FILTERS = {
  review: `a.status = 'pending_review'`,
  running: `a.status = 'active' AND a.ends_at > NOW()`,
  ended: `(a.status = 'active' AND a.ends_at <= NOW()) OR a.status IN ('rejected', 'cancelled')`,
} as const;

router.get("/admin/list", requireAuth, async (req: AuthRequest, res) => {
  if (!(await requireSuperAdmin(req, res))) return;
  const key = String(req.query.filter || "review") as keyof typeof ADMIN_FILTERS;
  const where = ADMIN_FILTERS[key] || ADMIN_FILTERS.review;
  const [list, settings] = await Promise.all([
    query(
      `SELECT a.*, u.name AS advertiser_name
         FROM local_ads a
         JOIN users u ON u.id = a.advertiser_id
        WHERE ${where}
        ORDER BY a.updated_at DESC
        LIMIT 100`,
    ),
    getAdSettings(),
  ]);
  return res.json({ ads: list.rows.map(mapOwnAd), settings });
});

const reviewSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(300).optional(),
});

router.post("/admin/:id/review", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const approve = parsed.data.decision === "approve";
  const updated = await query(
    approve
      ? `UPDATE local_ads
            SET status = 'active', starts_at = NOW(), ends_at = NOW() + make_interval(days => days),
                reviewed_by = $2, reviewed_at = NOW(), review_note = $3, updated_at = NOW()
          WHERE id = $1 AND status = 'pending_review'
          RETURNING *`
      : `UPDATE local_ads
            SET status = 'rejected', reviewed_by = $2, reviewed_at = NOW(), review_note = $3, updated_at = NOW()
          WHERE id = $1 AND status = 'pending_review'
          RETURNING *`,
    [String(req.params.id), actor.id, parsed.data.note || null],
  );
  if (!updated.rowCount) return res.status(404).json({ error: "Ad not found or already reviewed" });
  const ad = mapOwnAd(updated.rows[0]);
  await writeAuditEvent({
    actorId: actor.id,
    action: `ad.${parsed.data.decision}`,
    entityType: "local_ad",
    entityId: ad.id,
    after: { status: ad.status, paymentRef: ad.paymentRef, amountPaise: ad.amountPaise, note: ad.reviewNote },
    req,
  });
  void notifyUser(
    ad.advertiserId,
    approve ? "Your ad is live" : "Your ad was not approved",
    approve
      ? `${ad.headline} is now showing in ${ad.district} for ${ad.days} days.`
      : ad.reviewNote || "Open Advertise to see the details.",
    "/app/ads",
  );
  return res.json({ ad });
});

router.post("/admin/:id/stop", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const updated = await query(
    `UPDATE local_ads SET ends_at = NOW(), review_note = COALESCE($2, review_note), updated_at = NOW()
      WHERE id = $1 AND status = 'active' AND ends_at > NOW()
      RETURNING *`,
    [String(req.params.id), typeof req.body?.note === "string" ? req.body.note.slice(0, 300) : null],
  );
  if (!updated.rowCount) return res.status(404).json({ error: "Ad is not running" });
  await writeAuditEvent({ actorId: actor.id, action: "ad.stop", entityType: "local_ad", entityId: String(req.params.id), req });
  return res.json({ ad: mapOwnAd(updated.rows[0]) });
});

const settingsSchema = z
  .object({
    pricePerDayRupees: z.number().min(0).max(100_000).optional(),
    upiVpa: z
      .string()
      .trim()
      .regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, "Enter a valid UPI ID like name@bank")
      .or(z.literal(""))
      .optional(),
    upiName: z.string().trim().min(2).max(60).optional(),
  })
  .strict();

router.put("/admin/settings", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const before = await getAdSettings();
  const updated = await query(
    `UPDATE ad_settings
        SET price_per_day_paise = $1, upi_vpa = $2, upi_name = $3, updated_by = $4, updated_at = NOW()
      WHERE id = 1
      RETURNING *`,
    [
      parsed.data.pricePerDayRupees != null
        ? Math.round(parsed.data.pricePerDayRupees * 100)
        : before.pricePerDayPaise,
      parsed.data.upiVpa ?? before.upiVpa,
      parsed.data.upiName ?? before.upiName,
      actor.id,
    ],
  );
  const settings = mapAdSettings(updated.rows[0]);
  await writeAuditEvent({
    actorId: actor.id,
    action: "ad.settings.update",
    entityType: "ad_settings",
    entityId: "1",
    before,
    after: settings,
    req,
  });
  return res.json({ settings });
});

const qrSchema = z.object({ dataUrl: z.string().min(32).max(7_000_000) }).strict();

/** Stored as a lossless PNG so any UPI app can scan it, including "scan from gallery". */
router.post("/admin/settings/qr", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const parsed = qrSchema.safeParse(req.body);
  const match = parsed.success
    ? /^data:image\/(?:png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(parsed.data.dataUrl)
    : null;
  if (!match) return res.status(400).json({ error: "Upload the QR as a PNG, JPEG or WebP image" });
  const buffer = Buffer.from(match[1].replace(/\s+/g, ""), "base64");
  const sniffed = sniffUpload(buffer);
  if (!sniffed || sniffed.kind !== "image") {
    return res.status(400).json({ error: "That file is not an image" });
  }

  const file = `upi-qr-${nanoid(12)}.png`;
  try {
    await sharp(buffer, { failOn: "error", limitInputPixels: 40_000_000 })
      .rotate()
      .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toFile(uploadFilePath(file));
  } catch {
    return res.status(400).json({ error: "Could not read that image" });
  }
  await pushToObjectStorage([file]);

  const before = await getAdSettings();
  const updated = await query(
    `UPDATE ad_settings SET upi_qr_url = $1, updated_by = $2, updated_at = NOW() WHERE id = 1 RETURNING *`,
    [`/uploads/${file}`, actor.id],
  );
  const settings = mapAdSettings(updated.rows[0]);
  await writeAuditEvent({
    actorId: actor.id,
    action: "ad.settings.qr",
    entityType: "ad_settings",
    entityId: "1",
    before: { upiQrUrl: before.upiQrUrl },
    after: { upiQrUrl: settings.upiQrUrl },
    req,
  });
  return res.status(201).json({ settings });
});

router.delete("/admin/settings/qr", requireAuth, async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const before = await getAdSettings();
  const updated = await query(
    `UPDATE ad_settings SET upi_qr_url = '', updated_by = $1, updated_at = NOW() WHERE id = 1 RETURNING *`,
    [actor.id],
  );
  await writeAuditEvent({
    actorId: actor.id,
    action: "ad.settings.qr_remove",
    entityType: "ad_settings",
    entityId: "1",
    before: { upiQrUrl: before.upiQrUrl },
    req,
  });
  return res.json({ settings: mapAdSettings(updated.rows[0]) });
});

export default router;
