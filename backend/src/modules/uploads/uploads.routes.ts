import { Router, type Response } from "express";
import fs from "fs";
import path from "path";
import multer from "multer";
import { nanoid } from "nanoid";
import { z } from "zod";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import {
  canonicalMime,
  chatSniffAllowed,
  claimedMimeMatches,
  mediaSniffAllowed,
  readUploadHead,
  sniffUpload,
} from "../../shared/security/fileMagic.js";
import { optimizeImage } from "../../shared/media/imagePipeline.js";
import { pushToObjectStorage } from "../../shared/media/objectStorage.js";
import { smallVariantName, uploadsDir } from "../../shared/media/paths.js";
import {
  enqueueTranscode,
  newTranscodedAudioName,
  newTranscodedVideoName,
  videoTranscodingAvailable,
} from "../../shared/media/videoPipeline.js";
import { publicMediaUrl } from "../../shared/security/mediaSign.js";

const router = Router();

const RECOMPRESSIBLE_IMAGES = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const VIDEO_MIMES = new Set(["video/mp4", "video/webm", "video/quicktime", "video/ogg"]);
const DOC_MIMES = new Set([
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
  "application/x-zip-compressed",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/webm",
  "audio/ogg",
]);

const uploadSchema = z.object({
  dataUrl: z.string().min(32),
  filename: z.string().max(120).optional(),
});

/** Absolute URL for clients (CDN when set, else this API host). DB still stores /uploads/… */
function publicUrl(req: AuthRequest, file: string) {
  const viaCdn = publicMediaUrl(`/uploads/${file}`);
  if (viaCdn && /^https?:\/\//i.test(viaCdn)) return viaCdn;
  const base =
    `${req.protocol}://${req.get("host")}` || `http://localhost:${process.env.PORT || 5001}`;
  return `${base}/uploads/${file}`;
}

const disk = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const id = nanoid(12);
    const kind = file.mimetype.startsWith("video/")
      ? "video"
      : file.mimetype.startsWith("image/")
        ? "media"
        : "file";
    cb(null, `${kind}-${id}.bin`);
  },
});

function baseMimeAllowed(mime: string, allowed: Set<string>) {
  const base = canonicalMime(mime);
  const raw = String(mime || "").split(";")[0].trim().toLowerCase();
  return allowed.has(base) || allowed.has(raw);
}

function rejectUpload(filePath: string | undefined, res: Response, message: string) {
  if (filePath) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      /* already gone */
    }
  }
  return res!.status(400).json({ error: message });
}

function verifySavedUpload(
  file: Express.Multer.File,
  mode: "media" | "chat",
): { ok: true; mime: string; kind: "image" | "video" | "file"; filename: string } | { ok: false } {
  const sniffed = sniffUpload(readUploadHead(file.path, 8192));
  const allowed = mode === "media" ? mediaSniffAllowed(sniffed) : chatSniffAllowed(sniffed);
  if (!sniffed || !allowed || !claimedMimeMatches(file.mimetype, sniffed)) {
    return { ok: false };
  }
  const prefix =
    sniffed.kind === "video" ? "video" : sniffed.kind === "image" ? "media" : "file";
  const filename = `${prefix}-${nanoid(12)}${sniffed.ext}`;
  const dest = path.join(uploadsDir, filename);
  fs.renameSync(file.path, dest);
  return {
    ok: true,
    mime: sniffed.mime === "application/zip" && file.mimetype !== "application/zip"
      ? file.mimetype
      : sniffed.mime,
    kind: sniffed.kind === "video" ? "video" : sniffed.kind === "image" ? "image" : "file",
    filename,
  };
}

/**
 * Feed media post-processing: photos become WebP (+ data-saver copy) and go to
 * object storage; videos get a vid-*.mp4 name and transcode in the background.
 */
async function finalizeFeedMedia(
  filename: string,
  kind: "image" | "video" | "file",
): Promise<{ filename: string; mime?: string; size?: number }> {
  const full = path.join(uploadsDir, filename);
  const ext = path.extname(filename).toLowerCase();

  if (kind === "image" && RECOMPRESSIBLE_IMAGES.has(ext)) {
    const optimized = await optimizeImage(fs.readFileSync(full));
    if (optimized) {
      fs.rmSync(full, { force: true });
      await pushToObjectStorage([optimized.filename, smallVariantName(optimized.filename)!]);
      return { filename: optimized.filename, mime: "image/webp", size: optimized.size };
    }
  }

  if (kind === "video" && (await videoTranscodingAvailable())) {
    const finalName = newTranscodedVideoName();
    const sourceName = finalName.replace(/\.mp4$/, `.src${ext || ".mp4"}`);
    fs.renameSync(full, path.join(uploadsDir, sourceName));
    void enqueueTranscode(sourceName, finalName);
    return { filename: finalName, mime: "video/mp4" };
  }

  await pushToObjectStorage([filename]);
  return { filename };
}

const upload = multer({
  storage: disk,
  limits: { fileSize: 48 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (baseMimeAllowed(file.mimetype, IMAGE_MIMES) || baseMimeAllowed(file.mimetype, VIDEO_MIMES)) {
      cb(null, true);
      return;
    }
    cb(new Error("Only images (PNG/JPEG/WebP) or videos (MP4/WebM/MOV) are allowed"));
  },
});

