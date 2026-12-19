import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import { seedSampleDataForUser } from "../src/shared/sampleData/seedSampleData.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

type SampleCard = { id?: string; title?: string; isSample?: boolean };

function findSample(items: SampleCard[] | undefined, titlePart: string) {
  return items?.find((item) => String(item.title || "").includes(titlePart));
}

describe.skipIf(!dbUp)("sample board chips", () => {
  const userIds: string[] = [];

  afterEach(async () => {
    for (const userId of userIds.splice(0)) {
      await query(`DELETE FROM jobs WHERE posted_by = $1`, [userId]);
      await query(`DELETE FROM events WHERE organizer_id = $1`, [userId]);
      await query(`DELETE FROM civic_reports WHERE user_id = $1`, [userId]);
      await query(`DELETE FROM local_alerts WHERE author_id = $1`, [userId]);
      await query(`DELETE FROM classifieds WHERE posted_by = $1`, [userId]);
      await query(`DELETE FROM posts WHERE author_id = $1`, [userId]);
      await query(`DELETE FROM circles WHERE sample_owner_id = $1`, [userId]);
    }
  });

  it("marks the viewer's private sample listings and hides them from the public", async () => {
    const viewer = await registerTestUser(app);
    const userId = String(viewer.user.id);
    userIds.push(userId);
    await seedSampleDataForUser(
      userId,
      {
        state: "Andhra Pradesh",
        district: "YSR Kadapa",
        mandal: "Kadapa",
        village: "Test Village",
      },
      { force: true },
    );
    const district = encodeURIComponent("YSR Kadapa");
    const auth = bearer(viewer.token);

    const jobs = await request(app).get(`/api/jobs?district=${district}`).set(auth);
    expect(jobs.status).toBe(200);
    const sampleJob = findSample(jobs.body.jobs, "Sample: shop assistant");
    expect(sampleJob?.isSample).toBe(true);

    const events = await request(app).get(`/api/events?district=${district}`).set(auth);
    expect(events.status).toBe(200);
    const sampleEvent = findSample(events.body.events, "Sample: gram sabha");
    expect(sampleEvent?.isSample).toBe(true);

    const civic = await request(app).get(`/api/civic?district=${district}`).set(auth);
    expect(civic.status).toBe(200);
    const sampleCivic = findSample(civic.body.reports, "Sample: potholes");
    expect(sampleCivic?.isSample).toBe(true);

    const alerts = await request(app).get(`/api/alerts?district=${district}`).set(auth);
    expect(alerts.status).toBe(200);
    const sampleAlert = findSample(alerts.body.alerts, "Sample: water supply");
    expect(sampleAlert?.isSample).toBe(true);

    const classifieds = await request(app).get(`/api/classifieds?district=${district}`).set(auth);
    expect(classifieds.status).toBe(200);
    const sampleListing = findSample(classifieds.body.classifieds, "Sample: used study table");
    expect(sampleListing?.isSample).toBe(true);

    const publicJobs = await request(app).get(`/api/jobs?district=${district}`);
    expect(findSample(publicJobs.body.jobs, "Sample: shop assistant")).toBeUndefined();
    const publicEvents = await request(app).get(`/api/events?district=${district}`);
    expect(findSample(publicEvents.body.events, "Sample: gram sabha")).toBeUndefined();
    const publicCivic = await request(app).get(`/api/civic?district=${district}`);
    expect(findSample(publicCivic.body.reports, "Sample: potholes")).toBeUndefined();
    const publicAlerts = await request(app).get(`/api/alerts?district=${district}`);
    expect(findSample(publicAlerts.body.alerts, "Sample: water supply")).toBeUndefined();
    const publicClassifieds = await request(app).get(`/api/classifieds?district=${district}`);
    expect(findSample(publicClassifieds.body.classifieds, "Sample: used study table")).toBeUndefined();
  });
});
