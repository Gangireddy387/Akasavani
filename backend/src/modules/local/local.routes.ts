import { Router } from "express";
import { requireDistrictQuery } from "../../shared/middleware/publicAccess.js";
import { publicReadRateLimit } from "../../shared/middleware/rateLimit.js";
import { localMandiPrices, mandiConfigured } from "./mandi.service.js";
import { UpstreamError } from "./ttlCache.js";
import { localWeather } from "./weather.service.js";

const router = Router();
router.use(publicReadRateLimit);

function placeQuery(q: Record<string, unknown>) {
  return {
    district: String(q.district || "").trim().slice(0, 80),
    state: String(q.state || "").trim().slice(0, 80),
  };
}

/** Current weather and a 3-day outlook for a district (Open-Meteo). */
router.get("/weather", requireDistrictQuery, async (req, res) => {
  const { district, state } = placeQuery(req.query);
  const hints = [req.query.village, req.query.mandal]
    .map((v) => String(v || "").trim().slice(0, 80))
    .filter(Boolean);
  try {
    const weather = await localWeather(district, state, hints);
    if (!weather) return res.status(404).json({ error: "Place not found" });
    res.set("Cache-Control", "public, max-age=600");
    return res.json({ weather });
  } catch (err) {
    if (err instanceof UpstreamError) {
      return res.status(502).json({ error: "Weather service unavailable" });
    }
    throw err;
  }
});

/** Today's mandi prices for a district, falling back to the whole state. */
router.get("/mandi", requireDistrictQuery, async (req, res) => {
  const { district, state } = placeQuery(req.query);
  if (!mandiConfigured()) {
    return res.json({ configured: false, scope: "district", records: [] });
  }
  try {
    const result = await localMandiPrices(district, state);
    res.set("Cache-Control", "public, max-age=900");
    return res.json({ configured: true, ...result, records: result.records.slice(0, 60) });
  } catch (err) {
    if (err instanceof UpstreamError) {
      return res.status(502).json({ error: "Mandi price service unavailable" });
    }
    throw err;
  }
});

export default router;