const chatUpload = multer({
  storage: disk,
  limits: { fileSize: 32 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (
      baseMimeAllowed(file.mimetype, IMAGE_MIMES) ||
      baseMimeAllowed(file.mimetype, VIDEO_MIMES) ||
      baseMimeAllowed(file.mimetype, DOC_MIMES)
    ) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        "Allowed: images, videos, PDF, Word, Excel, ZIP, text, or common audio files",
      ),
    );
  },
});

/** Legacy image data-URL upload (jobs/events/civic posters) */
router.post("/", requireAuth, async (req: AuthRequest, res) => {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid image upload" });
  }

  const match = parsed.data.dataUrl.match(
    /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/,
  );
  if (!match) {
    return res.status(400).json({ error: "Only PNG/JPEG/WebP data URLs are allowed" });
  }

  const mime = match[1];
  const buffer = Buffer.from(match[2].replace(/\s+/g, ""), "base64");

  if (buffer.length > 4.5 * 1024 * 1024) {
    return res.status(413).json({ error: "Image too large (max ~4.5MB)" });
  }

  const sniffed = sniffUpload(buffer);
  if (!sniffed || sniffed.kind !== "image" || !claimedMimeMatches(mime, sniffed)) {
    return res.status(400).json({ error: "File content does not match an allowed image type" });
  }

  const optimized = await optimizeImage(buffer);
  if (optimized) {
    await pushToObjectStorage([optimized.filename, smallVariantName(optimized.filename)!]);
    return res
      .status(201)
      .json({ url: publicUrl(req, optimized.filename), file: optimized.filename, kind: "image" });
  }

  const id = nanoid(12);
  const safeName = (parsed.data.filename || `poster-${id}`)
    .replace(/[^a-zA-Z0-9-_]/g, "")
    .slice(0, 40);
  const file = `${safeName || "poster"}-${id}${sniffed.ext}`;
  const full = path.join(uploadsDir, file);
  fs.writeFileSync(full, buffer);
  await pushToObjectStorage([file]);

  return res.status(201).json({ url: publicUrl(req, file), file, kind: "image" });
});

/** Multipart image/video upload for reporter feed posts */
router.post("/media", requireAuth, (req: AuthRequest, res) => {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "File too large (max 48MB)" });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : "Upload failed" });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const checked = verifySavedUpload(file, "media");
    if (!checked.ok) {
      return rejectUpload(file.path, res, "File content does not match an allowed image or video");
    }

    void finalizeFeedMedia(checked.filename, checked.kind)
      .then((final) =>
        res.status(201).json({
          url: publicUrl(req, final.filename),
          file: final.filename,
          kind: checked.kind,
          mime: final.mime || checked.mime,
          size: final.size ?? file.size,
        }),
      )
      .catch(() => res.status(500).json({ error: "Upload processing failed" }));
  });
});

const VOICE_MIMES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
]);

const voiceUpload = multer({
  storage: disk,
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (baseMimeAllowed(file.mimetype, VOICE_MIMES)) {
      cb(null, true);
      return;
    }
    cb(new Error("Only audio recordings are allowed"));
  },
});

/** Voice notes for feed posts; recorded webm/ogg/mp4 audio becomes aud-*.m4a. */
router.post("/voice", requireAuth, (req: AuthRequest, res) => {
  voiceUpload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "Voice note too large (max 12MB)" });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : "Upload failed" });
    }
    const file = req.file;
    if (!file) return res.status(400).json({ error: "No file uploaded" });

    const sniffed = sniffUpload(readUploadHead(file.path, 8192));
    // Browsers record audio into webm/mp4 containers, which sniff as video.
    const audioContainer =
      sniffed &&
      (sniffed.kind === "audio" || sniffed.mime === "video/webm" || sniffed.mime === "video/mp4") &&
      claimedMimeMatches(file.mimetype, sniffed);
    if (!sniffed || !audioContainer) {
      return rejectUpload(file.path, res, "File content is not an audio recording");
    }

    void (async () => {
      const ext = sniffed.mime === "video/mp4" ? ".m4a" : sniffed.ext;
      let filename: string;
      if (await videoTranscodingAvailable()) {
        filename = newTranscodedAudioName();
        const sourceName = filename.replace(/\.m4a$/, `.src${ext}`);
        fs.renameSync(file.path, path.join(uploadsDir, sourceName));
        void enqueueTranscode(sourceName, filename);
      } else {
        filename = `voice-${nanoid(12)}${ext}`;
        fs.renameSync(file.path, path.join(uploadsDir, filename));
        await pushToObjectStorage([filename]);
      }
      return res.status(201).json({
        url: publicUrl(req, filename),
        file: filename,
        kind: "audio",
        size: file.size,
      });
    })().catch(() => res.status(500).json({ error: "Upload processing failed" }));
  });
});

/** Multipart upload for chat attachments (images, videos, documents, audio) */
router.post("/chat", requireAuth, (req: AuthRequest, res) => {
  chatUpload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "File too large (max 32MB)" });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : "Upload failed" });
    }

    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    const checked = verifySavedUpload(file, "chat");
    if (!checked.ok) {
      return rejectUpload(file.path, res, "File content does not match an allowed attachment type");
    }

    return res.status(201).json({
      url: `/uploads/${checked.filename}`,
      absoluteUrl: publicUrl(req, checked.filename),
      file: checked.filename,
      name: file.originalname || checked.filename,
      kind: checked.kind,
      mime: checked.mime,
      size: file.size,
    });
  });
});

export default router;
