import { Router, type Response } from "express";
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
import {
  clearRefreshCookie,
  cookieRefreshAllowed,
  readRefreshCookie,
  setRefreshCookie,
} from "../../shared/auth/authCookies.js";
import { revokeAccessJti } from "../../shared/security/accessDenylist.js";
import { isUserBanned } from "../../shared/auth/banned.js";
import { authRateLimit } from "../../shared/middleware/rateLimit.js";
import { issueEmailOtp, normalizeEmail, verifyEmailOtp } from "../../shared/mail/otp.js";
import { sendWelcomeEmail } from "../../shared/mail/sendgrid.js";
import { PASSWORD_MAX, PASSWORD_MIN } from "../../shared/auth/password.js";
import { normalizeIndianPhone } from "../../shared/auth/phone.js";
import { issuePhoneOtp, verifyPhoneOtp } from "../../shared/sms/phoneOtp.js";
import {
  consumeAdminMfaChallenge,
  isAdminRole,
  peekAdminMfaChallenge,
} from "../../shared/auth/adminMfa.js";
import {
  clearSampleDataForUser,
  seedSampleDataForUser,
} from "../../shared/sampleData/seedSampleData.js";
import { assertAccountCanBeDeleted, deleteUserAccount } from "./deleteAccount.js";
import {
  accountRemovedBody,
  clearRemovedAccount,
  emailWasRemoved,
  phoneWasRemoved,
  userStillExists,
} from "./removedAccounts.js";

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
  password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
  phone: z.string().max(15).optional().default(""),
  /** Desired role — reporter/politician stay citizen until super admin approves */
  requestedRole: z.enum(["citizen", "reporter", "politician"]).optional().default("citizen"),
  state: z.string().min(2),
  district: z.string().min(2),
  mandal: z.string().optional().default(""),
  village: z.string().optional().default(""),
  language: z.enum(["en", "te", "hi"]).optional().default("en"),
  location: locationSchema,
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your email"),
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

async function issueAuthTokens(userId: string, res: Response) {
  const access = signAccessToken(userId);
  const refresh = signRefreshToken(userId);
  await persistRefreshToken({
    jti: refresh.jti,
    userId,
    expiresAt: refresh.expiresAt,
  });
  setRefreshCookie(res, refresh.token);
  return { token: access.token, refreshToken: refresh.token };
}

router.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const data = parsed.data;
  const email = normalizeEmail(data.email);
  const phoneRaw = (data.phone || "").trim();
  const phone = phoneRaw ? normalizeIndianPhone(phoneRaw) : "";
  if (phoneRaw && !phone) {
    return res.status(400).json({ error: "Enter a valid 10-digit Indian mobile number" });
  }

  const existing = await query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
  if (existing.rowCount) {
    return res.status(409).json({ error: "Email already registered" });
  }

  if (phone) {
    const phoneTaken = await query(
      `SELECT id FROM users
       WHERE btrim(phone) <> ''
         AND (
           phone = $1
           OR right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1
         )`,
      [phone],
    );
    if (phoneTaken.rowCount) {
      return res.status(409).json({ error: "Phone already registered" });
    }
  }

  const checked = await verifyEmailOtp(email, data.code, "register");
  if (!checked.ok) {
    return res.status(401).json({ error: checked.error });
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
  await clearRemovedAccount(email, phone);
  const tokens = await issueAuthTokens(id, res);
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
  if (!found.rowCount) {
    if (await emailWasRemoved(email)) return res.status(403).json(accountRemovedBody());
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const row = found.rows[0];
  const ok = await bcrypt.compare(password, String(row.password_hash));
  if (!ok) return res.status(401).json({ error: "Invalid email or password" });
  if (Boolean(row.banned)) {
    return res.status(403).json({ error: "This account is banned" });
  }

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
  const tokens = await issueAuthTokens(user.id, res);
  return res.json({ ...tokens, user: safeUser(user) });
});

