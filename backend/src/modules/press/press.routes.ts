import { Router, type Response } from "express";
import multer from "multer";
import { z } from "zod";
import { query } from "../../shared/database/postgres.js";
import {
  requireAuthAllowPending,
  type AuthRequest,
} from "../../shared/middleware/auth.middleware.js";
import { sniffUpload } from "../../shared/security/fileMagic.js";
import { deleteIdPhoto, getPress, saveIdPhoto, savePress } from "./press.service.js";

const router = Router();

const pressSchema = z.object({
  organisation: z.string().trim().max(120),
  designation: z.string().trim().max(80),
  pressId: z.string().trim().max(60),
  coverageArea: z.string().trim().max(160),
  experienceYears: z.number().int().min(0).max(70).nullable(),
});

// Memory only: nothing touches the disk until the bytes are confirmed to be an image
const idPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});

/** Only reporters, or people asking to become one, may store press details. */
async function requireReporter(req: AuthRequest, res: Response) {
  const found = await query(`SELECT role, requested_role, role_status FROM users WHERE id = $1`, [
    req.userId,
  ]);
  const row = found.rows[0];
  const allowed =
    row &&
    (row.role === "reporter" ||
      (row.role_status === "pending" && row.requested_role === "reporter"));
  if (!allowed) res.status(403).json({ error: "Press details are for reporters only" });
  return Boolean(allowed);
}

router.get("/me", requireAuthAllowPending, async (req: AuthRequest, res) => {
  return res.json({ press: await getPress(String(req.userId)) });
});

router.put("/me", requireAuthAllowPending, async (req: AuthRequest, res) => {
  if (!(await requireReporter(req, res))) return;
  const parsed = pressSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid press details" });
  return res.json({ press: await savePress(String(req.userId), parsed.data) });
});

router.put("/me/id-photo", requireAuthAllowPending, async (req: AuthRequest, res) => {
  if (!(await requireReporter(req, res))) return;
  const uploadError = await new Promise<unknown>((resolve) => {
    idPhotoUpload.single("file")(req, res, resolve);
  });
  if (uploadError) {
    const tooLarge =
      uploadError instanceof multer.MulterError && uploadError.code === "LIMIT_FILE_SIZE";
    return res
      .status(tooLarge ? 413 : 400)
      .json({ error: tooLarge ? "Photo too large (max 8MB)" : "Upload failed" });
  }
  const sniffed = req.file ? sniffUpload(req.file.buffer) : null;
  if (!req.file || !sniffed || ![".jpg", ".png", ".webp"].includes(sniffed.ext)) {
    return res.status(400).json({ error: "Choose a photo (PNG, JPEG, or WebP)" });
  }
  return res.json({
    press: await saveIdPhoto(String(req.userId), req.file.buffer, sniffed.ext),
  });
});

router.delete("/me/id-photo", requireAuthAllowPending, async (req: AuthRequest, res) => {
  return res.json({ press: await deleteIdPhoto(String(req.userId)) });
});

export default router;
