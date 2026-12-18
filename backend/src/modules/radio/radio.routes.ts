import { Router } from "express";
import { requireAuth, type AuthRequest } from "../../shared/middleware/auth.middleware.js";
import { radioSearchRateLimit } from "../../shared/middleware/rateLimit.js";

const router = Router();

type GardenHit = {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  url: string;
  placeId?: string;
  country?: string;
};

function channelIdFromUrl(url: string) {
  const parts = url.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

/**
 * Proxy Radio Garden search (authenticated + rate-limited).
 * Public access would let anyone burn our upstream quota.
 */
router.get(
  "/search",
  requireAuth,
  radioSearchRateLimit,
  async (req: AuthRequest, res) => {
    const q = String(req.query.q || "").trim();
    if (q.length < 2) {
      res.json({ hits: [] as GardenHit[] });
      return;
    }
    if (q.length > 80) {
      res.status(400).json({ error: "Query too long" });
      return;
    }

    try {
      const upstream = await fetch(
        `https://radio.garden/api/search?q=${encodeURIComponent(q)}`,
        {
          headers: {
            Accept: "application/json",
            "User-Agent": "AkasavaniRadio/1.0",
          },
          signal: AbortSignal.timeout(8_000),
        },
      );

      if (!upstream.ok) {
        res.status(502).json({ error: "Radio Garden search unavailable" });
        return;
      }

      const data = (await upstream.json()) as {
        hits?: { hits?: Array<{ _source?: { page?: Record<string, unknown> } }> };
      };

      const hits: GardenHit[] = [];
      for (const row of data.hits?.hits || []) {
        const page = row._source?.page || {};
        const url = String(page.url || "");
        const type = String(page.type || "");
        const id = channelIdFromUrl(url);
        if (!id || !url) continue;

        const place =
          page.place && typeof page.place === "object"
            ? (page.place as { id?: string; title?: string })
            : undefined;
        const country =
          page.country && typeof page.country === "object"
            ? (page.country as { title?: string })
            : undefined;

        hits.push({
          id,
          title: String(page.title || "Station"),
          subtitle: String(
            page.subtitle ||
              [place?.title, country?.title].filter(Boolean).join(", ") ||
              "",
          ),
          type,
          url,
          placeId: place?.id,
          country: country?.title,
        });

        if (hits.length >= 24) break;
      }

      res.json({ hits });
    } catch (err) {
      console.error("[radio/search]", err);
      res.status(502).json({ error: "Could not reach Radio Garden" });
    }
  },
);

export default router;
