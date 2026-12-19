import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser, setUserRole } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("jobs apply API", () => {
  it("lets a citizen apply to an approved job and lets the poster see it", async () => {
    const poster = await registerTestUser(app);
    const applicant = await registerTestUser(app);
    await setUserRole(String(poster.user.id), "admin");

    const created = await request(app)
      .post("/api/jobs")
      .set(bearer(poster.token))
      .send({
        title: "Vitest shop helper",
        company: "Local Mart",
        description: "Need a helper for evening shifts at the shop.",
      });
    expect(created.status).toBe(201);
    const jobId = String(created.body.job?.id);
    expect(jobId.length).toBeGreaterThan(0);

    const apply = await request(app)
      .post(`/api/jobs/${jobId}/apply`)
      .set(bearer(applicant.token))
      .send({ note: "I can start this week" });
    expect(apply.status).toBe(201);

    const again = await request(app)
      .post(`/api/jobs/${jobId}/apply`)
      .set(bearer(applicant.token))
      .send({});
    expect(again.status).toBe(409);

    const apps = await request(app)
      .get(`/api/jobs/${jobId}/applications`)
      .set(bearer(poster.token));
    expect(apps.status).toBe(200);
    expect(apps.body.applications?.length).toBe(1);

    await query(`DELETE FROM jobs WHERE id = $1`, [jobId]);
  });
});
