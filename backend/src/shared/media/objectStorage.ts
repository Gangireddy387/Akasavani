import fs from "fs";
import path from "path";
import type { S3Client } from "@aws-sdk/client-s3";
import { env } from "../../config/env.js";
import { logger } from "../logging/logger.js";
import { uploadFilePath } from "./paths.js";

const CONTENT_TYPES: Record<string, string> = {
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".ogv": "video/ogg",
  ".m4v": "video/mp4",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

let clientPromise: Promise<S3Client> | null = null;

async function client() {
  clientPromise ??= import("@aws-sdk/client-s3").then(
    ({ S3Client: Client }) =>
      new Client({
        region: env.s3.region,
        endpoint: env.s3.endpoint || undefined,
        forcePathStyle: env.s3.forcePathStyle,
        credentials: {
          accessKeyId: env.s3.accessKeyId,
          secretAccessKey: env.s3.secretAccessKey,
        },
      }),
  );
  return clientPromise;
}

export function objectStorageEnabled() {
  return env.s3.configured;
}

function objectKey(name: string) {
  return `uploads/${path.basename(name)}`;
}

export function objectPublicUrl(name: string) {
  return `${env.s3.publicBaseUrl}/${objectKey(name)}`;
}

/**
 * Copy local uploads to the bucket. Local files are removed afterwards unless
 * S3_KEEP_LOCAL=true; failures keep the local copy so /uploads still serves it.
 */
export async function pushToObjectStorage(names: string[]) {
  if (!objectStorageEnabled()) return;
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  const s3 = await client();
  const pushed: string[] = [];
  for (const name of names) {
    const file = uploadFilePath(name);
    if (!fs.existsSync(file)) continue;
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: env.s3.bucket,
          Key: objectKey(name),
          Body: fs.createReadStream(file),
          ContentLength: fs.statSync(file).size,
          ContentType: CONTENT_TYPES[path.extname(name).toLowerCase()] || "application/octet-stream",
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      pushed.push(file);
    } catch (err) {
      logger.warn({ err, name }, "object storage upload failed; keeping local copy");
    }
  }
  if (env.s3.keepLocal) return;
  await Promise.all(pushed.map((file) => fs.promises.rm(file, { force: true }).catch(() => undefined)));
}

export async function deleteFromObjectStorage(names: string[]) {
  if (!objectStorageEnabled() || !names.length) return;
  const { DeleteObjectsCommand } = await import("@aws-sdk/client-s3");
  const s3 = await client();
  for (let i = 0; i < names.length; i += 1000) {
    const batch = names.slice(i, i + 1000);
    try {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket: env.s3.bucket,
          Delete: { Objects: batch.map((name) => ({ Key: objectKey(name) })), Quiet: true },
        }),
      );
    } catch (err) {
      logger.warn({ err, count: batch.length }, "object storage delete failed");
    }
  }
}
