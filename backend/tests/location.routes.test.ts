import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";

const app = createApp();

describe("location search", () => {
  it("rejects a too-short place query", async () => {
    const res = await request(app).get("/api/location/search?q=a");
    expect(res.status).toBe(400);
  });

  it("rejects reverse lookup without coordinates", async () => {
    const res = await request(app).get("/api/location/reverse");
    expect(res.status).toBe(400);
  });
});
