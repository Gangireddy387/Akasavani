import { Router, type Response } from "express";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import { parseLimit } from "../../shared/http/keysetCursor.js";
import { writeAuditEvent } from "../../shared/audit/writeAuditEvent.js";
import { isManagerRole } from "../admin/admin.moderation.service.js";
import {
  accrueViewBonuses,
  getPayoutSettings,
  markPaid,
  payableReporters,
  PayoutConflict,
  recentPayouts,
  reporterSummary,
  reviewQueue,
  reviewStory,
  updatePayoutSettings,
} from "./earnings.service.js";

const router = Router();
router.use(requireAuth);

type Actor = { id: string; role: string; district: string };

async function loadActor(req: AuthRequest): Promise<Actor | null> {
  if (!req.userId) return null;
  const res = await query(`SELECT id, role, district FROM users WHERE id = $1`, [req.userId]);
  if (!res.rowCount) return null;
  const row = res.rows[0];
  return { id: String(row.id), role: String(row.role || ""), district: String(row.district || "") };
}

async function requireManager(req: AuthRequest, res: Response) {
  const actor = await loadActor(req);
  if (!actor || !isManagerRole(actor.role)) {
    res.status(403).json({ error: "Admin access required" });
    return null;
  }
  return actor;
}

async function requireSuperAdmin(req: AuthRequest, res: Response) {
  const actor = await loadActor(req);
  if (actor?.role !== "super_admin") {
    res.status(403).json({ error: "Super admin access required" });
    return null;
  }
  return actor;
}

let lastSweep = 0;
async function sweepBonuses() {
  if (Date.now() - lastSweep < 60_000) return;
  lastSweep = Date.now();
  await accrueViewBonuses().catch(() => undefined);
}

/** The signed-in reporter's earnings, payouts and current rates. */
router.get("/me", async (req: AuthRequest, res) => {
  const actor = await loadActor(req);
  if (!actor) return res.status(401).json({ error: "Unauthorized" });
  await sweepBonuses();
  const summary = await reporterSummary(actor.id);
  return res.json({ ...summary, isReporter: actor.role === "reporter" });
});

router.get("/review", async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const items = await reviewQueue(actor, parseLimit(req.query.limit, 40, 100));
  return res.json({ items });
});

const reviewSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  note: z.string().trim().max(300).optional(),
});

router.post("/review/:id", async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const earning = await reviewStory(
    actor,
    String(req.params.id),
    parsed.data.decision,
    parsed.data.note || null,
  );
  if (!earning) {
    return res.status(404).json({ error: "This story was already reviewed or is outside your district" });
  }
  await writeAuditEvent({
    actorId: actor.id,
    action: `earning.story.${parsed.data.decision}`,
    entityType: "reporter_earning",
    entityId: earning.id,
    after: { status: earning.status, amountPaise: earning.amountPaise, note: earning.note },
    req,
  });
  return res.json({ earning });
});

router.get("/payable", async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  await sweepBonuses();
  const [reporters, payouts, settings] = await Promise.all([
    payableReporters(),
    recentPayouts(20),
    getPayoutSettings(),
  ]);
  return res.json({ reporters, payouts, settings });
});

const payoutSchema = z.object({
  reporterId: z.string().min(1),
  expectedPaise: z.number().int().positive(),
  reference: z.string().trim().min(4).max(64),
  note: z.string().trim().max(300).optional(),
});

router.post("/payouts", async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const parsed = payoutSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  try {
    const payout = await markPaid({
      actorId: actor.id,
      reporterId: parsed.data.reporterId,
      expectedPaise: parsed.data.expectedPaise,
      reference: parsed.data.reference,
      note: parsed.data.note || null,
    });
    await writeAuditEvent({
      actorId: actor.id,
      action: "earning.payout.mark_paid",
      entityType: "reporter_payout",
      entityId: payout.id,
      after: payout,
      req,
    });
    return res.status(201).json({ payout });
  } catch (err) {
    if (err instanceof PayoutConflict) return res.status(409).json({ error: err.message });
    throw err;
  }
});

router.get("/settings", async (req: AuthRequest, res) => {
  const actor = await requireManager(req, res);
  if (!actor) return;
  return res.json({ settings: await getPayoutSettings() });
});

const rupeesToPaise = z
  .number()
  .min(0)
  .max(100_000)
  .transform((v) => Math.round(v * 100));

const settingsSchema = z
  .object({
    storyRupees: rupeesToPaise.optional(),
    viewsBonusRupees: rupeesToPaise.optional(),
    minPayoutRupees: rupeesToPaise.optional(),
    viewsBonusThreshold: z.number().int().min(1).max(10_000_000).optional(),
  })
  .strict();

router.put("/settings", async (req: AuthRequest, res) => {
  const actor = await requireSuperAdmin(req, res);
  if (!actor) return;
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const before = await getPayoutSettings();
  const settings = await updatePayoutSettings(actor.id, {
    storyPaise: parsed.data.storyRupees,
    viewsBonusPaise: parsed.data.viewsBonusRupees,
    minPayoutPaise: parsed.data.minPayoutRupees,
    viewsBonusThreshold: parsed.data.viewsBonusThreshold,
  });
  await writeAuditEvent({
    actorId: actor.id,
    action: "earning.settings.update",
    entityType: "payout_settings",
    entityId: "1",
    before,
    after: settings,
    req,
  });
  return res.json({ settings });
});

export default router;
