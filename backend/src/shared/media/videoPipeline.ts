import { spawn, spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { nanoid } from "nanoid";
import { env } from "../../config/env.js";
import { logger } from "../logging/logger.js";
import { pushToObjectStorage } from "./objectStorage.js";
import { uploadFilePath, uploadsDir } from "./paths.js";

const TRANSCODE_TIMEOUT_MS = 10 * 60 * 1000;

let ffmpegResolved: Promise<string | null> | null = null;

function runs(bin: string) {
  try {
    return spawnSync(bin, ["-version"], { stdio: "ignore", timeout: 10_000 }).status === 0;
  } catch {
    return false;
  }
}

/** FFMPEG_PATH, then the bundled ffmpeg-static binary, then ffmpeg on PATH. */
export function resolveFfmpeg(): Promise<string | null> {
  ffmpegResolved ??= (async () => {
    if (!env.media.videoTranscode) return null;
    if (env.media.ffmpegPath) return runs(env.media.ffmpegPath) ? env.media.ffmpegPath : null;
    try {
      const bundled = (await import("ffmpeg-static")).default as unknown as string | null;
      if (bundled && fs.existsSync(bundled) && runs(bundled)) return bundled;
    } catch {
      /* optional dependency missing */
    }
    if (runs("ffmpeg")) return "ffmpeg";
    logger.warn("ffmpeg not found; uploaded videos are stored without transcoding");
    return null;
  })();
  return ffmpegResolved;
}

export async function videoTranscodingAvailable() {
  return Boolean(await resolveFfmpeg());
}

/** New public name for a video whose source will be transcoded in the background. */
export function newTranscodedVideoName() {
  return `vid-${nanoid(12)}.mp4`;
}

/** New public name for a voice note (AAC in .m4a plays on every phone browser). */
export function newTranscodedAudioName() {
  return `aud-${nanoid(12)}.m4a`;
}

function videoArgs(input: string, output: string) {
  const max = env.media.videoMaxPx;
  return [
    "-i", input,
    "-map", "0:v:0",
    "-map", "0:a:0?",
    "-vf", `scale='min(${max},iw)':'min(${max},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", String(env.media.videoCrf),
    "-profile:v", "main",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-b:a", "96k",
    "-ac", "2",
    "-movflags", "+faststart",
    "-max_muxing_queue_size", "1024",
    output,
  ];
}

function audioArgs(input: string, output: string) {
  return [
    "-i", input,
    "-vn",
    "-map", "0:a:0",
    "-c:a", "aac",
    "-b:a", "64k",
    "-ac", "1",
    "-movflags", "+faststart",
    "-f", "ipod",
    output,
  ];
}

function transcode(bin: string, input: string, output: string, kind: "video" | "audio") {
  const args = [
    "-hide_banner",
    "-loglevel", "error",
    "-y",
    ...(kind === "audio" ? audioArgs(input, output) : videoArgs(input, output)),
  ];
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    proc.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2000);
    });
    const timer = setTimeout(() => proc.kill("SIGKILL"), TRANSCODE_TIMEOUT_MS);
    proc.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with ${code}: ${stderr.trim()}`));
    });
  });
}

let queue: Promise<void> = Promise.resolve();
const queued = new Set<string>();

async function processMedia(sourceName: string, finalName: string) {
  const bin = await resolveFfmpeg();
  const source = uploadFilePath(sourceName);
  if (!bin || !fs.existsSync(source)) return;
  const kind = finalName.endsWith(".m4a") ? "audio" : "video";
  const finalExt = path.extname(finalName).toLowerCase();
  const tmp = uploadFilePath(`${finalName}.part${finalExt}`);
  try {
    await transcode(bin, source, tmp, kind);
    const sourceSize = fs.statSync(source).size;
    const outSize = fs.statSync(tmp).size;
    // An already-efficient file in the target format is kept as-is rather than grown.
    if (outSize >= sourceSize && path.extname(sourceName).toLowerCase() === finalExt) {
      fs.rmSync(tmp, { force: true });
      fs.renameSync(source, uploadFilePath(finalName));
    } else {
      fs.renameSync(tmp, uploadFilePath(finalName));
      fs.rmSync(source, { force: true });
    }
    logger.info({ finalName, sourceSize, outSize }, `${kind} transcoded`);
    await pushToObjectStorage([finalName]);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    logger.warn({ err, sourceName }, `${kind} transcode failed; serving original upload`);
  }
}

/** Queue a background transcode (one at a time to protect the API host). */
export function enqueueTranscode(sourceName: string, finalName: string) {
  if (queued.has(finalName)) return queue;
  queued.add(finalName);
  queue = queue
    .then(() => processMedia(sourceName, finalName))
    .finally(() => queued.delete(finalName));
  return queue;
}

/** Re-queue sources left behind by a restart mid-transcode. */
export async function resumePendingTranscodes() {
  if (!(await videoTranscodingAvailable())) return;
  let entries: string[] = [];
  try {
    entries = fs.readdirSync(uploadsDir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (/\.part\.(mp4|m4a)$/.test(name)) {
      fs.rmSync(uploadFilePath(name), { force: true });
      continue;
    }
    const match = /^((vid|aud)-[A-Za-z0-9_-]+)\.src\.[a-z0-9]+$/i.exec(name);
    if (match) void enqueueTranscode(name, `${match[1]}${match[2] === "aud" ? ".m4a" : ".mp4"}`);
  }
}
