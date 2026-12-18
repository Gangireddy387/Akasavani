import { Router } from "express";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { mapUser } from "../../shared/database/mappers.js";
import { recalculateTrustScore } from "../../shared/trust/trustScore.js";
import {
  accessTokenRemainingSec,
  requireAuth,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import {
  findValidRefreshToken,
  persistRefreshToken,
  revokeAllRefreshTokensForUser,
  revokeRefreshTokenJti,
} from "../../shared/auth/refreshTokens.js";
import { revokeAccessJti } from "../../shared/security/accessDenylist.js";
import { authRateLimit } from "../../shared/middleware/rateLimit.js";
import { issueEmailOtp, normalizeEmail, verifyEmailOtp } from "../../shared/mail/otp.js";
import { sendWelcomeEmail } from "../../shared/mail/sendgrid.js";
import {
  clearSampleDataForUser,
  seedSampleDataForUser,
} from "../../shared/sampleData/seedSampleData.js";

const router = Router();
router.use(authRateLimit);

const locationSchema = z
  .object({
    lat: z.number().optional(),
    lng: z.number().optional(),
    label: z.string().optional(),
  })
  .optional();

const emailSchema = z.string().trim().email().max(160);

const registerSchema = z.object({
  name: z.string().min(2),
  email: emailSchema,
  password: z.string().min(6),
  phone: z.string().max(15).optional().default(""),
  /** Desired role — reporter/politician stay citizen until super admin approves */
  requestedRole: z.enum(["citizen", "reporter", "politician"]).optional().default("citizen"),
  state: z.string().min(2),
  district: z.string().min(2),
  mandal: z.string().optional().default(""),
  village: z.string().optional().default(""),
  language: z.enum(["en", "te", "hi"]).optional().default("en"),
  location: locationSchema,
});

async function loadUserWithCircles(id: string) {
  const userRes = await query(`SELECT * FROM users WHERE id = $1`, [id]);
  if (!userRes.rowCount) return null;
  const circles = await query<{ circle_id: string }>(
    `SELECT circle_id FROM user_circles WHERE user_id = $1`,
    [id],
  );
  return mapUser({
    ...userRes.rows[0],
    joined_circle_ids: circles.rows.map((r) => r.circle_id),
  });
}

async function saveLoginLocation(
  userId: string,
  location?: { lat?: number; lng?: number; label?: string },
) {
  if (!location) {
    await query(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [userId]);
    return;
  }
  await query(
    `UPDATE users
     SET last_login_at = NOW(),
         last_lat = COALESCE($2, last_lat),
         last_lng = COALESCE($3, last_lng),
         last_location_label = COALESCE($4, last_location_label)
     WHERE id = $1`,
    [userId, location.lat ?? null, location.lng ?? null, location.label || null],
  );
}

function safeUser(user: NonNullable<Awaited<ReturnType<typeof loadUserWithCircles>>>) {
  const { passwordHash: _, ...safe } = user;
  return safe;
}

async function issueAuthTokens(userId: string) {
  const access = signAccessToken(userId);
  const refresh = signRefreshToken(userId);
  await persistRefreshToken({
    jti: refresh.jti,
    userId,
    expiresAt: refresh.expiresAt,
  });
  return { token: access.token, refreshToken: refresh.token };
}

router.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const data = parsed.data;
  const email = normalizeEmail(data.email);
  const phone = (data.phone || "").trim();

  const existing = await query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
  if (existing.rowCount) {
    return res.status(409).json({ error: "Email already registered" });
  }

  if (phone) {
    const phoneTaken = await query(
      `SELECT id FROM users WHERE phone = $1 AND btrim(phone) <> ''`,
      [phone],
    );
    if (phoneTaken.rowCount) {
      return res.status(409).json({ error: "Phone already registered" });
    }
  }

  const id = nanoid();
  const passwordHash = await bcrypt.hash(data.password, 10);
  const wantsElevated =
    data.requestedRole === "reporter" || data.requestedRole === "politician";
  const requestedRole = wantsElevated ? data.requestedRole : null;
  const roleStatus = wantsElevated ? "pending" : "none";

  await query(
    `INSERT INTO users
      (id, name, email, phone, password_hash, state, district, mandal, village, language, verified, role,
       requested_role, role_status, onboarding_done,
       last_lat, last_lng, last_location_label, last_login_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false,'citizen',$11,$12,false,$13,$14,$15,NOW())`,
    [
      id,
      data.name,
      email,
      phone,
      passwordHash,
      data.state,
      data.district,
      data.mandal,
      data.village,
      data.language,
      requestedRole,
      roleStatus,
      data.location?.lat ?? null,
      data.location?.lng ?? null,
      data.location?.label || null,
    ],
  );

  void sendWelcomeEmail(email, data.name).catch((err) => {
    console.warn("[mail] welcome email failed", err);
  });

  await seedSampleDataForUser(id, {
    state: data.state,
    district: data.district,
    mandal: data.mandal || "",
    village: data.village || "",
  }).catch((err) => {
    console.warn("[sample-data] seed on register failed", err);
  });

  const user = await loadUserWithCircles(id);
  if (!user) return res.status(500).json({ error: "Could not create user" });
  const tokens = await issueAuthTokens(id);
  return res.status(201).json({ ...tokens, user: safeUser(user) });
});

