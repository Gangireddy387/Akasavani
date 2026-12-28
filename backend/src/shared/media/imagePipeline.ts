import fs from "fs";
import { nanoid } from "nanoid";
import sharp from "sharp";
import { env } from "../../config/env.js";
import { logger } from "../logging/logger.js";
import { smallVariantName, uploadFilePath } from "./paths.js";

export type OptimizedImage = { filename: string; size: number; width: number; height: number };

/**
 * Re-encode a photo as WebP: EXIF orientation applied, metadata (GPS) stripped,
 * longest edge capped, plus a small data-saver variant. Returns null when the
 * input cannot be decoded so callers can keep the original bytes.
 */
export async function optimizeImage(input: Buffer | string): Promise<OptimizedImage | null> {
  const id = nanoid(12);
  const filename = `img-${id}.webp`;
  const small = smallVariantName(filename)!;
  try {
    const base = sharp(input, { failOn: "error", limitInputPixels: 80_000_000 }).rotate();
    const full = await base
      .clone()
      .resize(env.media.imageMaxPx, env.media.imageMaxPx, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: env.media.imageQuality, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base
      .clone()
      .resize(env.media.smallMaxPx, env.media.smallMaxPx, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 60, effort: 4 })
      .toBuffer();
    fs.writeFileSync(uploadFilePath(filename), full.data);
    fs.writeFileSync(uploadFilePath(small), thumb);
    return { filename, size: full.info.size, width: full.info.width, height: full.info.height };
  } catch (err) {
    logger.warn({ err }, "image optimisation failed; storing original");
    return null;
  }
}