router.post("/mfa/verify", async (req, res) => {
  const parsed = z
    .object({
      challengeId: z.string().min(8),
      code: z.string().min(4).max(8),
      location: locationSchema,
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Admin sign-in code is required" });
  }

  const userId = await peekAdminMfaChallenge(parsed.data.challengeId);
  if (!userId) {
    return res.status(401).json({ error: "Admin sign-in expired. Enter your password again." });
  }

  const found = await query(`SELECT * FROM users WHERE id = $1`, [userId]);
  if (!found.rowCount) {
    return res.status(401).json({ error: "Could not sign in" });
  }
  const row = found.rows[0];
  if (!isAdminRole(row.role) || Boolean(row.banned)) {
    return res.status(403).json({ error: "This account cannot complete admin sign-in" });
  }

  const checked = await verifyEmailOtp(String(row.email), parsed.data.code, "login");
  if (!checked.ok) {
    return res.status(401).json({ error: checked.error });
  }
  await consumeAdminMfaChallenge(parsed.data.challengeId);

  await saveLoginLocation(userId, parsed.data.location);
  const user = await loadUserWithCircles(userId);
  if (!user) return res.status(401).json({ error: "Could not sign in" });
  const tokens = await issueAuthTokens(user.id, res);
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
    if (!found.rowCount && (await emailWasRemoved(email))) {
      return res.status(403).json(accountRemovedBody());
    }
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

  if (purpose === "register") {
    const found = await query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
    if (found.rowCount) {
      return res.status(409).json({ error: "Email already registered" });
    }
  }

  try {
    const result = await issueEmailOtp(email, purpose);
    const sentCopy =
      purpose === "register"
        ? "Registration code sent to your email"
        : "Login code sent to your email";
    return res.json({
      ok: true,
      email: result.email,
      delivered: result.delivered,
      expiresInSec: result.expiresInSec,
      message: result.delivered
        ? sentCopy
        : "Mail provider unavailable — check the local server console for the code",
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
    if (await emailWasRemoved(checked.email)) return res.status(403).json(accountRemovedBody());
    return res.status(404).json({ error: "No account for this email. Please register first." });
  }

  const row = found.rows[0];
  if (Boolean(row.banned)) {
    return res.status(403).json({ error: "This account is banned" });
  }
  // OTP proves the mailbox. It does not grant the Verified local-voice badge.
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
  if (user.banned) return res.status(403).json({ error: "This account is banned" });
  const tokens = await issueAuthTokens(user.id, res);
  return res.json({ ...tokens, user: safeUser(user) });
});

router.post("/password/forgot", async (req, res) => {
  const parsed = z.object({ email: emailSchema }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Valid email is required" });
  }
  const email = normalizeEmail(parsed.data.email);
  const found = await query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
  if (!found.rowCount) {
    return res.json({
      ok: true,
      delivered: true,
      message: "If that email is registered, a reset code was sent.",
    });
  }

  try {
    const result = await issueEmailOtp(email, "reset");
    return res.json({
      ok: true,
      delivered: result.delivered,
      expiresInSec: result.expiresInSec,
      message: result.delivered
        ? "Reset code sent to your email"
        : "Mail provider unavailable — check the local server console for the code",
    });
  } catch (err) {
    console.error("[otp] reset send failed", err);
    return res.status(502).json({ error: "Could not send reset code. Try again." });
  }
});

router.post("/password/reset", async (req, res) => {
  const parsed = z
    .object({
      email: emailSchema,
      code: z.string().min(4).max(8),
      password: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: `Email, 6-digit code, and a password of at least ${PASSWORD_MIN} characters are required`,
    });
  }

  const checked = await verifyEmailOtp(parsed.data.email, parsed.data.code, "reset");
  if (!checked.ok) {
    return res.status(401).json({ error: checked.error });
  }

  const found = await query(`SELECT id FROM users WHERE lower(email) = $1`, [checked.email]);
  if (!found.rowCount) {
    return res.status(404).json({ error: "No account for this email" });
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  await query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [
    found.rows[0].id,
    passwordHash,
  ]);
  await revokeAllRefreshTokensForUser(String(found.rows[0].id));
  return res.json({ ok: true });
});

router.post("/password/change", requireAuth, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(PASSWORD_MIN).max(PASSWORD_MAX),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: `Current password and a new password of at least ${PASSWORD_MIN} characters are required`,
    });
  }

  const found = await query(`SELECT password_hash FROM users WHERE id = $1`, [req.userId]);
  if (!found.rowCount) return res.status(404).json({ error: "User not found" });
  const ok = await bcrypt.compare(parsed.data.currentPassword, String(found.rows[0].password_hash));
  if (!ok) return res.status(401).json({ error: "Current password is incorrect" });

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  await query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [req.userId, passwordHash]);
  await revokeAllRefreshTokensForUser(String(req.userId));
  const tokens = await issueAuthTokens(String(req.userId), res);
  return res.json({ ok: true, ...tokens });
});

