import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const app = createApp();

describe("health routes", () => {
  it("GET /api/health/live returns ok without DB", async () => {
    const res = await request(app).get("/api/health/live");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe("akasavani-backend");
    expect(typeof res.body.uptimeSec).toBe("number");
    expect(String(res.headers["content-security-policy"] || "")).toMatch(/default-src 'none'/);
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("GET /api/health reports db check shape", async () => {
    const res = await request(app).get("/api/health");
    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty("checks");
    expect(res.body.checks).toHaveProperty("db");
    expect(res.body.checks).toHaveProperty("redis");
  });

  it("GET /api/health/metrics returns uptime and memory", async () => {
    const res = await request(app).get("/api/health/metrics");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(typeof res.body.uptimeSec).toBe("number");
    expect(res.body.memory).toHaveProperty("heapUsedBytes");
  });
});
