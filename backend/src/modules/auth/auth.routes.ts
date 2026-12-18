import { Router } from "express";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import { mapUser } from "../../shared/database/mappers.js";
import {
  requireAuth,
  signToken,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { authRateLimit } from "../../shared/middleware/rateLimit.js";

const router = Router();
router.use(authRateLimit);

const locationSchema = z
  .object({
    lat: z.number().optional(),
    lng: z.number().optional(),
    label: z.string().optional(),
  })
  .optional();

const registerSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(10).max(15),
  password: z.string().min(6),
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

router.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const data = parsed.data;
  const existing = await query(`SELECT id FROM users WHERE phone = $1`, [data.phone]);
  if (existing.rowCount) {
    return res.status(409).json({ error: "Phone already registered" });
  }

  const id = nanoid();
  const passwordHash = await bcrypt.hash(data.password, 10);

  await query(
    `INSERT INTO users
      (id, name, phone, password_hash, state, district, mandal, village, language, verified, role,
       last_lat, last_lng, last_location_label, last_login_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,false,'citizen',$10,$11,$12,NOW())`,
    [
      id,
      data.name,
      data.phone,
      passwordHash,
      data.state,
      data.district,
      data.mandal,
      data.village,
      data.language,
      data.location?.lat ?? null,
      data.location?.lng ?? null,
      data.location?.label || null,
    ],
  );

  const user = await loadUserWithCircles(id);
  if (!user) return res.status(500).json({ error: "Could not create user" });
  const { passwordHash: _, ...safe } = user;
  return res.status(201).json({ token: signToken(id), user: safe });
});

router.post("/login", async (req, res) => {
  const phone = String(req.body.phone || "");
  const password = String(req.body.password || "");
  const location = req.body.location as
    | { lat?: number; lng?: number; label?: string }
    | undefined;

  const found = await query(`SELECT * FROM users WHERE phone = $1`, [phone]);
  if (!found.rowCount) return res.status(401).json({ error: "Invalid phone or password" });

  const row = found.rows[0];
  const ok = await bcrypt.compare(password, String(row.password_hash));
  if (!ok) return res.status(401).json({ error: "Invalid phone or password" });

  await saveLoginLocation(String(row.id), location);

  const user = await loadUserWithCircles(String(row.id));
  if (!user) return res.status(401).json({ error: "Invalid phone or password" });
  const { passwordHash: _, ...safe } = user;
  return res.json({ token: signToken(user.id), user: safe });
});

router.get("/me", requireAuth, async (req: AuthRequest, res) => {
  const user = await loadUserWithCircles(req.userId!);
  if (!user) return res.status(404).json({ error: "User not found" });
  const { passwordHash: _, ...safe } = user;
  return res.json({ user: safe });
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
  state: z.string().min(2).max(80),
  district: z.string().min(2).max(80),
  mandal: z.string().max(80).optional().default(""),
  village: z.string().max(80).optional().default(""),
  language: z.enum(["en", "te", "hi"]).optional().default("en"),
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

  await query(
    `UPDATE users
     SET name = $2,
         bio = $3,
         avatar = $4,
         state = $5,
         district = $6,
         mandal = $7,
         village = $8,
         language = $9,
         chat_theme = COALESCE($10, chat_theme),
         chat_people_scope = COALESCE($11, chat_people_scope),
         chat_message_privacy = COALESCE($12, chat_message_privacy),
         chat_read_receipts = COALESCE($13, chat_read_receipts),
         chat_show_about = COALESCE($14, chat_show_about),
         chat_show_photo = COALESCE($15, chat_show_photo),
         chat_ringtone = COALESCE($16, chat_ringtone),
         last_lat = COALESCE($17, last_lat),
         last_lng = COALESCE($18, last_lng),
         last_location_label = COALESCE($19, last_location_label)
     WHERE id = $1`,
    [
      req.userId,
      data.name.trim(),
      bio,
      avatar,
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
    ],
  );

  const user = await loadUserWithCircles(req.userId!);
  if (!user) return res.status(404).json({ error: "User not found" });
  const { passwordHash: _, ...safe } = user;
  return res.json({ user: safe });
});

export default router;
