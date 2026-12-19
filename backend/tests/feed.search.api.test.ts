import { describe, expect, it } from "vitest";
import { nanoid } from "nanoid";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("feed search and mix-in ids", () => {
  it("filters posts by q and keeps mix-in hrefs pointed at the item", async () => {
    const viewer = await registerTestUser(app);
    await setUserRole(String(viewer.user.id), "reporter");
    const matchId = nanoid();
    const otherId = nanoid();
    const jobId = nanoid();
    const needle = `gap26-${nanoid()}`;

    await query(
      `INSERT INTO posts
        (id, author_id, type, title, body, state, district, mandal, village, language, verified_local)
       VALUES
        ($1,$2,'general',$3,'Match body','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village','en',true),
        ($4,$2,'general','Unrelated kadapa note','Other body','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village','en',true)`,
      [matchId, String(viewer.user.id), `${needle} market notice`, otherId],
    );
    await query(
      `INSERT INTO jobs
        (id, title, company, description, status, state, district, mandal, village, posted_by)
       VALUES ($1,$2,'Kadapa Mills','Need a helper for the mill floor','approved','Andhra Pradesh','YSR Kadapa','Kadapa','Test Village',$3)`,
      [jobId, `${needle} mill helper`, String(viewer.user.id)],
    );

    const found = await request(app)
      .get(`/api/posts?district=YSR%20Kadapa&q=${encodeURIComponent(needle)}`)
      .set(bearer(viewer.token));
    expect(found.status).toBe(200);
    const titles = (found.body.posts as Array<{ id: string; title: string; href?: string }>).map(
      (p) => p.title,
    );
    expect(titles.some((title) => title.includes(needle))).toBe(true);
    expect(titles).not.toContain("Unrelated kadapa note");

    const jobCard = (
      found.body.posts as Array<{ id: string; href?: string; sourceModule?: string }>
    ).find((p) => p.id === `job:${jobId}`);
    expect(jobCard?.sourceModule).toBe("job");
    expect(jobCard?.href).toBe(`/app/jobs?id=${encodeURIComponent(jobId)}`);

    await query(`DELETE FROM posts WHERE id = ANY($1::text[])`, [[matchId, otherId]]);
    await query(`DELETE FROM jobs WHERE id = $1`, [jobId]);
  });
});
