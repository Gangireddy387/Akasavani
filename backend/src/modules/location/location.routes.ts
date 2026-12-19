import { Router } from "express";
import { reversePlace, searchPlaces } from "../../shared/location/nominatim.js";

const router = Router();

router.get("/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) {
    return res.status(400).json({ error: "Type at least 2 characters to search a place" });
  }
  try {
    const places = await searchPlaces(q);
    res.json({ places });
  } catch {
    res.status(502).json({ error: "Place search is unavailable right now" });
  }
});

router.get("/reverse", async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: "lat and lng are required" });
  }
  try {
    const place = await reversePlace(lat, lng);
    res.json({ place });
  } catch {
    res.status(502).json({ error: "Could not look up that location" });
  }
});

export default router;
