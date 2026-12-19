import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import {
  isPrivateAddress,
  RADIO_CHANNEL_ID_RE,
} from "../src/modules/radio/radio.stream.js";

const app = createApp();

describe("radio stream proxy", () => {
  it("accepts Radio Garden channel ids", () => {
    expect(RADIO_CHANNEL_ID_RE.test("DZHE2vnX")).toBe(true);
    expect(RADIO_CHANNEL_ID_RE.test("_Yfwkk0Y")).toBe(true);
    expect(RADIO_CHANNEL_ID_RE.test("-KAIAb-H")).toBe(true);
    expect(RADIO_CHANNEL_ID_RE.test("qI-zc6oV")).toBe(true);
  });

  it("rejects unsafe channel ids and private hosts", () => {
    expect(RADIO_CHANNEL_ID_RE.test("../etc")).toBe(false);
    expect(RADIO_CHANNEL_ID_RE.test("ab")).toBe(false);
    expect(isPrivateAddress("127.0.0.1")).toBe(true);
    expect(isPrivateAddress("10.0.0.8")).toBe(true);
    expect(isPrivateAddress("192.168.1.20")).toBe(true);
    expect(isPrivateAddress("169.254.1.1")).toBe(true);
    expect(isPrivateAddress("::1")).toBe(true);
    expect(isPrivateAddress("173.203.133.187")).toBe(false);
  });

  it("GET /api/radio/listen/:id rejects invalid ids without fetching upstream", async () => {
    const res = await request(app).get("/api/radio/listen/no");
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/invalid station/i);
  });
});
