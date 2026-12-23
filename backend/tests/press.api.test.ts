import fs from "fs";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { getIdPhotoFile, pressIdDir } from "../src/modules/press/press.service.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const fields = {
  organisation: "Local News",
  designation: "Reporter",
  pressId: "AP-1",
  coverageArea: "Tenali",
  experienceYears: 0,
};

describe.skipIf(!dbUp)("press details", () => {
  const reporters: string[] = [];

  async function person(role: string) {
    const session = await registerTestUser(app);
    const id = String(session.user.id);
    if (role !== "citizen") await setUserRole(id, role);
    if (role === "reporter") reporters.push(id);
    return { id, auth: bearer(session.token) };
  }

  const upload = (auth: { Authorization: string }, body: Buffer, filename = "id.png") =>
    request(app)
      .put("/api/press/me/id-photo")
      .set(auth)
      .attach("file", body, { filename, contentType: "image/png" });

  afterAll(async () => {
    for (const id of reporters) {
      const file = await getIdPhotoFile(id);
      if (file) fs.rmSync(path.join(pressIdDir, file), { force: true });
    }
  });

  it("needs a signed-in user", async () => {
    expect((await request(app).get("/api/press/me")).status).toBe(401);
    expect((await request(app).get("/api/admin/users/x/press-id-photo")).status).toBe(401);
  });

  it("refuses citizens and lets people who asked to be reporters save", async () => {
    const { id, auth } = await person("citizen");
    expect((await request(app).put("/api/press/me").set(auth).send(fields)).status).toBe(403);
    expect((await upload(auth, PNG)).status).toBe(403);

    await query(
      `UPDATE users SET requested_role = 'reporter', role_status = 'pending' WHERE id = $1`,
      [id],
    );
    const res = await request(app).put("/api/press/me").set(auth).send(fields);
    expect(res.status).toBe(200);
    expect(res.body.press).toEqual({ ...fields, hasIdPhoto: false });
  });

  it("rejects a file that is not an image, whatever it claims to be", async () => {
    const { auth } = await person("reporter");
    expect((await upload(auth, Buffer.from("<script>alert(1)</script>"))).status).toBe(400);
  });

  it("shows the ID photo to admins only, and logs the view", async () => {
    const reporter = await person("reporter");
    const other = await person("reporter");
    const admin = await person("admin");
    await request(app).put("/api/press/me").set(reporter.auth).send(fields);
    const uploaded = await upload(reporter.auth, PNG);
    expect(uploaded.status).toBe(200);
    expect(uploaded.body.press).toEqual({ ...fields, hasIdPhoto: true });

    const file = String(await getIdPhotoFile(reporter.id));
    expect(JSON.stringify(uploaded.body)).not.toContain(file);
    expect((await request(app).get(`/uploads/${file}`)).status).not.toBe(200);

    const url = `/api/admin/users/${reporter.id}/press-id-photo`;
    expect((await request(app).get(url).set(other.auth)).status).toBe(403);
    expect((await request(app).get(url).set(reporter.auth)).status).toBe(403);

    const seen = await request(app).get(url).set(admin.auth);
    expect(seen.status).toBe(200);
    expect(seen.headers["cache-control"]).toContain("no-store");
    expect(Buffer.compare(seen.body, PNG)).toBe(0);
    const log = await query(
      `SELECT 1 FROM audit_events WHERE action = 'user.press_id.view' AND entity_id = $1 AND actor_id = $2`,
      [reporter.id, admin.id],
    );
    expect(log.rowCount).toBe(1);

    const list = await request(app).get("/api/admin/users?role=reporter&limit=100").set(admin.auth);
    const listed = list.body.users.find((u: { id: string }) => u.id === reporter.id);
    expect(listed.press).toEqual({ ...fields, hasIdPhoto: true });
  });

  it("deletes the old file when a photo is replaced or removed", async () => {
    const { id, auth } = await person("reporter");
    await upload(auth, PNG);
    const first = String(await getIdPhotoFile(id));
    await upload(auth, PNG);
    const second = String(await getIdPhotoFile(id));
    expect(second).not.toBe(first);
    expect(fs.existsSync(path.join(pressIdDir, first))).toBe(false);

    const removed = await request(app).delete("/api/press/me/id-photo").set(auth);
    expect(removed.body.press.hasIdPhoto).toBe(false);
    expect(fs.existsSync(path.join(pressIdDir, second))).toBe(false);
  });
});