router.post("/login", async (req, res) => {
  const email = normalizeEmail(String(req.body.email || ""));
  const password = String(req.body.password || "");
  const location = req.body.location as
    | { lat?: number; lng?: number; label?: string }
    | undefined;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const found = await query(`SELECT * FROM users WHERE lower(email) = $1`, [email]);
  if (!found.rowCount) return res.status(401).json({ error: "Invalid email or password" });

  const row = found.rows[0];
  const ok = await bcrypt.compare(password, String(row.password_hash));
  if (!ok) return res.status(401).json({ error: "Invalid email or password" });

  await saveLoginLocation(String(row.id), location);

  await seedSampleDataForUser(String(row.id), {
    state: String(row.state || ""),
    district: String(row.district || ""),
    mandal: String(row.mandal || ""),
    village: String(row.village || ""),
  }).catch((err) => {
    console.warn("[sample-data] seed on login failed", err);
  });

  const user = await loadUserWithCircles(String(row.id));
  if (!user) return res.status(401).json({ error: "Invalid email or password" });
  const tokens = await issueAuthTokens(user.id);
  return res.json({ ...tokens, user: safeUser(user) });
});

router.post("/otp/request", async (req, res) => {
  const parsed = z
    .object({ email: emailSchema, purpose: z.enum(["login", "register"]).optional() })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Valid email is required" });
  }

  const email = normalizeEmail(parsed.data.email);
  const purpose = parsed.data.purpose || "login";

  if (purpose === "login") {
    const found = await query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
    if (!found.rowCount) {
      // Same response shape to avoid email enumeration
      return res.json({
        ok: true,
        email,
        delivered: true,
        expiresInSec: 600,
        message: "If that email is registered, a login code was sent.",
      });
    }
  }

  try {
    const result = await issueEmailOtp(email, purpose);
    return res.json({
      ok: true,
      email: result.email,
      delivered: result.delivered,
      expiresInSec: result.expiresInSec,
      message: result.delivered
        ? "Login code sent to your email"
        : "Mail provider unavailable — check server logs for the code (dev)",
    });
  } catch (err) {
    console.error("[otp] send failed", err);
    return res.status(502).json({ error: "Could not send email code. Try again." });
  }
});

