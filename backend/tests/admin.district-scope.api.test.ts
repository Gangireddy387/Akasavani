import { nanoid } from "nanoid";
import { afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

const userIds: string[] = [];
const postIds: string[] = [];

async function user(district?: string) {
  const session = await registerTestUser(
    app,
    district ? { district, mandal: district } : undefined,
  );
  userIds.push(String(session.user.id));
  return session;
}

async function reportedPost(authorId: string, district: string) {
  const id = nanoid();
  postIds.push(id);
  await query(
    `INSERT INTO posts
      (id, author_id, type, title, body, state, district, mandal, village, language, verified_local, report_count)
     VALUES ($1,$2,'general',$3,'Scope body','Andhra Pradesh',$4,$4,'Test Village','en',true,1)`,
    [id, authorId, `Scope ${district} ${id}`, district],
  );
  return id;
}

afterAll(async () => {
  if (!dbUp) return;
  await query(`DELETE FROM posts WHERE id = ANY($1::text[])`, [postIds]);
  await query(`DELETE FROM users WHERE id = ANY($1::text[])`, [userIds]);
});

describe.skipIf(!dbUp)("admin district scope", () => {
  it("lists and moderates users only in the admin's own district", async () => {
    const admin = await user();
    await setUserRole(String(admin.user.id), "admin");
    const local = await user();
    const outside = await user("Anantapur");

    const listLocal = await request(app)
      .get("/api/admin/users")
      .query({ q: String(local.user.email) })
      .set(bearer(admin.token));
    expect(listLocal.status).toBe(200);
    expect(listLocal.body.users.map((u: { id: string }) => u.id)).toContain(local.user.id);

    const listOutside = await request(app)
      .get("/api/admin/users")
      .query({ q: String(outside.user.email) })
      .set(bearer(admin.token));
    expect(listOutside.status).toBe(200);
    expect(listOutside.body.users).toHaveLength(0);

    const banOutside = await request(app)
      .patch(`/api/admin/users/${outside.user.id}/ban`)
      .set(bearer(admin.token))
      .send({ banned: true });
    expect(banOutside.status).toBe(403);
    const stillActive = await query(`SELECT banned FROM users WHERE id = $1`, [outside.user.id]);
    expect(Boolean(stillActive.rows[0].banned)).toBe(false);

    const roleOutside = await request(app)
      .patch(`/api/admin/users/${outside.user.id}/role`)
      .set(bearer(admin.token))
      .send({ role: "reporter" });
    expect(roleOutside.status).toBe(403);

    const banLocal = await request(app)
      .patch(`/api/admin/users/${local.user.id}/ban`)
      .set(bearer(admin.token))
      .send({ banned: true });
    expect(banLocal.status).toBe(200);
  });

  it("cannot create accounts outside the admin's district", async () => {
    const admin = await user();
    await setUserRole(String(admin.user.id), "admin");
    const email = `vitest-scope-${nanoid(8)}@akasavani.test`;
    const created = await request(app)
      .post("/api/admin/reporters")
      .set(bearer(admin.token))
      .send({ name: "Scope Reporter", email, password: "testpass123", district: "Anantapur" });
    expect(created.status).toBe(403);
    const exists = await query(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
    expect(exists.rowCount).toBe(0);
  });

  it("sees and hides reported posts only in its district; super admin sees all", async () => {
    const admin = await user();
    await setUserRole(String(admin.user.id), "admin");
    const superAdmin = await user("Anantapur");
    await setUserRole(String(superAdmin.user.id), "super_admin");
    const author = await user();
    const localPost = await reportedPost(String(author.user.id), "YSR Kadapa");
    const outsidePost = await reportedPost(String(author.user.id), "Anantapur");

    const adminReports = await request(app)
      .get("/api/admin/reports")
      .query({ limit: 100 })
      .set(bearer(admin.token));
    expect(adminReports.status).toBe(200);
    const adminIds = adminReports.body.reports.map((r: { postId: string }) => r.postId);
    expect(adminIds).toContain(localPost);
    expect(adminIds).not.toContain(outsidePost);
    expect(
      adminReports.body.reports.every(
        (r: { district: string }) => r.district.trim().toLowerCase() === "ysr kadapa",
      ),
    ).toBe(true);

    const hideOutside = await request(app)
      .post(`/api/admin/posts/${outsidePost}/hide`)
      .set(bearer(admin.token))
      .send({ hidden: true });
    expect(hideOutside.status).toBe(403);

    const deleteOutside = await request(app)
      .delete(`/api/posts/${outsidePost}`)
      .set(bearer(admin.token));
    expect(deleteOutside.status).toBe(403);

    const hideLocal = await request(app)
      .post(`/api/admin/posts/${localPost}/hide`)
      .set(bearer(admin.token))
      .send({ hidden: true });
    expect(hideLocal.status).toBe(200);

    const superReports = await request(app)
      .get("/api/admin/reports")
      .query({ limit: 100 })
      .set(bearer(superAdmin.token));
    expect(superReports.status).toBe(200);
    const superIds = superReports.body.reports.map((r: { postId: string }) => r.postId);
    expect(superIds).toContain(localPost);
    expect(superIds).toContain(outsidePost);

    const superHide = await request(app)
      .post(`/api/admin/posts/${outsidePost}/hide`)
      .set(bearer(superAdmin.token))
      .send({ hidden: true });
    expect(superHide.status).toBe(200);
  });
});