router.post("/phone-otp/request", async (req, res) => {
  const phone = normalizeIndianPhone(String(req.body?.phone || ""));
  if (!phone) {
    return res.status(400).json({ error: "Enter a valid 10-digit Indian mobile number" });
  }

  const found = await query(
    `SELECT id FROM users
     WHERE btrim(phone) <> ''
       AND (
         phone = $1
         OR right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1
       )`,
    [phone],
  );
  if (!found.rowCount && (await phoneWasRemoved(phone))) {
    return res.status(403).json(accountRemovedBody());
  }
  if (!found.rowCount) {
    return res.json({
      ok: true,
      delivered: true,
      message: "If that phone is registered, a login code was sent.",
    });
  }

  try {
    const result = await issuePhoneOtp(phone, "login");
    return res.json({
      ok: true,
      delivered: result.delivered,
      expiresInSec: result.expiresInSec,
      message: result.delivered
        ? "Login code sent to your phone"
        : "SMS provider unavailable — check the local server console for the code",
    });
  } catch (err) {
    console.error("[otp] phone send failed", err);
    return res.status(502).json({ error: "Could not send phone code. Try again." });
  }
});

router.post("/phone-otp/verify", async (req, res) => {
  const parsed = z
    .object({
      phone: z.string().min(8).max(20),
      code: z.string().min(4).max(8),
      location: locationSchema,
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Phone and 6-digit code are required" });
  }

  const checked = await verifyPhoneOtp(parsed.data.phone, parsed.data.code, "login");
  if (!checked.ok) {
    return res.status(401).json({ error: checked.error });
  }

  const found = await query(
    `SELECT * FROM users
     WHERE btrim(phone) <> ''
       AND (
         phone = $1
         OR right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1
       )
     LIMIT 1`,
    [checked.phone],
  );
  if (!found.rowCount) {
    if (await phoneWasRemoved(checked.phone)) return res.status(403).json(accountRemovedBody());
    return res.status(404).json({ error: "No account for this phone. Please register first." });
  }

  const row = found.rows[0];
  if (Boolean(row.banned)) {
    return res.status(403).json({ error: "This account is banned" });
  }
  await saveLoginLocation(String(row.id), parsed.data.location);
  await seedSampleDataForUser(String(row.id), {
    state: String(row.state || ""),
    district: String(row.district || ""),
    mandal: String(row.mandal || ""),
    village: String(row.village || ""),
  }).catch((err) => {
    console.warn("[sample-data] seed on phone otp login failed", err);
  });

  const user = await loadUserWithCircles(String(row.id));
  if (!user) return res.status(401).json({ error: "Could not sign in" });
  if (user.banned) return res.status(403).json({ error: "This account is banned" });
  const tokens = await issueAuthTokens(user.id, res);
  return res.json({ ...tokens, user: safeUser(user) });
});

router.post("/refresh", async (req, res) => {
  const bodyToken = String(req.body?.refreshToken || "").trim();
  const cookieToken = readRefreshCookie(req);
  if (!bodyToken && cookieToken && !cookieRefreshAllowed(req)) {
    return res.status(403).json({ error: "Refresh header required" });
  }
  const refreshToken = bodyToken || cookieToken;
  if (!refreshToken) {
    return res.status(400).json({ error: "refreshToken is required" });
  }
  const claims = verifyRefreshToken(refreshToken);
  if (!claims) {
    return res.status(401).json({ error: "Invalid refresh token" });
  }
  if (!(await userStillExists(claims.sub))) {
    return res.status(401).json(accountRemovedBody());
  }
  const row = await findValidRefreshToken(claims.jti);
  if (!row || row.userId !== claims.sub) {
    return res.status(401).json({ error: "Refresh token revoked or expired" });
  }

  await revokeRefreshTokenJti(claims.jti);
  if (await isUserBanned(claims.sub)) {
    await revokeAllRefreshTokensForUser(claims.sub);
    return res.status(403).json({ error: "This account is banned" });
  }
  const tokens = await issueAuthTokens(claims.sub, res);
  return res.json(tokens);
});

router.post("/logout", requireAuth, async (req: AuthRequest, res) => {
  const userId = String(req.userId);
  const optionalRefresh =
    String(req.body?.refreshToken || "").trim() || readRefreshCookie(req);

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

  clearRefreshCookie(res);
  return res.json({ ok: true });
});

router.delete("/me", requireAuth, async (req: AuthRequest, res) => {
  const parsed = z
    .object({
      password: z.string().min(1).max(PASSWORD_MAX),
      confirm: z.literal("DELETE"),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Enter your password and type DELETE to remove this account" });
  }

  const found = await query(`SELECT id, password_hash, role FROM users WHERE id = $1`, [req.userId]);
  if (!found.rowCount) return res.status(404).json({ error: "User not found" });

  const ok = await bcrypt.compare(parsed.data.password, String(found.rows[0].password_hash));
  if (!ok) return res.status(401).json({ error: "Password is incorrect" });

  try {
    await assertAccountCanBeDeleted(String(found.rows[0].id), String(found.rows[0].role || ""));
  } catch (err) {
    const status = Number((err as { status?: number }).status) || 409;
    return res.status(status).json({ error: err instanceof Error ? err.message : "Could not delete account" });
  }

  if (req.accessJti) {
    const header = req.headers.authorization;
    const bearer = header?.startsWith("Bearer ") ? header.slice(7) : "";
    const ttl = bearer ? accessTokenRemainingSec(bearer) : 3600;
    await revokeAccessJti(req.accessJti, ttl);
  }
  await revokeAllRefreshTokensForUser(String(req.userId));

  const removed = await deleteUserAccount(String(req.userId));
  clearRefreshCookie(res);
  if (!removed) return res.status(404).json({ error: "User not found" });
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

/** Keep in sync with RINGTONE_IDS in frontend/src/shared/chat/ringtones.ts */
const CHAT_RINGTONES = ["classic", "nokia", "marimba", "chime", "pulse"] as const;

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
  const phoneRaw = data.phone !== undefined ? data.phone.trim() : undefined;
  const phone =
    phoneRaw === undefined ? undefined : phoneRaw ? normalizeIndianPhone(phoneRaw) : "";
  if (phoneRaw && !phone) {
    return res.status(400).json({ error: "Enter a valid 10-digit Indian mobile number" });
  }

  if (phone) {
    const phoneTaken = await query(
      `SELECT id FROM users
       WHERE id <> $2
         AND btrim(phone) <> ''
         AND (
           phone = $1
           OR right(regexp_replace(phone, '\\D', '', 'g'), 10) = $1
         )`,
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