router.post("/otp/verify", async (req, res) => {
  const parsed = z
    .object({
      email: emailSchema,
      code: z.string().min(4).max(8),
      purpose: z.enum(["login", "register"]).optional().default("login"),
      location: locationSchema,
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Email and 6-digit code are required" });
  }

  const checked = await verifyEmailOtp(
    parsed.data.email,
    parsed.data.code,
    parsed.data.purpose,
  );
  if (!checked.ok) {
    return res.status(401).json({ error: checked.error });
  }

  const found = await query(`SELECT * FROM users WHERE lower(email) = $1`, [checked.email]);
  if (!found.rowCount) {
    return res.status(404).json({ error: "No account for this email. Please register first." });
  }

  const row = found.rows[0];
  await query(`UPDATE users SET verified = true WHERE id = $1`, [row.id]);
  await saveLoginLocation(String(row.id), parsed.data.location);

  await seedSampleDataForUser(String(row.id), {
    state: String(row.state || ""),
    district: String(row.district || ""),
    mandal: String(row.mandal || ""),
    village: String(row.village || ""),
  }).catch((err) => {
    console.warn("[sample-data] seed on otp login failed", err);
  });

  const user = await loadUserWithCircles(String(row.id));
  if (!user) return res.status(401).json({ error: "Could not sign in" });
  const tokens = await issueAuthTokens(user.id);
  return res.json({ ...tokens, user: safeUser(user) });
});

router.post("/refresh", async (req, res) => {
  const refreshToken = String(req.body?.refreshToken || "").trim();
  if (!refreshToken) {
    return res.status(400).json({ error: "refreshToken is required" });
  }
  const claims = verifyRefreshToken(refreshToken);
  if (!claims) {
    return res.status(401).json({ error: "Invalid refresh token" });
  }
  const row = await findValidRefreshToken(claims.jti);
  if (!row || row.userId !== claims.sub) {
    return res.status(401).json({ error: "Refresh token revoked or expired" });
  }

  await revokeRefreshTokenJti(claims.jti);
  const tokens = await issueAuthTokens(claims.sub);
  return res.json(tokens);
});

router.post("/logout", requireAuth, async (req: AuthRequest, res) => {
  const userId = String(req.userId);
  const optionalRefresh = String(req.body?.refreshToken || "").trim();

  if (optionalRefresh) {
    const claims = verifyRefreshToken(optionalRefresh);
    if (claims?.sub === userId) {
      await revokeRefreshTokenJti(claims.jti);
    }
  } else {
    await revokeAllRefreshTokensForUser(userId);
  }

  const header = req.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (req.accessJti) {
    const ttl = bearer ? accessTokenRemainingSec(bearer) : 3600;
    await revokeAccessJti(req.accessJti, ttl);
  }

  return res.json({ ok: true });
});

router.get("/me", requireAuth, async (req: AuthRequest, res) => {
  await recalculateTrustScore(String(req.userId)).catch(() => undefined);
  const user = await loadUserWithCircles(req.userId!);
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user: safeUser(user) });
});

router.post("/me/onboarding-done", requireAuth, async (req: AuthRequest, res) => {
  await query(`UPDATE users SET onboarding_done = true WHERE id = $1`, [req.userId]);
  const user = await loadUserWithCircles(req.userId!);
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user: safeUser(user) });
});

router.post("/me/sample-data", requireAuth, async (req: AuthRequest, res) => {
  const raw = await query(`SELECT * FROM users WHERE id = $1`, [req.userId]);
  if (!raw.rowCount) return res.status(404).json({ error: "User not found" });
  const row = raw.rows[0];
  const loc = {
    state: String(row.state || "").trim() || "Andhra Pradesh",
    district: String(row.district || "").trim(),
    mandal: String(row.mandal || "").trim(),
    village: String(row.village || "").trim(),
  };
  if (!loc.district) {
    return res.status(400).json({
      error: "Set your district in Profile before loading sample data",
    });
  }
  const result = await seedSampleDataForUser(String(req.userId), loc, { force: true });
  if (!result.seeded && result.reason && result.reason !== "already_active") {
    return res.status(400).json({
      error: "Could not load sample data",
      reason: result.reason,
    });
  }
  const user = await loadUserWithCircles(req.userId!);
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user: safeUser(user), ok: true, seeded: result.seeded });
});

router.delete("/me/sample-data", requireAuth, async (req: AuthRequest, res) => {
  await clearSampleDataForUser(String(req.userId));
  const user = await loadUserWithCircles(req.userId!);
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user: safeUser(user), ok: true });
});

const CHAT_THEMES = [
  "default",
  "leaf",
  "classic",
  "ocean",
  "dusk",
  "warm",
  "night",
] as const;

const APPEARANCES = [
  "coastal",
  "monsoon",
  "harbor",
  "leaf",
  "classic",
  "ocean",
  "dusk",
  "warm",
  "night",
] as const;

const CHAT_RINGTONES = [
  "classic",
  "pulse",
  "chime",
  "marimba",
  "radar",
  "soft",
] as const;

