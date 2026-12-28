import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export const uploadsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../data/uploads",
);

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

export const SAFE_UPLOAD_NAME = /^[A-Za-z0-9._-]+$/;

/** Recompressed photos: img-<id>.webp with a data-saver twin img-<id>.sm.webp */
const OPTIMIZED_IMAGE = /^(img-[A-Za-z0-9_-]+)\.webp$/;
/**
 * Transcoded media: vid-<id>.mp4 / aud-<id>.m4a, with the upload kept as
 * <stem>.src.<ext> until the background transcode finishes.
 */
const TRANSCODED = /^((?:vid|aud)-[A-Za-z0-9_-]+)\.(?:mp4|m4a)$/;
export const TRANSCODE_SOURCE_EXTS = [
  ".mp4", ".webm", ".mov", ".ogv", ".m4v", ".ogg", ".mp3", ".wav", ".m4a",
] as const;

export function uploadFilePath(name: string) {
  return path.join(uploadsDir, path.basename(name));
}

export function smallVariantName(name: string): string | null {
  const match = OPTIMIZED_IMAGE.exec(name);
  return match ? `${match[1]}.sm.webp` : null;
}

export function transcodeSourceStem(name: string): string | null {
  const match = TRANSCODED.exec(name);
  return match ? `${match[1]}.src` : null;
}

/** Local pending source for a not-yet-transcoded upload, if any. */
export function pendingTranscodeSource(name: string): string | null {
  const stem = transcodeSourceStem(name);
  if (!stem) return null;
  for (const ext of TRANSCODE_SOURCE_EXTS) {
    const candidate = `${stem}${ext}`;
    if (fs.existsSync(uploadFilePath(candidate))) return candidate;
  }
  return null;
}

/** Every stored file that belongs to one public upload name. */
export function relatedUploadNames(name: string): string[] {
  const names = [name];
  const small = smallVariantName(name);
  if (small) names.push(small);
  const stem = transcodeSourceStem(name);
  if (stem) for (const ext of TRANSCODE_SOURCE_EXTS) names.push(`${stem}${ext}`);
  return names;
}
