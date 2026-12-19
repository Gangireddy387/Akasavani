import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const HTML = Buffer.from("<html><body>not an image</body></html>");

describe.skipIf(!dbUp)("uploads magic-byte API", () => {
  it("accepts a real PNG and rejects HTML uploaded as image/jpeg", async () => {
    const user = await registerTestUser(app);

    const ok = await request(app)
      .post("/api/uploads/media")
      .set(bearer(user.token))
      .attach("file", PNG, { filename: "photo.png", contentType: "image/png" });
    expect(ok.status).toBe(201);
    expect(String(ok.body.file || "")).toMatch(/\.png$/);
    expect(ok.body.mime).toBe("image/png");

    const spoof = await request(app)
      .post("/api/uploads/media")
      .set(bearer(user.token))
      .attach("file", HTML, { filename: "photo.jpg", contentType: "image/jpeg" });
    expect(spoof.status).toBe(400);

    const mismatch = await request(app)
      .post("/api/uploads/media")
      .set(bearer(user.token))
      .attach("file", PNG, { filename: "photo.jpg", contentType: "image/jpeg" });
    expect(mismatch.status).toBe(400);

    const dataUrl = `data:image/jpeg;base64,${JPEG.toString("base64")}`;
    const poster = await request(app)
      .post("/api/uploads")
      .set(bearer(user.token))
      .send({ dataUrl, filename: "poster" });
    expect(poster.status).toBe(201);

    const badPoster = await request(app)
      .post("/api/uploads")
      .set(bearer(user.token))
      .send({
        dataUrl: `data:image/jpeg;base64,${HTML.toString("base64")}`,
        filename: "poster",
      });
    expect(badPoster.status).toBe(400);
  });
});