const updateProfileSchema = z.object({
  name: z.string().min(2).max(80),
  bio: z.string().max(140).optional().default(""),
  avatar: z
    .string()
    .max(500)
    .refine(
      (v) =>
        !v ||
        /^https?:\/\//i.test(v) ||
        /^\/uploads\/[A-Za-z0-9._-]+$/i.test(v),
      "Avatar must be an image URL or uploaded file",
    )
    .optional()
    .default(""),
  phone: z.string().max(15).optional(),
  upiVpa: z
    .string()
    .max(80)
    .regex(/^$|^[\w.\-]+@[\w.\-]+$/i, "Enter a valid UPI ID like name@upi")
    .optional(),
  upiName: z.string().max(80).optional(),
  state: z.string().min(2).max(80),
  district: z.string().min(2).max(80),
  mandal: z.string().max(80).optional().default(""),
  village: z.string().max(80).optional().default(""),
  language: z.enum(["en", "te", "hi"]).optional().default("en"),
  appearance: z.enum(APPEARANCES).optional(),
  colorScheme: z.enum(["light", "dark"]).optional(),
  chatTheme: z.enum(CHAT_THEMES).optional(),
  chatPeopleScope: z.enum(["village", "mandal", "district"]).optional(),
  chatMessagePrivacy: z.enum(["everyone", "contacts", "nobody"]).optional(),
  chatReadReceipts: z.boolean().optional(),
  chatShowAbout: z.boolean().optional(),
  chatShowPhoto: z.boolean().optional(),
  chatRingtone: z.enum(CHAT_RINGTONES).optional(),
  location: locationSchema,
});

router.patch("/me", requireAuth, async (req: AuthRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid profile details" });
  }

  const data = parsed.data;
  const avatar = data.avatar?.trim() || null;
  const bio = data.bio?.trim() || null;
  const phone = data.phone !== undefined ? data.phone.trim() : undefined;

  if (phone) {
    const phoneTaken = await query(
      `SELECT id FROM users WHERE phone = $1 AND id <> $2 AND btrim(phone) <> ''`,
      [phone, req.userId],
    );
    if (phoneTaken.rowCount) {
      return res.status(409).json({ error: "Phone already in use" });
    }
  }

  const upiVpa =
    data.upiVpa !== undefined ? data.upiVpa.trim().toLowerCase() || null : undefined;
  const upiName = data.upiName !== undefined ? data.upiName.trim() || null : undefined;

  await query(
    `UPDATE users
     SET name = $2,
         bio = $3,
         avatar = $4,
         phone = COALESCE($5, phone),
         upi_vpa = COALESCE($6, upi_vpa),
         upi_name = COALESCE($7, upi_name),
         state = $8,
         district = $9,
         mandal = $10,
         village = $11,
         language = $12,
         chat_theme = COALESCE($13, chat_theme),
         chat_people_scope = COALESCE($14, chat_people_scope),
         chat_message_privacy = COALESCE($15, chat_message_privacy),
         chat_read_receipts = COALESCE($16, chat_read_receipts),
         chat_show_about = COALESCE($17, chat_show_about),
         chat_show_photo = COALESCE($18, chat_show_photo),
         chat_ringtone = COALESCE($19, chat_ringtone),
         last_lat = COALESCE($20, last_lat),
         last_lng = COALESCE($21, last_lng),
         last_location_label = COALESCE($22, last_location_label),
         appearance = COALESCE($23, appearance),
         color_scheme = COALESCE($24, color_scheme)
     WHERE id = $1`,
    [
      req.userId,
      data.name.trim(),
      bio,
      avatar,
      phone ?? null,
      upiVpa ?? null,
      upiName ?? null,
      data.state.trim(),
      data.district.trim(),
      (data.mandal || "").trim(),
      (data.village || "").trim(),
      data.language,
      data.chatTheme ?? null,
      data.chatPeopleScope ?? null,
      data.chatMessagePrivacy ?? null,
      data.chatReadReceipts ?? null,
      data.chatShowAbout ?? null,
      data.chatShowPhoto ?? null,
      data.chatRingtone ?? null,
      data.location?.lat ?? null,
      data.location?.lng ?? null,
      data.location?.label || null,
      data.appearance ?? null,
      data.colorScheme ?? null,
    ],
  );

  const user = await loadUserWithCircles(req.userId!);
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ user: safeUser(user) });
});

export default router;
