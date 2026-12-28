import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { normalizeMandiRows } from "../src/modules/local/mandi.service.js";
import { TtlCache, UpstreamError } from "../src/modules/local/ttlCache.js";
import { geoNameCandidates, pickGeoResult } from "../src/modules/local/weather.service.js";

const app = createApp();
const realFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubUpstream(handler: (url: URL) => Response) {
  const calls: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.hostname === "127.0.0.1" || url.hostname === "localhost") return realFetch(input, init);
      calls.push(url);
      return handler(url);
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("upstream cache", () => {
  it("does not retry a failing upstream during the cool-down", async () => {
    const cache = new TtlCache<number>(60_000, 10, 60_000);
    const load = vi.fn(async () => {
      throw new UpstreamError("upstream 429");
    });
    await expect(cache.get("k", load)).rejects.toThrow("429");
    await expect(cache.get("k", load)).rejects.toThrow("429");
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("local weather", () => {
  it("geocodes the district inside its state and returns a 3-day outlook", async () => {
    const district = `Weatherpur${Date.now()}`;
    const calls = stubUpstream((url) => {
      if (url.hostname.startsWith("geocoding")) {
        return jsonResponse({
          results: [
            { name: district, admin1: "Telangana", latitude: 17.9, longitude: 79.6, feature_code: "PPL" },
            { name: district, admin1: "Andhra Pradesh", latitude: 16.3, longitude: 80.45, feature_code: "PPL" },
          ],
        });
      }
      return jsonResponse({
        current: {
          time: "2026-12-28T14:00",
          temperature_2m: 30.4,
          relative_humidity_2m: 46,
          apparent_temperature: 32.6,
          precipitation: 0,
          weather_code: 1,
          wind_speed_10m: 4.5,
        },
        daily: {
          time: ["2026-12-28", "2026-12-29", "2026-12-30"],
          weather_code: [3, 61, 95],
          temperature_2m_max: [30.5, 30.8, 31],
          temperature_2m_min: [21.5, 23, 22.4],
          precipitation_probability_max: [19, 94, 60],
        },
      });
    });

    const res = await request(app)
      .get("/api/local/weather")
      .query({ district, state: "Andhra Pradesh" });

    expect(res.status).toBe(200);
    expect(res.body.weather.place).toMatchObject({ state: "Andhra Pradesh", lat: 16.3 });
    expect(res.body.weather.current).toMatchObject({ tempC: 30.4, code: 1 });
    expect(res.body.weather.daily).toHaveLength(3);
    expect(res.body.weather.daily[1]).toMatchObject({ code: 61, rainChance: 94 });
    expect(calls.find((u) => u.hostname === "api.open-meteo.com")?.searchParams.get("latitude")).toBe("16.3");

    const again = await request(app).get("/api/local/weather").query({ district, state: "Andhra Pradesh" });
    expect(again.status).toBe(200);
    expect(calls).toHaveLength(2);
  });

  it("requires a district and reports unknown places and upstream failures", async () => {
    expect((await request(app).get("/api/local/weather")).status).toBe(400);

    stubUpstream(() => jsonResponse({}));
    const missing = await request(app).get("/api/local/weather").query({ district: `Nowhere${Date.now()}` });
    expect(missing.status).toBe(404);

    stubUpstream(() => jsonResponse({ error: "down" }, 503));
    const down = await request(app).get("/api/local/weather").query({ district: `Downtown${Date.now()}` });
    expect(down.status).toBe(502);
  });

  it("prefers a populated place in the requested state", () => {
    const pick = pickGeoResult(
      [
        { name: "Guntur", admin1: "Telangana", latitude: 1, longitude: 1, feature_code: "PPL" },
        { name: "Guntur", admin1: "Andhra Pradesh", latitude: 2, longitude: 2, feature_code: "STM" },
        { name: "Guntur", admin1: "Andhra Pradesh", latitude: 3, longitude: 3, feature_code: "PPLA2" },
      ],
      "andhra pradesh",
    );
    expect(pick?.latitude).toBe(3);
  });

  it("tries the village, mandal and district pieces when the district name is unknown", () => {
    expect(geoNameCandidates("Medchal-Malkajgiri", ["Hyderabad", "Kapra mandal"])).toEqual([
      "Medchal-Malkajgiri",
      "Hyderabad",
      "Kapra",
      "Medchal",
      "Malkajgiri",
    ]);
    expect(geoNameCandidates("Bengaluru Urban")).toEqual(["Bengaluru Urban", "Bengaluru"]);
  });

  it("prefers the reader's district and rejects other states for fallback names", () => {
    const results = [
      { name: "Kapra", admin1: "Telangana", admin2: "Warangal", latitude: 1, longitude: 1, feature_code: "PPL" },
      { name: "Kapra", admin1: "Telangana", admin2: "Medchal Malkajgiri", latitude: 2, longitude: 2, feature_code: "PPL" },
    ];
    expect(pickGeoResult(results, "Telangana", { district: "Medchal-Malkajgiri" })?.latitude).toBe(2);
    expect(pickGeoResult(results, "Bihar", { strictState: true })).toBeNull();
  });
});

describe("local mandi prices", () => {
  it("returns district prices and falls back to the state when the district has none", async () => {
    const district = `Mandipur${Date.now()}`;
    const calls = stubUpstream((url) => {
      if (url.searchParams.get("filters[district]")) return jsonResponse({ records: [] });
      return jsonResponse({
        records: [
          {
            state: "Andhra Pradesh",
            district: "Prakasam",
            market: "Santhamaguluru  APMC",
            commodity: "Paddy",
            variety: "B P T",
            arrival_date: "28/12/2026",
            min_price: 2800,
            max_price: 2880,
            modal_price: 2850,
          },
        ],
      });
    });

    const res = await request(app).get("/api/local/mandi").query({ district, state: "Andhra Pradesh" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ configured: true, scope: "state" });
    expect(res.body.records[0]).toMatchObject({
      market: "Santhamaguluru APMC",
      commodity: "Paddy",
      modalPrice: 2850,
      arrivalDate: "2026-12-28",
    });
    expect(calls[0].searchParams.get("filters[district]")).toBe(district);
    expect(calls[0].searchParams.get("filters[state.keyword]")).toBe("Andhra Pradesh");
    expect(calls[0].searchParams.get("api-key")).toBeTruthy();
  });

  it("drops rows without a usable price and de-duplicates markets", () => {
    const rows = normalizeMandiRows([
      { commodity: "Maize", market: "A", modal_price: "2400", arrival_date: "27/12/2026" },
      { commodity: "Maize", market: "A", modal_price: "2450", arrival_date: "27/12/2026" },
      { commodity: "Cotton", market: "B", modal_price: 7750, arrival_date: "28/12/2026" },
      { commodity: "Onion", market: "C", modal_price: "NR" },
      { market: "D", modal_price: 100 },
    ]);
    expect(rows.map((r) => r.commodity)).toEqual(["Cotton", "Maize"]);
    expect(rows[1].minPrice).toBe(2400);
  });
});
