import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { isDbAvailable } from "./helpers/dbAvailable.js";
import { bearer, registerTestUser } from "./helpers/testUser.js";

const app = createApp();
const dbUp = await isDbAvailable(app);

describe("webrtc ice", () => {
  it("rejects unauthenticated ICE requests", async () => {
    const res = await request(app).get("/api/webrtc/ice");
    expect(res.status).toBe(401);
  });

  it.skipIf(!dbUp)("returns STUN servers for a signed-in user", async () => {
    const session = await registerTestUser(app);
    const res = await request(app).get("/api/webrtc/ice").set(bearer(session.token));
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.iceServers)).toBe(true);
    expect(res.body.iceServers.length).toBeGreaterThanOrEqual(2);
    expect(typeof res.body.turnConfigured).toBe("boolean");
    const stun = res.body.iceServers.find((s: { urls?: string | string[] }) =>
      String(s.urls).includes("stun:"),
    );
    expect(stun).toBeTruthy();
  });
});
