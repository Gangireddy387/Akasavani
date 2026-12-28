import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { uploadFilePath } from "../src/shared/media/paths.js";
import { removeUploads } from "../src/shared/media/removeUploads.js";
import { resolveFfmpeg } from "../src/shared/media/videoPipeline.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);
const ffmpeg = await resolveFfmpeg();

function pathOf(url: string) {
  const parsed = new URL(url, "http://local");
  return `${parsed.pathname}${parsed.search}`;
}

function withSmall(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}size=sm`;
}

async function bigJpegWithGps() {
  return sharp({
    create: { width: 3000, height: 2000, channels: 3, background: { r: 200, g: 90, b: 40 } },
  })
    .jpeg({ quality: 95 })
    .withExif({ IFD0: { Make: "TestCam" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "16/1 18/1 0/1" } })
    .toBuffer();
}

describe.skipIf(!dbUp)("media pipeline", () => {
  it("recompresses photos to WebP, strips metadata and serves a data-saver copy", async () => {
    const user = await registerTestUser(app);
    const jpeg = await bigJpegWithGps();

    const res = await request(app)
      .post("/api/uploads/media")
      .set(bearer(user.token))
      .attach("file", jpeg, { filename: "photo.jpg", contentType: "image/jpeg" });
    expect(res.status).toBe(201);
    expect(res.body.file).toMatch(/^img-[A-Za-z0-9_-]+\.webp$/);
    expect(res.body.mime).toBe("image/webp");
    expect(res.body.size).toBeLessThan(jpeg.length);

    const full = await request(app).get(pathOf(res.body.url)).buffer(true);
    expect(full.status).toBe(200);
    expect(full.headers["content-type"]).toContain("image/webp");
    const meta = await sharp(full.body as Buffer).metadata();
    expect(Math.max(meta.width || 0, meta.height || 0)).toBeLessThanOrEqual(1600);
    expect(meta.exif).toBeUndefined();

    const small = await request(app).get(withSmall(pathOf(res.body.url))).buffer(true);
    expect(small.status).toBe(200);
    const smallMeta = await sharp(small.body as Buffer).metadata();
    expect(Math.max(smallMeta.width || 0, smallMeta.height || 0)).toBeLessThanOrEqual(640);

    await removeUploads([res.body.file]);
    expect(fs.existsSync(uploadFilePath(res.body.file))).toBe(false);
    expect(fs.existsSync(uploadFilePath(res.body.file.replace(".webp", ".sm.webp")))).toBe(false);
  });

  it("recompresses legacy data-URL posters", async () => {
    const user = await registerTestUser(app);
    const png = await sharp({
      create: { width: 900, height: 600, channels: 3, background: { r: 10, g: 120, b: 200 } },
    })
      .png()
      .toBuffer();
    const res = await request(app)
      .post("/api/uploads")
      .set(bearer(user.token))
      .send({ dataUrl: `data:image/png;base64,${png.toString("base64")}`, filename: "poster" });
    expect(res.status).toBe(201);
    expect(res.body.file).toMatch(/^img-.+\.webp$/);
    await removeUploads([res.body.file]);
  });

  it("returns 404 for unknown and unsafe upload names", async () => {
    expect((await request(app).get("/uploads/img-missing.webp")).status).toBe(404);
    expect((await request(app).get("/uploads/..%2Fsecret")).status).toBeGreaterThanOrEqual(400);
  });

  it.skipIf(!ffmpeg)(
    "turns a recorded webm voice note into AAC .m4a and rejects non-audio",
    async () => {
      const src = path.join(os.tmpdir(), `akasavani-voice-${Date.now()}.webm`);
      const made = spawnSync(ffmpeg!, [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
        "-c:a", "libopus", src,
      ]);
      expect(made.status).toBe(0);

      const user = await registerTestUser(app);
      const res = await request(app)
        .post("/api/uploads/voice")
        .set(bearer(user.token))
        .attach("file", fs.readFileSync(src), {
          filename: "voice.webm",
          contentType: "audio/webm;codecs=opus",
        });
      fs.rmSync(src, { force: true });
      expect(res.status).toBe(201);
      expect(res.body.file).toMatch(/^aud-[A-Za-z0-9_-]+\.m4a$/);
      expect(res.body.kind).toBe("audio");
      expect((await request(app).get(pathOf(res.body.url))).status).toBe(200);

      const final = uploadFilePath(res.body.file);
      const deadline = Date.now() + 30_000;
      while (!fs.existsSync(final) && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 200));
      }
      const probe = spawnSync(ffmpeg!, ["-hide_banner", "-i", final], { encoding: "utf8" });
      expect(probe.stderr).toMatch(/Audio: aac/);
      await removeUploads([res.body.file]);

      const png = await sharp({
        create: { width: 10, height: 10, channels: 3, background: { r: 0, g: 0, b: 0 } },
      })
        .png()
        .toBuffer();
      const bad = await request(app)
        .post("/api/uploads/voice")
        .set(bearer(user.token))
        .attach("file", png, { filename: "voice.webm", contentType: "audio/webm" });
      expect(bad.status).toBe(400);
    },
    60_000,
  );

  it.skipIf(!ffmpeg)(
    "serves the original video immediately and swaps in a faststart MP4",
    async () => {
      const src = path.join(os.tmpdir(), `akasavani-test-${Date.now()}.webm`);
      const made = spawnSync(ffmpeg!, [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "testsrc=size=1920x1080:rate=24:duration=1",
        "-c:v", "libvpx-vp9", "-b:v", "2M", src,
      ]);
      expect(made.status).toBe(0);

      const user = await registerTestUser(app);
      const res = await request(app)
        .post("/api/uploads/media")
        .set(bearer(user.token))
        .attach("file", fs.readFileSync(src), { filename: "clip.webm", contentType: "video/webm" });
      fs.rmSync(src, { force: true });
      expect(res.status).toBe(201);
      expect(res.body.file).toMatch(/^vid-[A-Za-z0-9_-]+\.mp4$/);
      expect(res.body.kind).toBe("video");

      const early = await request(app).get(pathOf(res.body.url));
      expect(early.status).toBe(200);

      const final = uploadFilePath(res.body.file);
      const deadline = Date.now() + 60_000;
      while (!fs.existsSync(final) && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(fs.existsSync(final)).toBe(true);

      const probe = spawnSync(ffmpeg!, ["-hide_banner", "-i", final], { encoding: "utf8" });
      expect(probe.stderr).toMatch(/Video: h264/);
      expect(probe.stderr).toMatch(/1280x720/);

      const served = await request(app).get(pathOf(res.body.url));
      expect(served.status).toBe(200);
      expect(served.headers["content-type"]).toContain("video/mp4");

      await removeUploads([res.body.file]);
      expect(fs.existsSync(final)).toBe(false);
    },
    90_000,
  );
});
