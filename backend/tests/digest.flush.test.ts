import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { query } from "../src/shared/database/postgres.js";
import {
  enqueueDistrictDigest,
  flushDistrictDigests,
} from "../src/shared/notifications/districtDigest.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe.skipIf(!dbUp)("district digest flush", () => {
  it("claims queued events once under concurrent flush", async () => {
    const district = `gap33-digest-${Date.now()}`;
    await enqueueDistrictDigest({
      district,
      kind: "job",
      title: "Gap33 digest job",
    });
    await enqueueDistrictDigest({
      district,
      kind: "alert",
      title: "Gap33 digest alert",
    });

    const [first, second] = await Promise.all([
      flushDistrictDigests(district),
      flushDistrictDigests(district),
    ]);
    expect(first + second).toBeGreaterThanOrEqual(1);
    expect(first + second).toBeLessThanOrEqual(1);

    const leftover = await query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM district_digest_events WHERE LOWER(district) = LOWER($1)`,
      [district],
    );
    expect(Number(leftover.rows[0]?.n || 0)).toBe(0);

    const again = await flushDistrictDigests(district);
    expect(again).toBe(0);
  });
});
